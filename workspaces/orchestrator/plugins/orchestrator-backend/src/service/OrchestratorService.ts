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

import { LoggerService } from '@backstage/backend-plugin-api';
import { NotFoundError } from '@backstage/errors';

import {
  AuthToken,
  Filter,
  fromWorkflowSource,
  ProcessInstance,
  ProcessInstanceDTO,
  ProcessInstanceVariables,
  WorkflowDefinition,
  WorkflowExecutionResponse,
  WorkflowInfo,
  WorkflowLogsResponse,
  WorkflowOverview,
} from '@red-hat-developer-hub/backstage-plugin-orchestrator-common';
import { WorkflowLogProvider } from '@red-hat-developer-hub/backstage-plugin-orchestrator-node';

import { Pagination } from '../types/pagination';
import { DataIndexService } from './DataIndexService';
import type {
  DataIndexServiceRegistry,
  DataIndexServiceSource,
} from './DataIndexServiceRegistry';
import { SonataFlowService } from './SonataFlowService';
import { WorkflowCacheService } from './WorkflowCacheService';

export interface WorkflowInstanceReference {
  sourceId: string;
  definitionId: string;
}

export interface WorkflowInstancesResult {
  instances: ProcessInstance[];
  totalCount: number;
  unavailableSourceIds: string[];
}

function compareInstanceValues(
  left: unknown,
  right: unknown,
  sortField: string,
): number {
  if (left === undefined || left === null) {
    return right === undefined || right === null ? 0 : 1;
  }
  if (right === undefined || right === null) {
    return -1;
  }
  if (typeof left === 'number' && typeof right === 'number') {
    return left - right;
  }
  if (
    (sortField === 'start' || sortField === 'end') &&
    typeof left === 'string' &&
    typeof right === 'string'
  ) {
    const leftTime = Date.parse(left);
    const rightTime = Date.parse(right);
    if (Number.isFinite(leftTime) && Number.isFinite(rightTime)) {
      return leftTime - rightTime;
    }
  }
  return String(left).localeCompare(String(right), undefined, {
    numeric: true,
    sensitivity: 'base',
  });
}

function compareInstances(
  left: ProcessInstance,
  right: ProcessInstance,
  sortField: string,
  order: string,
): number {
  const leftValue = (left as unknown as Record<string, unknown>)[sortField];
  const rightValue = (right as unknown as Record<string, unknown>)[sortField];
  const comparison = compareInstanceValues(leftValue, rightValue, sortField);
  if (comparison !== 0) {
    if (
      leftValue === undefined ||
      leftValue === null ||
      rightValue === undefined ||
      rightValue === null
    ) {
      return comparison;
    }
    return order === 'DESC' ? -comparison : comparison;
  }

  return (
    (left.sourceId ?? '').localeCompare(right.sourceId ?? '') ||
    left.processId.localeCompare(right.processId) ||
    left.id.localeCompare(right.id)
  );
}

export class OrchestratorService {
  private readonly dataIndexSources: readonly DataIndexServiceSource[];
  private readonly primaryDataIndexSource: DataIndexServiceSource;

  constructor(
    private readonly sonataFlowService: SonataFlowService,
    private readonly dataIndexService: DataIndexService,
    private readonly workflowCacheService: WorkflowCacheService,
    private readonly workflowLogProvider?: WorkflowLogProvider,
    dataIndexServiceRegistry?: DataIndexServiceRegistry,
    private readonly logger?: LoggerService,
  ) {
    this.primaryDataIndexSource = dataIndexServiceRegistry?.primarySource ?? {
      id: 'default',
      name: 'Data Index',
      url: '',
      dataIndexService,
    };
    this.dataIndexSources = dataIndexServiceRegistry?.sources ?? [
      this.primaryDataIndexSource,
    ];
  }

  // Data Index Service Wrapper
  public getWorkflowIds(): string[] {
    return this.workflowCacheService.definitionIds;
  }

