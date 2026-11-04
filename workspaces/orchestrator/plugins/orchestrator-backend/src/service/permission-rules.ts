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

import {
  createPermissionResourceRef,
  createPermissionRule,
} from '@backstage/plugin-permission-node';

import { z } from 'zod/v3';

import {
  ORCHESTRATOR_WORKFLOW_RESOURCE_TYPE,
  WorkflowOverview,
} from '@red-hat-developer-hub/backstage-plugin-orchestrator-common';

import type { OrchestratorService } from './OrchestratorService';

export type OrchestratorFilter = {
  key: string;
  values: unknown[];
};

/**
 * The OrchestratorFilters type is a recursive type that can be used to create complex filter structures.
 * It can be used to create filters that are a combination of other filters, or a negation of a filter.
 *
 */
export type OrchestratorFilters =
  | { anyOf: OrchestratorFilters[] }
  | { allOf: OrchestratorFilters[] }
  | { not: OrchestratorFilters }
  | OrchestratorFilter;

export type WorkflowIdParam = { workflowId: string; sourceId?: string };

export type WorkflowIdRuleParams = {
  workflowIds?: string[];
  workflowReferences?: string[];
};

export const serializeWorkflowReference = (
  sourceId: string,
  workflowId: string,
): string => JSON.stringify([sourceId, workflowId]);

const matchesSerializedWorkflowReference = (
  serializedReference: string,
  workflow: WorkflowIdParam,
): boolean => {
  try {
    const reference = JSON.parse(serializedReference) as unknown;
    return (
      Array.isArray(reference) &&
      reference.length === 2 &&
      reference[0] === (workflow.sourceId ?? 'default') &&
      reference[1] === workflow.workflowId
    );
  } catch {
    return false;
  }
};

/**
 * Resource reference for orchestrator workflows
 */
export const orchestratorWorkflowResourceRef = createPermissionResourceRef<
  WorkflowIdParam,
  OrchestratorFilter
>().with({
  pluginId: 'orchestrator',
  resourceType: ORCHESTRATOR_WORKFLOW_RESOURCE_TYPE,
});

/**
 * Permission rule for orchestrator workflows
 */
export const isWorkflowId = createPermissionRule<
  typeof orchestratorWorkflowResourceRef,
  WorkflowIdRuleParams
>({
  name: 'IS_ALLOWED_WORKFLOW_ID',
  description: 'Allow workflows matching the specified workflow IDs',
  resourceRef: orchestratorWorkflowResourceRef,
  paramsSchema: z
    .object({
      workflowIds: z
        .array(z.string())
        .optional()
        .describe('List of workflow IDs to match across sources'),
      workflowReferences: z
        .array(z.string())
        .optional()
        .describe('List of JSON-encoded [sourceId, workflowId] pairs to match'),
    })
    .refine(
      params =>
        params.workflowIds !== undefined ||
        params.workflowReferences !== undefined,
      'Specify workflowIds or workflowReferences',
    ),
  apply: (
    workflow: WorkflowIdParam,
    { workflowIds, workflowReferences }: WorkflowIdRuleParams,
  ) =>
    Boolean(
      workflowIds?.includes(workflow.workflowId) ||
      workflowReferences?.some(reference =>
        matchesSerializedWorkflowReference(reference, workflow),
      ),
    ),
  toQuery: ({ workflowIds, workflowReferences }: WorkflowIdRuleParams) =>
    workflowReferences
      ? { key: 'workflowReferences', values: workflowReferences }
      : { key: 'workflowIds', values: workflowIds ?? [] },
});

/**
 * All orchestrator permission rules
 */
export const orchestratorPermissionRules = [isWorkflowId];

export async function fetchWorkflowResources(
  orchestratorService: OrchestratorService,
  resourceRefs: string[],
): Promise<WorkflowOverview[]> {
  const results = await Promise.all(
    resourceRefs.map(resourceRef =>
      orchestratorService.fetchWorkflowOverview({
        definitionId: resourceRef,
      }),
    ),
  );
  return results.filter(r => r !== undefined);
}
