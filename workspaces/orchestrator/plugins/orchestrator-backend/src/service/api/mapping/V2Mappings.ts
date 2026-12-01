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

import { DateTime, Duration } from 'luxon';

import {
  capitalize,
  ExecuteWorkflowResponseDTO,
  extractWorkflowFormat,
  fromWorkflowSource,
  NodeInstance,
  NodeInstanceDTO,
  ProcessInstance,
  ProcessInstanceDTO,
  ProcessInstanceState,
  ProcessInstanceStatusDTO,
  WorkflowDTO,
  WorkflowExecutionResponse,
  WorkflowFormatDTO,
  WorkflowOverview,
  WorkflowOverviewDTO,
  WorkflowRunStatusDTO,
  type ProcessInstanceStatusDTO as ProcessInstanceStatusDTOType,
} from '@red-hat-developer-hub/backstage-plugin-orchestrator-common';

import type {
  WorkflowGatewayDefinitionReference,
  WorkflowGatewayInstance,
} from '../../WorkflowGatewayService';

// Mapping functions
export function mapToWorkflowOverviewDTO(
  overview: WorkflowOverview,
): WorkflowOverviewDTO {
  return {
    name: overview.name,
    format: overview.format,
    workflowId: overview.workflowId,
    sourceId: overview.sourceId ?? 'default',
    sourceName: overview.sourceName ?? 'Data Index',
    sourceDescription: overview.sourceDescription,
    oslVersion: overview.oslVersion,
    description: overview.description,
    lastRunId: overview.lastRunId,
    lastRunStatus: overview.lastRunStatus
      ? getProcessInstancesStatusDTOFromString(overview.lastRunStatus)
      : undefined,
    lastTriggeredMs: overview.lastTriggeredMs,
    isAvailable: overview.isAvailable,
    availability: overview.availability,
    version: overview.version,
    workflowRunStats: overview.workflowRunStats,
  };
}

export function mapGatewayDefinitionToWorkflowOverviewDTO(
  definition: WorkflowGatewayDefinitionReference,
  source: { id: string; name: string; description?: string },
): WorkflowOverviewDTO {
  return {
    workflowId: definition.name,
    name: definition.name,
    namespace: definition.namespace,
    version: definition.version,
    // The Gateway returns a parsed JSON document; it does not preserve the
    // original YAML-versus-JSON authoring format.
    format: 'json',
    sourceId: source.id,
    sourceName: source.name,
    sourceDescription: source.description,
  };
}

export function getWorkflowFormatDTO(source: string): WorkflowFormatDTO {
  return extractWorkflowFormat(source);
}

export function mapToWorkflowDTO(source: string): WorkflowDTO {
  const definition = fromWorkflowSource(source);
  return {
    annotations: definition.annotations,
    description: definition.description,
    name: definition.name,
    format: getWorkflowFormatDTO(source),
    id: definition.id,
  };
}

export function getProcessInstancesStatusDTOFromString(
  state: string,
): ProcessInstanceStatusDTOType {
  if (
    !Object.values(ProcessInstanceStatusDTO).includes(
      state as ProcessInstanceStatusDTOType,
    )
  ) {
    throw new Error(
      `state ${state} is not one of the values of type ProcessInstanceStatusDTO`,
    );
  }
  return state as ProcessInstanceStatusDTOType;
}

export function mapToProcessInstanceDTO(
  processInstance: ProcessInstance,
): ProcessInstanceDTO {
  const start = DateTime.fromISO(processInstance.start as string, {
    setZone: true,
  });
  const end = DateTime.fromISO(processInstance.end as string, {
    setZone: true,
  });
  // Avoid Luxon's "Invalid unit value NaN" when timestamps are missing/invalid.
  const duration =
    start.isValid && end.isValid
      ? Duration.fromMillis(end.diff(start).toMillis())
          .shiftTo('hours', 'minutes', 'seconds')
          .toHuman({ unitDisplay: 'long' })
      : undefined;

  let variables: Record<string, unknown> | undefined;
  if (typeof processInstance?.variables === 'string') {
    variables = JSON.parse(processInstance?.variables);
  } else {
    variables = processInstance?.variables;
  }

  return {
    id: processInstance.id,
    sourceId: processInstance.sourceId,
    sourceName: processInstance.sourceName,
    oslVersion: processInstance.oslVersion,
    version: processInstance.version,
    processId: processInstance.processId,
    processName: processInstance.processName,
    description: processInstance.description,
    serviceUrl: processInstance.serviceUrl,
    executionSummary: processInstance.executionSummary,
    endpoint: processInstance.endpoint,
    error: processInstance.error,
    start: processInstance.start,
    end: processInstance.end,
    duration: duration,
    // @ts-ignore
    workflowdata: variables?.workflowdata,
    initiatorEntity: variables?.initiatorEntity as string,
    targetEntity: variables?.targetEntity as string,
    state: processInstance.state
      ? getProcessInstancesStatusDTOFromString(processInstance.state)
      : undefined,
    nodes: processInstance.nodes.map(mapToNodeInstanceDTO),
  };
}

export function mapGatewayInstanceToProcessInstanceDTO(
  instance: WorkflowGatewayInstance,
  sourceId: string,
  sourceName: string,
): ProcessInstanceDTO {
  const state =
    instance.status === 'RUNNING'
      ? ProcessInstanceStatusDTO.Active
      : getProcessInstancesStatusDTOFromString(instance.status);
  const startDate = instance.startedAt
    ? DateTime.fromISO(instance.startedAt, { setZone: true })
    : undefined;
  const endDate = instance.endedAt
    ? DateTime.fromISO(instance.endedAt, { setZone: true })
    : undefined;
  const duration =
    startDate?.isValid && endDate?.isValid
      ? Duration.fromMillis(endDate.diff(startDate).toMillis())
          .shiftTo('hours', 'minutes', 'seconds')
          .toHuman({ unitDisplay: 'long' })
      : undefined;

  return {
    id: instance.id,
    sourceId,
    sourceName,
    version: instance.version,
    processId: instance.name,
    processName: instance.name,
    state,
    start: instance.startedAt,
    end: instance.endedAt,
    duration,
    nodes: [],
  };
}

export function mapToNodeInstanceDTO(
  nodeInstance: NodeInstance,
): NodeInstanceDTO {
  return { ...nodeInstance, __typename: 'NodeInstance' };
}

export function mapToExecuteWorkflowResponseDTO(
  workflowId: string,
  workflowExecutionResponse: WorkflowExecutionResponse,
): ExecuteWorkflowResponseDTO {
  if (!workflowExecutionResponse?.id) {
    throw new Error(
      `Error while mapping ExecuteWorkflowResponse to ExecuteWorkflowResponseDTO for workflow with id ${workflowId}`,
    );
  }

  return {
    id: workflowExecutionResponse.id,
  };
}

export function mapToWorkflowRunStatusDTO(
  status: ProcessInstanceState,
): WorkflowRunStatusDTO {
  return {
    key: capitalize(status),
    value: status,
  };
}