  public getWorkflowReferences(): WorkflowInstanceReference[] {
    return (this.workflowCacheService.workflowReferences ?? []).map(
      ({ sourceId, definitionId }) => ({ sourceId, definitionId }),
    );
  }

  private getDataIndexSource(sourceId?: string): DataIndexServiceSource {
    if (sourceId === undefined) {
      return this.primaryDataIndexSource;
    }

    const source = this.dataIndexSources.find(item => item.id === sourceId);
    if (!source) {
      throw new NotFoundError(`Data Index source "${sourceId}" not found.`);
    }
    return source;
  }

  public async abortWorkflowInstance(args: {
    definitionId: string;
    instanceId: string;
    serviceUrl: string;
  }): Promise<void> {
    return await this.sonataFlowService.abortInstance(args);
  }

  public async fetchWorkflowInfo(args: {
    definitionId: string;
    sourceId?: string;
  }): Promise<WorkflowInfo | undefined> {
    const { definitionId, sourceId } = args;
    return await this.getDataIndexSource(
      sourceId,
    ).dataIndexService.fetchWorkflowInfo(definitionId);
  }

  public async fetchInstances(args: {
    pagination?: Pagination;
    filter?: Filter;
    workflowIds?: string[];
  }): Promise<ProcessInstance[]> {
    const definitionIds = args.workflowIds
      ? args.workflowIds
      : this.workflowCacheService.definitionIds;
    return await this.dataIndexService.fetchInstances({
      definitionIds,
      pagination: args.pagination,
      filter: args.filter,
    });
  }

  public async fetchInstancesResult(args: {
    pagination?: Pagination;
    filter?: Filter;
    workflowIds?: string[];
    workflowReferences?: WorkflowInstanceReference[];
  }): Promise<WorkflowInstancesResult> {
    const cachedReferences = (
      this.workflowCacheService.workflowReferences ?? []
    ).map(({ sourceId, definitionId }) => ({ sourceId, definitionId }));
    let workflowReferences = args.workflowReferences;

    if (!workflowReferences && cachedReferences.length > 0) {
      workflowReferences = args.workflowIds
        ? cachedReferences.filter(reference =>
            args.workflowIds?.includes(reference.definitionId),
          )
        : cachedReferences;
    }

    if (workflowReferences?.length === 0) {
      return { instances: [], totalCount: 0, unavailableSourceIds: [] };
    }

    const sourceResults = await Promise.all(
      this.dataIndexSources.map(async source => {
        const referencesForSource = workflowReferences?.filter(
          reference => reference.sourceId === source.id,
        );

        if (workflowReferences && referencesForSource?.length === 0) {
          return { sourceId: source.id, instances: [] as ProcessInstance[] };
        }

        const definitionIds = workflowReferences
          ? referencesForSource?.map(reference => reference.definitionId)
          : args.workflowIds;

        try {
          const instances = await source.dataIndexService.fetchInstances({
            definitionIds,
            filter: args.filter,
          });
          return {
            sourceId: source.id,
            instances: instances.map(instance => ({
              ...instance,
              sourceId: source.id,
              sourceName: source.name,
              oslVersion: source.oslVersion,
            })),
          };
        } catch (error) {
          if (this.dataIndexSources.length === 1) {
            throw error;
          }

          this.logger?.error(
            `Failed to fetch instances from Data Index source ${source.id}: ${error}`,
          );
          return {
            sourceId: source.id,
            error,
            instances: [] as ProcessInstance[],
          };
        }
      }),
    );

    const unavailableSourceIds = sourceResults
      .filter(result => 'error' in result)
      .map(result => result.sourceId);
    const allInstances = sourceResults.flatMap(result => result.instances);
    const totalCount = allInstances.length;
    const sortField = args.pagination?.sortField ?? 'start';
    const order = args.pagination?.order?.toUpperCase() ?? 'ASC';
    allInstances.sort((left, right) =>
      compareInstances(left, right, sortField, order),
    );

    const offset = Math.max(0, args.pagination?.offset ?? 0);
    const pageEnd =
      args.pagination?.limit === undefined
        ? undefined
        : offset + Math.max(0, args.pagination.limit);

    return {
      instances: allInstances.slice(offset, pageEnd),
      totalCount,
      unavailableSourceIds,
    };
  }

