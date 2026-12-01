/*
 * Copyright Red Hat, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { MiddlewareFactory } from '@backstage/backend-defaults/rootHttpRouter';
import {
  AuditorService,
  AuditorServiceEvent,
  HttpAuthService,
  LoggerService,
  PermissionsService,
  UserInfoService,
} from '@backstage/backend-plugin-api';
import { InputError, NotFoundError } from '@backstage/errors';
import {
  BasicPermission,
  PolicyDecision,
  ResourcePermission,
} from '@backstage/plugin-permission-common';
import {
  ConditionTransformer,
  createConditionTransformer,
} from '@backstage/plugin-permission-node';
import type { JsonObject } from '@backstage/types';

import { UnauthorizedError } from '@backstage-community/plugin-rbac-common';
import { fullFormats } from 'ajv-formats/dist/formats';
import express, { Router } from 'express';
import { Request as HttpRequest } from 'express-serve-static-core';
import { OpenAPIBackend, Request } from 'openapi-backend';

import {
  Filter,
  openApiDocument,
  orchestratorWorkflowPermission,
  orchestratorWorkflowUsePermission,
  WorkflowOverviewListResultDTO,
} from '@red-hat-developer-hub/backstage-plugin-orchestrator-common';

import { RouterOptions } from '../routerWrapper';
import { buildPagination } from '../types/pagination';
import {
  mapGatewayDefinitionToWorkflowOverviewDTO,
  mapGatewayInstanceToProcessInstanceDTO,
} from './api/mapping/V2Mappings';
import { V2 } from './api/v2';
import { PublicServices } from './initPublicServices';
import { OrchestratorService } from './OrchestratorService';
import {
  OrchestratorFilters,
  orchestratorWorkflowResourceRef,
} from './permission-rules';
import * as workflowAuth from './workflowAuthorization';

interface RouterApi {
  openApiBackend: OpenAPIBackend;
  v2: V2;
}

// Thin, request-based adapters over the shared, credentials-based helpers in
// `workflowAuthorization.ts`. Kept here (rather than inlined at every call
// site below) so the ~10 `setupInternalRoutes` handlers don't need to change
// at all — they keep resolving credentials implicitly via `httpAuth`.
const authorize = async (
  request: HttpRequest,
  genericPermission:
    ResourcePermission<'orchestrator-workflow'> | BasicPermission,
  permissionsSvc: PermissionsService,
  httpAuth: HttpAuthService,
): Promise<PolicyDecision> => {
  const credentials = await httpAuth.credentials(request);
  return workflowAuth.authorize(credentials, genericPermission, permissionsSvc);
};

const isUserAuthorizedForInstanceAdminViewPermission = async (
  request: HttpRequest,
  permissionsSvc: PermissionsService,
  httpAuth: HttpAuthService,
): Promise<boolean> => {
  const credentials = await httpAuth.credentials(request);
  return workflowAuth.isUserAuthorizedForInstanceAdminViewPermission(
    credentials,
    permissionsSvc,
  );
};

const filterAuthorizedWorkflowReferences = async (
  request: HttpRequest,
  permissionsSvc: PermissionsService,
  httpAuth: HttpAuthService,
  workflowReferences: Array<{ sourceId: string; definitionId: string }>,
  conditionTransformer: ConditionTransformer<OrchestratorFilters>,
  logger: LoggerService,
): Promise<Array<{ sourceId: string; definitionId: string }>> => {
  const credentials = await httpAuth.credentials(request);
  return workflowAuth.filterAuthorizedWorkflowReferences(
    credentials,
    permissionsSvc,
    workflowReferences,
    conditionTransformer,
    logger,
  );
};

const filterAuthorizedWorkflows = async (
  request: HttpRequest,
  permissionsSvc: PermissionsService,
  httpAuth: HttpAuthService,
  workflows: WorkflowOverviewListResultDTO,
  conditionTransformer: ConditionTransformer<OrchestratorFilters>,
  logger: LoggerService,
): Promise<WorkflowOverviewListResultDTO> => {
  const credentials = await httpAuth.credentials(request);
  return workflowAuth.filterAuthorizedWorkflows(
    credentials,
    permissionsSvc,
    workflows,
    conditionTransformer,
    logger,
  );
};

export async function createBackendRouter(
  options: RouterOptions,
): Promise<Router> {
  const {
    config,
    logger,
    auditor,
    permissions,
    permissionsRegistry,
    httpAuth,
    userInfo,
    publicServices,
  } = options;

  const routerApi = await initRouterApi(publicServices.orchestratorService);

  const router = Router();
  const workflowPermissionRuleset = permissionsRegistry.getPermissionRuleset(
    orchestratorWorkflowResourceRef,
  );
  const conditionalTransformer = createConditionTransformer(
    workflowPermissionRuleset,
  );

  const contentLengthLimit = config.getOptionalString(
    'orchestrator.contentLengthLimit',
  );
  /**
   * Set the content length limit for the requests.
   * Defaults to 102400 bytes (100kb)
   *
   * There is a possiblity that some workflows will have a very large payload, which could cause a 413 error.
   * Increasing this value will allow larger payloads to be processed.
   *
   */
  router.use(express.json({ limit: contentLengthLimit }));
  router.use('/workflows', express.text());
  router.get('/health', (_, response) => {
    logger.info('PONG!');
    response.json({ status: 'ok' });
  });

  setupInternalRoutes(
    publicServices,
    routerApi,
    permissions,
    httpAuth,
    auditor,
    userInfo,
    conditionalTransformer,
    logger,
  );

  router.use((req, res, next) => {
    if (!next) {
      throw new Error('next is undefined');
    }

    return routerApi.openApiBackend
      .handleRequest(req as Request, req, res, next)
      .catch(error => {
        auditor
          .createEvent({
            eventId: 'generic-error-handler',
            request: req,
            // Keep at high since this is a fallback - any error should be caught in handlers
            severityLevel: 'high',
            meta: {},
          })
          .then(event => {
            event.fail({
              meta: {},
              error,
            });
          });

        next(error);
      });
  });

  const middleware = MiddlewareFactory.create({ logger, config });

  router.use(middleware.error({ logAllErrors: true })); // log also openapi errors

  return router;
}