  public async fetchDefinitionIdsFromInstances(args: {
    targetEntity: string;
  }): Promise<string[]> {
    if (this.dataIndexSources.length === 1) {
      return await this.primaryDataIndexSource.dataIndexService.fetchDefinitionIdsFromInstances(
        args,
      );
    }

    const definitionIdsBySource = await Promise.all(
      this.dataIndexSources.map(async source => {
        try {
          return await source.dataIndexService.fetchDefinitionIdsFromInstances(
            args,
          );
        } catch {
          return [];
        }
      }),
    );
    return Array.from(new Set(definitionIdsBySource.flat()));
  }

  public async fetchWorkflowSource(args: {
    definitionId: string;
    sourceId?: string;
  }): Promise<string | undefined> {
    const { definitionId, sourceId } = args;
    return await this.getDataIndexSource(
      sourceId,
    ).dataIndexService.fetchWorkflowSource(definitionId);
  }

  public async fetchInstanceVariables(args: {
    instanceId: string;
    sourceId?: string;
  }): Promise<object | undefined> {
    const { instanceId, sourceId } = args;
    return await this.getDataIndexSource(
      sourceId,
    ).dataIndexService.fetchInstanceVariables(instanceId);
  }

  public async fetchInstance(args: {
    instanceId: string;
    sourceId?: string;
  }): Promise<ProcessInstance | undefined> {
    const { instanceId, sourceId } = args;
    const source = this.getDataIndexSource(sourceId);
    const instance = await source.dataIndexService.fetchInstance(instanceId);
    return instance
      ? {
          ...instance,
          sourceId: source.id,
          sourceName: source.name,
          oslVersion: source.oslVersion,
        }
      : undefined;
  }

  // SonataFlow Service Wrapper

  public async fetchWorkflowInfoOnService(args: {
    definitionId: string;
    serviceUrl: string;
  }): Promise<WorkflowInfo | undefined> {
    return await this.sonataFlowService.fetchWorkflowInfoOnService(args);
  }

  public async fetchWorkflowDefinition(args: {
    definitionId: string;
    sourceId?: string;
  }): Promise<WorkflowDefinition | undefined> {
    const { definitionId, sourceId } = args;
    if (sourceId === undefined) {
      return await this.sonataFlowService.fetchWorkflowDefinition(definitionId);
    }

    const source =
      await this.getDataIndexSource(
        sourceId,
      ).dataIndexService.fetchWorkflowSource(definitionId);
    return source ? fromWorkflowSource(source) : undefined;
  }

  public async fetchWorkflowOverviews(args: {
    pagination?: Pagination;
    filter?: Filter;
    targetEntity?: string;
  }): Promise<WorkflowOverview[] | undefined> {
    const workflowReferences =
      this.workflowCacheService.workflowReferences ?? [];
    const overviews = await this.sonataFlowService.fetchWorkflowOverviews({
      workflowReferences:
        workflowReferences.length > 0 ? workflowReferences : undefined,
      pagination: args.pagination,
      filter: args.filter,
      targetEntity: args.targetEntity,
    });

    if (!overviews?.length) {
      return overviews;
    }

    const isMultiSource = this.dataIndexSources.length > 1;
    const sourceIds = Array.from(
      new Set(
        overviews.map(
          overview => overview.sourceId ?? this.primaryDataIndexSource.id,
        ),
      ),
    );
    const serviceUrlsBySource = new Map<string, Record<string, string>>();
    await Promise.all(
      sourceIds.map(async sourceId => {
        const source =
          this.dataIndexSources.find(item => item.id === sourceId) ??
          this.primaryDataIndexSource;
        try {
          serviceUrlsBySource.set(
            sourceId,
            await source.dataIndexService.fetchWorkflowServiceUrls(),
          );
        } catch (error) {
          if (!isMultiSource) {
            throw error;
          }
          serviceUrlsBySource.set(sourceId, {});
        }
      }),
    );

    return Promise.all(
      overviews.map(async overview => {
        const updatedOverview = overview;
        const sourceId = overview.sourceId ?? this.primaryDataIndexSource.id;
        updatedOverview.isAvailable = isMultiSource
          ? this.workflowCacheService.isAvailable(
              updatedOverview.workflowId,
              'skip',
              sourceId,
            )
          : this.workflowCacheService.isAvailable(updatedOverview.workflowId);
        const serviceUrl =
          serviceUrlsBySource.get(sourceId)?.[updatedOverview.workflowId];
        if (!updatedOverview.isAvailable && serviceUrl) {
          updatedOverview.availability =
            await this.sonataFlowService.pingWorkflowService({
              definitionId: updatedOverview.workflowId,
              serviceUrl,
            });
        }
        return updatedOverview;
      }),
    );
  }

  public async executeWorkflowAsCloudEvent(args: {
    definitionId: string;
    workflowSource: string;
    workflowEventType: string;
    contextAttribute: string;
    inputData?: ProcessInstanceVariables;
    authTokens?: Array<AuthToken>;
    backstageToken?: string;
  }) {
    return await this.sonataFlowService.executeWorkflowAsCloudEvent(args);
  }

  public async executeWorkflow(args: {
    definitionId: string;
    serviceUrl: string;
    inputData?: ProcessInstanceVariables;
    authTokens?: Array<AuthToken>;
    backstageToken?: string | undefined;
  }): Promise<WorkflowExecutionResponse | undefined> {
    return await this.sonataFlowService.executeWorkflow(args);
  }

  public async retriggerWorkflow(args: {
    definitionId: string;
    instanceId: string;
    serviceUrl: string;
    authTokens?: Array<AuthToken>;
    backstageToken?: string | undefined;
  }): Promise<boolean | undefined> {
    return this.sonataFlowService.retriggerInstance(args);
  }

  public async fetchWorkflowOverview(args: {
    definitionId: string;
  }): Promise<WorkflowOverview | undefined> {
    const { definitionId } = args;
    const isWorkflowAvailable =
      this.workflowCacheService.isAvailable(definitionId);
    const overview =
      await this.sonataFlowService.fetchWorkflowOverview(definitionId);
    if (overview) {
      overview.isAvailable = isWorkflowAvailable; // workflow overview is avaiable but the workflow itself is not
      if (!isWorkflowAvailable) {
        overview.availability =
          await this.sonataFlowService.pingWorkflowService({
            definitionId,
            serviceUrl: (
              await this.dataIndexService.fetchWorkflowServiceUrls()
            )[definitionId],
          });
      }
    }
    return overview;
  }

  public async fetchWorkflowLogsByInstance(args: {
    instance: ProcessInstanceDTO;
  }): Promise<WorkflowLogsResponse> {
    return this.workflowLogProvider?.fetchWorkflowLogsByInstance(
      args.instance,
    ) as WorkflowLogsResponse;
  }

  public hasLogProvider(): boolean {
    if (this.workflowLogProvider) {
      return true;
    }
    return false;
  }

  public async pingWorkflowService(args: {
    definitionId: string;
    serviceUrl: string;
  }): Promise<boolean | undefined> {
    const { definitionId, serviceUrl } = args;
    const isServiceUp = await this.sonataFlowService.pingWorkflowService({
      definitionId,
      serviceUrl,
    });
    return isServiceUp.isAvailable;
  }
}