async function initRouterApi(
  orchestratorService: OrchestratorService,
): Promise<RouterApi> {
  const openApiBackend = new OpenAPIBackend({
    definition: openApiDocument,
    strict: false,
    ajvOpts: {
      strict: false,
      strictSchema: false,
      verbose: true,
      addUsedSchema: false,
      formats: fullFormats, // open issue: https://github.com/openapistack/openapi-backend/issues/280
    },
    handlers: {
      validationFail: async (
        c,
        _req: express.Request,
        res: express.Response,
      ) => {
        console.log('OPENAPI validationFail', c.operation);
        res.status(400).json({ err: c.validation.errors });
      },
      notFound: async (_c, req: express.Request, res: express.Response) => {
        res.status(404).json({ err: `${req.path} path not found` });
      },
      notImplemented: async (_c, req: express.Request, res: express.Response) =>
        res.status(500).json({ err: `${req.path} not implemented` }),
    },
  });
  await openApiBackend.init();
  const v2 = new V2(orchestratorService);
  return { v2, openApiBackend };
}

// ======================================================
// Internal Backstage API calls to delegate to SonataFlow
// ======================================================
function setupInternalRoutes(
  services: PublicServices,
  routerApi: RouterApi,
  permissions: PermissionsService,
  httpAuth: HttpAuthService,
  auditor: AuditorService,
  userInfo: UserInfoService,
  conditionTransformer: ConditionTransformer<OrchestratorFilters>,
  logger: LoggerService,
) {
  function manageDenyAuthorization(auditEvent: AuditorServiceEvent) {
    const error = new UnauthorizedError();
    auditEvent.fail({
      meta: {
        message: 'Not authorized to request the endpoint',
      },
      error: new UnauthorizedError(),
    });

    throw error;
  }

  async function assertWorkflowAccess(
    request: HttpRequest,
    decision: PolicyDecision,
    workflowId: string,
    genericPermission: ResourcePermission<'orchestrator-workflow'>,
    auditEvent: AuditorServiceEvent,
    sourceId?: string,
  ): Promise<void> {
    const credentials = await httpAuth.credentials(request);
    const allowed = await workflowAuth.isWorkflowAccessAllowed(
      credentials,
      decision,
      workflowId,
      genericPermission,
      conditionTransformer,
      permissions,
      logger,
      sourceId,
    );

    if (!allowed) {
      manageDenyAuthorization(auditEvent);
    }
  }

  routerApi.openApiBackend.register(
    'listOslV2WorkflowOverviews',
    async (c, req, res: express.Response, next) => {
      const sourceId = c.request.params.sourceId as string;
      const auditEvent = await auditor.createEvent({
        eventId: 'list-osl-v2-workflow-overviews',
        request: req,
        meta: { sourceId },
      });

      try {
        const source =
          services.workflowGatewayServiceRegistry.getSource(sourceId);
        const definitions =
          await source.workflowGatewayService.listDefinitions();
        const authorizedReferences = await filterAuthorizedWorkflowReferences(
          req,
          permissions,
          httpAuth,
          definitions.map(definition => ({
            sourceId,
            definitionId: definition.name,
          })),
          conditionTransformer,
          logger,
        );
        const allowedNames = new Set(
          authorizedReferences.map(reference => reference.definitionId),
        );
        const allowedDefinitions = definitions
          .filter(definition => allowedNames.has(definition.name))
          .sort(
            (left, right) =>
              left.name.localeCompare(right.name) ||
              left.namespace.localeCompare(right.namespace) ||
              left.version.localeCompare(right.version),
          );

        const seenNames = new Set<string>();
        for (const definition of allowedDefinitions) {
          if (seenNames.has(definition.name)) {
            throw new InputError(
              `Workflow name "${definition.name}" is ambiguous in OSL v2 source "${sourceId}"; the current overview contract identifies workflows by name.`,
            );
          }
          seenNames.add(definition.name);
        }

        const offset = Math.max(0, Number(req.query.offset ?? 0) || 0);
        const limit =
          req.query.limit === undefined
            ? undefined
            : Math.max(0, Number(req.query.limit));
        const overviews = allowedDefinitions.map(definition =>
          mapGatewayDefinitionToWorkflowOverviewDTO(definition, source),
        );
        const paginatedOverviews =
          limit === undefined
            ? overviews.slice(offset)
            : overviews.slice(offset, offset + limit);

        auditEvent.success({
          meta: { workflowsCount: paginatedOverviews.length },
        });
        res.status(200).json({
          overviews: paginatedOverviews,
          paginationInfo: {
            pageSize: limit ?? paginatedOverviews.length,
            offset,
          },
        });
      } catch (error) {
        auditEvent.fail({ error });
        next(error);
      }
    },
  );

  routerApi.openApiBackend.register(
    'listGatewayDefinitions',
    async (c, req, res: express.Response, next) => {
      const sourceId = c.request.params.sourceId as string;
      const auditEvent = await auditor.createEvent({
        eventId: 'list-gateway-definitions',
        request: req,
        meta: { sourceId },
      });

      try {
        const source =
          services.workflowGatewayServiceRegistry.getSource(sourceId);
        const definitions =
          await source.workflowGatewayService.listDefinitions();
        const authorizedReferences = await filterAuthorizedWorkflowReferences(
          req,
          permissions,
          httpAuth,
          definitions.map(definition => ({
            sourceId,
            definitionId: definition.name,
          })),
          conditionTransformer,
          logger,
        );
        const allowedNames = new Set(
          authorizedReferences.map(reference => reference.definitionId),
        );
        const result = definitions.filter(definition =>
          allowedNames.has(definition.name),
        );
        auditEvent.success({ meta: { definitionsCount: result.length } });
        res.status(200).json(result);
      } catch (error) {
        auditEvent.fail({ error });
        next(error);
      }
    },
  );

  routerApi.openApiBackend.register(
    'getOslV2WorkflowDefinition',
    async (c, req, res: express.Response, next) => {
      const { sourceId, namespace, name, version } = c.request.params as {
        sourceId: string;
        namespace: string;
        name: string;
        version: string;
      };
      const auditEvent = await auditor.createEvent({
        eventId: 'get-osl-v2-workflow-definition',
        request: req,
        meta: { sourceId, namespace, name, version },
      });

      try {
        const decision = await authorize(
          req,
          orchestratorWorkflowPermission,
          permissions,
          httpAuth,
        );
        await assertWorkflowAccess(
          req,
          decision,
          name,
          orchestratorWorkflowPermission,
          auditEvent,
          sourceId,
        );
        const definition = await services.workflowGatewayServiceRegistry
          .getSource(sourceId)
          .workflowGatewayService.getDefinition({ namespace, name, version });
        auditEvent.success();
        res.status(200).json(definition);
      } catch (error) {
        auditEvent.fail({ error });
        next(error);
      }
    },
  );

  routerApi.openApiBackend.register(
    'executeOslV2Workflow',
    async (c, req, res: express.Response, next) => {
      const { sourceId, namespace, name, version } = c.request.params as {
        sourceId: string;
        namespace: string;
        name: string;
        version: string;
      };
      const auditEvent = await auditor.createEvent({
        eventId: 'execute-osl-v2-workflow',
        request: req,
        meta: { sourceId, namespace, name, version },
      });

      try {
        const decision = await authorize(
          req,
          orchestratorWorkflowUsePermission,
          permissions,
          httpAuth,
        );
        await assertWorkflowAccess(
          req,
          decision,
          name,
          orchestratorWorkflowUsePermission,
          auditEvent,
          sourceId,
        );

        const { inputData, authTokens, targetEntity } = req.body ?? {};
        if (inputData?.isEvent) {
          throw new InputError(
            'Event-triggered OSL v2 execution is not supported by this prototype.',
          );
        }
        if (authTokens?.length) {
          throw new InputError(
            'Provider auth tokens are not supported by this OSL v2 execution prototype.',
          );
        }
        if (targetEntity) {
          throw new InputError(
            'Target entities are not supported by this OSL v2 execution prototype.',
          );
        }

        const response = await services.workflowGatewayServiceRegistry
          .getSource(sourceId)
          .workflowGatewayService.executeWorkflow({
            namespace,
            name,
            version,
            inputData: inputData ?? {},
          });
        auditEvent.success({ meta: { instanceId: response.instanceId } });
        res.status(200).json({ id: response.instanceId });
      } catch (error) {
        auditEvent.fail({ error });
        next(error);
      }
    },
  );

  routerApi.openApiBackend.register(
    'listGatewayInstances',
    async (c, req, res: express.Response, next) => {
      const sourceId = c.request.params.sourceId as string;
      const auditEvent = await auditor.createEvent({
        eventId: 'list-gateway-instances',
        request: req,
        meta: { sourceId },
      });

      try {
        const source =
          services.workflowGatewayServiceRegistry.getSource(sourceId);
        const definitions =
          await source.workflowGatewayService.listDefinitions();
        const authorizedReferences = await filterAuthorizedWorkflowReferences(
          req,
          permissions,
          httpAuth,
          definitions.map(definition => ({
            sourceId,
            definitionId: definition.name,
          })),
          conditionTransformer,
          logger,
        );
        const allowedNames = new Set(
          authorizedReferences.map(reference => reference.definitionId),
        );
        const allowedDefinitions = new Set(
          definitions
            .filter(definition => allowedNames.has(definition.name))
            .map(
              definition =>
                `${definition.namespace}/${definition.name}/${definition.version}`,
            ),
        );
        const instances = await source.workflowGatewayService.listInstances();
        const result = instances
          .filter(instance =>
            allowedDefinitions.has(
              `${instance.namespace}/${instance.name}/${instance.version}`,
            ),
          )
          .map(instance => ({
            id: instance.id,
            namespace: instance.namespace,
            name: instance.name,
            version: instance.version,
            status: instance.status,
            startedAt: instance.startedAt,
            endedAt: instance.endedAt,
          }));
        auditEvent.success({ meta: { instancesCount: result.length } });
        res.status(200).json(result);
      } catch (error) {
        auditEvent.fail({ error });
        next(error);
      }
    },
  );

  routerApi.openApiBackend.register(
    'getGatewayInstance',
    async (c, req, res: express.Response, next) => {
      const sourceId = c.request.params.sourceId as string;
      const instanceId = c.request.params.instanceId as string;
      const auditEvent = await auditor.createEvent({
        eventId: 'get-gateway-instance',
        request: req,
        meta: { sourceId, instanceId },
      });

      try {
        const instance = await services.workflowGatewayServiceRegistry
          .getSource(sourceId)
          .workflowGatewayService.getInstance(instanceId);
        const decision = await authorize(
          req,
          orchestratorWorkflowPermission,
          permissions,
          httpAuth,
        );
        await assertWorkflowAccess(
          req,
          decision,
          instance.name,
          orchestratorWorkflowPermission,
          auditEvent,
          sourceId,
        );
        auditEvent.success();
        res.status(200).json({
          id: instance.id,
          namespace: instance.namespace,
          name: instance.name,
          version: instance.version,
          status: instance.status,
          startedAt: instance.startedAt,
          endedAt: instance.endedAt,
        });
      } catch (error) {
        auditEvent.fail({ error });
        next(error);
      }
    },
  );

  // v2
  routerApi.openApiBackend.register(
    'getWorkflowsOverviewForEntity',
    async (_c, req, res: express.Response, next) => {
      const auditEvent = await auditor.createEvent({
        eventId: 'get-workflow-overview-entity',
        request: req,
      });
      const targetEntity = req.body.targetEntity as string;
      const annotationWorkflowIds = req.body.annotationWorkflowIds as string[];
      try {
        const result = await routerApi.v2.getWorkflowsOverviewForEntity(
          targetEntity,
          annotationWorkflowIds,
        );

        const workflows = await filterAuthorizedWorkflows(
          req,
          permissions,
          httpAuth,
          result,
          conditionTransformer,
          logger,
        );
        auditEvent.success({
          meta: {
            workflowsCount: workflows.overviews?.length,
          },
        });
        res.json(workflows);
      } catch (error) {
        auditEvent.fail({ error });
        next(error);
      }
    },
  );

  // v2
  routerApi.openApiBackend.register(
    'getWorkflowsOverview',
    async (_c, req, res: express.Response, next) => {
      const auditEvent = await auditor.createEvent({
        eventId: 'get-workflow-overview',
        request: req,
      });

      try {
        const result = await routerApi.v2.getWorkflowsOverview(
          buildPagination(req),
          getRequestFilters(req),
        );

        const workflows = await filterAuthorizedWorkflows(
          req,
          permissions,
          httpAuth,
          result,
          conditionTransformer,
          logger,
        );
        auditEvent.success({
          meta: {
            workflowsCount: workflows.overviews?.length,
          },
        });
        res.json(workflows);
      } catch (error) {
        auditEvent.fail({ error });
        next(error);
      }
    },
  );

  // v2
  routerApi.openApiBackend.register(
    'getWorkflowSourceById',
    async (c, req, res, next) => {
      const workflowId = c.request.params.workflowId as string;
      const sourceId = c.request.query.sourceId as string | undefined;

      const auditEvent = await auditor.createEvent({
        eventId: 'get-workflow-source',
        request: req,
        meta: {
          actionType: 'by-id',
          workflowId,
          sourceId,
        },
      });

      const decision = await authorize(
        req,
        orchestratorWorkflowPermission,
        permissions,
        httpAuth,
      );
      await assertWorkflowAccess(
        req,
        decision,
        workflowId,
        orchestratorWorkflowPermission,
        auditEvent,
        sourceId,
      );

      try {
        const result = await routerApi.v2.getWorkflowSourceById(
          workflowId,
          sourceId,
        );
        auditEvent.success();
        res.status(200).contentType('text/plain').send(result);
      } catch (error) {
        auditEvent.fail({ error });
        next(error);
      }
    },
  );

  // v2
  routerApi.openApiBackend.register(
    'executeWorkflow',
    async (c, req: express.Request, res: express.Response, next) => {
      const workflowId = c.request.params.workflowId as string;
      const sourceId = c.request.query.sourceId as string | undefined;
      const credentials = await httpAuth.credentials(req);
      const token = req.headers.authorization?.split(' ')[1];
      const initiatorEntity = await workflowAuth.resolveInitiatorEntity(
        credentials,
        userInfo,
      );

      const auditEvent = await auditor.createEvent({
        eventId: 'execute-workflow',
        request: req,
        meta: {
          workflowId,
          sourceId,
        },
      });

      const decision = await authorize(
        req,
        orchestratorWorkflowUsePermission,
        permissions,
        httpAuth,
      );
      await assertWorkflowAccess(
        req,
        decision,
        workflowId,
        orchestratorWorkflowUsePermission,
        auditEvent,
        sourceId,
      );

      const executeWorkflowRequestDTO = req.body;
      const executionPromise =
        sourceId === 'osl-v2'
          ? (async () => {
              const { inputData, authTokens, targetEntity } =
                executeWorkflowRequestDTO ?? {};
              if (inputData?.isEvent) {
                throw new InputError(
                  'Event-triggered OSL v2 execution is not supported by this prototype.',
                );
              }
              if (authTokens?.length) {
                throw new InputError(
                  'Provider auth tokens are not supported by this OSL v2 execution prototype.',
                );
              }
              if (targetEntity) {
                throw new InputError(
                  'Target entities are not supported by this OSL v2 execution prototype.',
                );
              }

              const gatewayService =
                services.workflowGatewayServiceRegistry.getSource(
                  sourceId,
                ).workflowGatewayService;
              const matches = (await gatewayService.listDefinitions()).filter(
                definition => definition.name === workflowId,
              );
              if (matches.length === 0) {
                throw new NotFoundError(
                  `Workflow "${workflowId}" was not found in OSL v2 source "${sourceId}".`,
                );
              }
              if (matches.length > 1) {
                throw new InputError(
                  `Workflow "${workflowId}" has multiple OSL v2 versions; this prototype requires a unique workflow name.`,
                );
              }

              const response = await gatewayService.executeWorkflow({
                ...matches[0],
                inputData: inputData ?? {},
              });
              return { id: response.instanceId };
            })()
          : routerApi.v2.executeWorkflow(
              executeWorkflowRequestDTO,
              workflowId,
              initiatorEntity,
              token,
            );

      return executionPromise
        .then(result => {
          auditEvent.success({ meta: { id: result.id } });
          return res.status(200).json(result);
        })
        .catch(error => {
          auditEvent.fail({ error });
          next(error);
        });
    },
  );

  // v2
  routerApi.openApiBackend.register(
    'retriggerInstance',
    async (c, req: express.Request, res: express.Response, next) => {
      const workflowId = c.request.params.workflowId as string;
      const instanceId = c.request.params.instanceId as string;
      const sourceId = c.request.query.sourceId as string | undefined;
      const token = req.headers.authorization?.split(' ')[1];
      const retriggerInstanceRequestDTO = req.body;

      const auditEvent = await auditor.createEvent({
        eventId: 'retrigger-instance',
        request: req,
        meta: {
          workflowId,
          instanceId,
          sourceId,
        },
      });

      const decision = await authorize(
        req,
        orchestratorWorkflowUsePermission,
        permissions,
        httpAuth,
      );
      await assertWorkflowAccess(
        req,
        decision,
        workflowId,
        orchestratorWorkflowUsePermission,
        auditEvent,
        sourceId,
      );

      await routerApi.v2
        .retriggerInstance(
          workflowId,
          instanceId,
          retriggerInstanceRequestDTO,
          token,
          sourceId,
        )
        .then(result => {
          auditEvent.success();
          return res.status(200).json(result);
        })
        .catch(error => {
          auditEvent.fail({ error });
          next(error);
        });
    },
  );

  // v2
  routerApi.openApiBackend.register(
    'getWorkflowOverviewById',
    async (c, req: express.Request, res: express.Response, next) => {
      const workflowId = c.request.params.workflowId as string;

      const auditEvent = await auditor.createEvent({
        eventId: 'get-workflow-overview',
        request: req,
        meta: {
          actionType: 'by-id',
          workflowId,
        },
      });

      const decision = await authorize(
        req,
        orchestratorWorkflowPermission,
        permissions,
        httpAuth,
      );
      await assertWorkflowAccess(
        req,
        decision,
        workflowId,
        orchestratorWorkflowPermission,
        auditEvent,
      );

      return routerApi.v2
        .getWorkflowOverviewById(workflowId)
        .then(result => {
          auditEvent.success({
            meta: {
              workflowId: result.workflowId,
            },
          });
          return res.json(result);
        })
        .catch(error => {
          auditEvent.fail({ error });
          next(error);
        });
    },
  );

  // v2
  routerApi.openApiBackend.register(
    'getWorkflowStatuses',
    async (_c, request: express.Request, res: express.Response, next) => {
      const auditEvent = await auditor.createEvent({
        eventId: 'get-workflow-statuses',
        request,
      });

      // Anyone is authorized to call this endpoint

      return routerApi.v2
        .getWorkflowStatuses()
        .then(result => {
          auditEvent.success();
          res.status(200).json(result);
        })
        .catch(error => {
          auditEvent.fail({ error });
          next(error);
        });
    },
  );

  // v2
  routerApi.openApiBackend.register(
    'getWorkflowInputSchemaById',
    async (c, req: express.Request, res: express.Response, next) => {
      const workflowId = c.request.params.workflowId as string;
      const instanceId = c.request.query.instanceId as string;
      const sourceId = c.request.query.sourceId as string | undefined;

      const auditEvent = await auditor.createEvent({
        eventId: 'get-workflow-input-schema',
        request: req,
        meta: {
          actionType: 'by-id',
          workflowId,
          instanceId,
        },
      });

      try {
        const decision = await authorize(
          req,
          orchestratorWorkflowPermission,
          permissions,
          httpAuth,
        );
        await assertWorkflowAccess(
          req,
          decision,
          workflowId,
          orchestratorWorkflowPermission,
          auditEvent,
          sourceId,
        );

        const workflowDefinition =
          await services.orchestratorService.fetchWorkflowInfo({
            definitionId: workflowId,
            sourceId,
          });

        if (!workflowDefinition) {
          throw new Error(
            `Failed to fetch workflow info for workflow ${workflowId}`,
          );
        }
        const serviceUrl = workflowDefinition.serviceUrl;
        if (!serviceUrl) {
          throw new Error(
            `Service URL is not defined for workflow ${workflowId}`,
          );
        }

        const definition =
          await services.orchestratorService.fetchWorkflowDefinition({
            definitionId: workflowId,
            sourceId,
          });

        if (!definition) {
          throw new Error(
            'Failed to fetch workflow definition for workflow ${workflowId}',
          );
        }

        if (!definition.dataInputSchema) {
          res.status(200).json({});
          return;
        }

        const instanceVariables = instanceId
          ? await services.orchestratorService.fetchInstanceVariables({
              instanceId,
              sourceId,
            })
          : undefined;

        const workflowData = instanceVariables
          ? services.dataInputSchemaService.extractWorkflowData(
              instanceVariables,
            )
          : undefined;

        const workflowInfo = await routerApi.v2.getWorkflowInputSchemaById(
          workflowId,
          serviceUrl,
        );

        if (!workflowInfo?.inputSchema?.properties) {
          auditEvent.success({
            meta: {
              message: 'Successfully found nothing.',
            },
          });
          res.status(200).json({});
          return;
        }

        const inputSchemaProps = workflowInfo.inputSchema.properties;
        let inputData;

        if (workflowData) {
          inputData = Object.keys(inputSchemaProps)
            .filter(k => k in workflowData)
            .reduce((result, k) => {
              if (workflowData[k] === undefined) {
                return result;
              }
              result[k] = workflowData[k];
              return result;
            }, {} as JsonObject);
        }

        auditEvent.success({
          meta: {
            workflowId: workflowInfo.id,
          },
        });
        res.status(200).json({
          inputSchema: workflowInfo.inputSchema,
          data: inputData,
        });
      } catch (error) {
        auditEvent.fail({ error });
        next(error);
      }
    },
  );

  // v2
  routerApi.openApiBackend.register(
    'getWorkflowInstances',
    async (c, req: express.Request, res: express.Response, next) => {
      const workflowId = c.request.params.workflowId as string;

      const auditEvent = await auditor.createEvent({
        eventId: 'get-workflow-instances',
        request: req,
      });

      const decision = await authorize(
        req,
        orchestratorWorkflowPermission,
        permissions,
        httpAuth,
      );
      await assertWorkflowAccess(
        req,
        decision,
        workflowId,
        orchestratorWorkflowPermission,
        auditEvent,
      );

      return routerApi.v2
        .getInstances(buildPagination(req), getRequestFilters(req), [
          workflowId,
        ])
        .then(result => {
          auditEvent.success();
          res.json(result);
        })
        .catch(error => {
          auditEvent.fail({ error });
          next(error);
        });
    },
  );

  // v2
  routerApi.openApiBackend.register(
    'pingWorkflowServiceById',
    async (c, req: express.Request, res: express.Response, next) => {
      const workflowId = c.request.params.workflowId as string;

      const auditEvent = await auditor.createEvent({
        eventId: 'ping-workflow-service',
        request: req,
      });

      const decision = await authorize(
        req,
        orchestratorWorkflowPermission,
        permissions,
        httpAuth,
      );
      await assertWorkflowAccess(
        req,
        decision,
        workflowId,
        orchestratorWorkflowPermission,
        auditEvent,
      );

      return routerApi.v2
        .pingWorkflowService(workflowId)
        .then(result => {
          auditEvent.success();
          res.json(result);
        })
        .catch(error => {
          auditEvent.fail({ error });
          next(error);
        });
    },
  );

  // v2
  routerApi.openApiBackend.register(
    'getInstances',
    async (_c, req: express.Request, res: express.Response, next) => {
      const auditEvent = await auditor.createEvent({
        eventId: 'get-instances',
        request: req,
      });

      try {
        // Once we assign user to the instance in the future, we can rework this filtering
        const allWorkflowReferences = routerApi.v2.getWorkflowReferences();
        const authorizedWorkflowReferences =
          await filterAuthorizedWorkflowReferences(
            req,
            permissions,
            httpAuth,
            allWorkflowReferences,
            conditionTransformer,
            logger,
          );

        if (
          !authorizedWorkflowReferences ||
          authorizedWorkflowReferences.length === 0
        ) {
          res.json([]);
          return;
        }

        const credentials = await httpAuth.credentials(req);
        const initiatorEntity = await workflowAuth.resolveInitiatorEntity(
          credentials,
          userInfo,
        );
        const isUserAuthorizedForInstanceAdminView: boolean = // This permission will let user see ALL instances (including ones others created)
          await isUserAuthorizedForInstanceAdminViewPermission(
            req,
            permissions,
            httpAuth,
          );

        const requestFilters = getRequestFilters(req);

        const filters = isUserAuthorizedForInstanceAdminView
          ? requestFilters
          : workflowAuth.buildInstanceOwnershipFilter(
              initiatorEntity,
              requestFilters,
            );

        const result = await routerApi.v2.getInstances(
          buildPagination(req),
          filters,
          undefined,
          authorizedWorkflowReferences,
        );

        auditEvent.success({ meta: { authorizedWorkflowReferences } });
        res.json(result);
      } catch (error) {
        auditEvent.fail({ error });
        next(error);
      }
    },
  );

  // v2
  routerApi.openApiBackend.register(
    'getInstanceById',
    async (c, request: express.Request, res: express.Response, next) => {
      const instanceId = c.request.params.instanceId as string;
      const sourceId = c.request.query.sourceId as string | undefined;

      const auditEvent = await auditor.createEvent({
        eventId: 'get-instance',
        request,
        meta: {
          actionType: 'by-id',
          instanceId,
          sourceId,
        },
      });

      try {
        const instance =
          sourceId === 'osl-v2'
            ? await (async () => {
                const source =
                  services.workflowGatewayServiceRegistry.getSource(sourceId);
                const gatewayInstance =
                  await source.workflowGatewayService.getInstance(instanceId);
                return mapGatewayInstanceToProcessInstanceDTO(
                  gatewayInstance,
                  source.id,
                  source.name,
                );
              })()
            : await routerApi.v2.getInstanceById(instanceId, sourceId);

        const workflowId = instance.processId;

        const decision = await authorize(
          request,
          orchestratorWorkflowPermission,
          permissions,
          httpAuth,
        );
        await assertWorkflowAccess(
          request,
          decision,
          workflowId,
          orchestratorWorkflowPermission,
          auditEvent,
          instance.sourceId,
        );

        const credentials = await httpAuth.credentials(request);
        await workflowAuth.assertInstanceOwnership(
          credentials,
          permissions,
          userInfo,
          instance,
          instanceId,
        );

        auditEvent.success();
        res.status(200).json(instance);
      } catch (error) {
        auditEvent.fail({ error });
        next(error);
      }
    },
  );

  // v2
  routerApi.openApiBackend.register(
    'getWorkflowLogById',
    async (c, request: express.Request, res: express.Response, next) => {
      const instanceId = c.request.params.instanceId as string;
      const sourceId = c.request.query.sourceId as string | undefined;
      // will probably have to get the raw log at some point
      // const rawLog = c.request.query.instanceId as Boolean;

      const auditEvent = await auditor.createEvent({
        eventId: 'get-logs-by-instance',
        request,
        meta: {
          actionType: 'by-id',
          instanceId,
        },
      });

      try {
        // Check that a log provider has been setup
        if (!services.orchestratorService.hasLogProvider()) {
          throw new Error(`No log provider setup`);
        }
        const instance = await routerApi.v2.getInstanceById(
          instanceId,
          sourceId,
        );
        const workflowId = instance.processId;

        const decision = await authorize(
          request,
          orchestratorWorkflowPermission,
          permissions,
          httpAuth,
        );
        await assertWorkflowAccess(
          request,
          decision,
          workflowId,
          orchestratorWorkflowPermission,
          auditEvent,
          instance.sourceId,
        );

        const credentials = await httpAuth.credentials(request);
        const initiatorEntity = await workflowAuth.resolveInitiatorEntity(
          credentials,
          userInfo,
        );
        // Check if user is authorized to view all instances
        const isUserAuthorizedForInstanceAdminView =
          await isUserAuthorizedForInstanceAdminViewPermission(
            request,
            permissions,
            httpAuth,
          );

        // If not an admin, enforce initiatorEntity check
        if (!isUserAuthorizedForInstanceAdminView) {
          const instanceInitiatorEntity = instance.initiatorEntity;
          if (instanceInitiatorEntity !== initiatorEntity) {
            throw new Error(
              `Unauthorized to access instance ${instanceId} not initiated by user.`,
            );
          }
        }

        const logs = await routerApi.v2.getInstanceLogsByInstance(instance);

        auditEvent.success();
        res.status(200).json(logs);
      } catch (error) {
        auditEvent.fail({ error });
        next(error);
      }
    },
  );

  // v2
  routerApi.openApiBackend.register(
    'abortWorkflow',
    async (c, request, res, next) => {
      const instanceId = c.request.params.instanceId as string;
      const sourceId = c.request.query.sourceId as string | undefined;

      const auditEvent = await auditor.createEvent({
        eventId: 'abort-workflow',
        request,
        meta: {
          actionType: 'by-id',
          instanceId,
        },
      });

      try {
        const instance = await routerApi.v2.getInstanceById(
          instanceId,
          sourceId,
        );
        const workflowId = instance.processId;

        const decision = await authorize(
          request,
          orchestratorWorkflowUsePermission,
          permissions,
          httpAuth,
        );
        await assertWorkflowAccess(
          request,
          decision,
          workflowId,
          orchestratorWorkflowUsePermission,
          auditEvent,
          instance.sourceId,
        );

        const result = await routerApi.v2.abortWorkflow(
          workflowId,
          instanceId,
          instance.sourceId,
        );
        auditEvent.success({ meta: { result } });
        res.status(200).json(result);
      } catch (error) {
        auditEvent.fail({ error });
        next(error);
      }
    },
  );
}

function getRequestFilters(req: HttpRequest): Filter | undefined {
  return req.body.filters ? (req.body.filters as Filter) : undefined;
}
