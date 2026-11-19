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
  ProcessInstance,
  ProcessInstanceState,
  ProcessInstanceStatusDTO,
  WorkflowOverview,
  WorkflowRunStatusDTO,
} from '@red-hat-developer-hub/backstage-plugin-orchestrator-common';

import {
  generateProcessInstance,
  generateTestExecuteWorkflowResponse,
  generateTestWorkflowOverview,
} from '../test-utils';
import {
  getProcessInstancesStatusDTOFromString,
  mapGatewayInstanceToProcessInstanceDTO,
  mapToExecuteWorkflowResponseDTO,
  mapToProcessInstanceDTO,
  mapToWorkflowOverviewDTO,
  mapToWorkflowRunStatusDTO,
} from './V2Mappings';

describe('scenarios to verify executeWorkflowResponseDTO', () => {
  it('correctly maps positive scenario response', async () => {
    const execWorkflowResp = generateTestExecuteWorkflowResponse();
    const mappedValue = mapToExecuteWorkflowResponseDTO(
      'test_workflowId',
      execWorkflowResp,
    );
    expect(mappedValue).toBeDefined();
    expect(mappedValue.id).toBeDefined();
    expect(Object.keys(mappedValue).length).toBe(1);
  });

  it('throws error when no id attribute present in response', async () => {
    expect(() => {
      mapToExecuteWorkflowResponseDTO('workflowId', { id: '' });
    }).toThrow(
      `Error while mapping ExecuteWorkflowResponse to ExecuteWorkflowResponseDTO for workflow with id`,
    );
  });
});

describe('scenarios to verify mapToWorkflowOverviewDTO', () => {
  it('correctly maps WorkflowOverview', () => {
    // Arrange
    const overview: WorkflowOverview = generateTestWorkflowOverview({});

    // Act
    const result = mapToWorkflowOverviewDTO(overview);

    // Assert
    expect(result.workflowId).toBe(overview.workflowId);
    expect(result.name).toBe(overview.name);
    expect(result.format).toBe(overview.format);
    expect(result.lastTriggeredMs).toBe(overview.lastTriggeredMs);
    expect(result.sourceId).toBe('default');
    expect(result.sourceName).toBe('Data Index');

    expect(result.lastRunStatus).toBe(ProcessInstanceStatusDTO.Completed);
    expect(result.description).toBe(overview.description);
  });

  it('maps Data Index source metadata', () => {
    const overview: WorkflowOverview = {
      workflowId: 'migration-workflow',
      format: 'yaml',
      sourceId: 'osl-v2',
      sourceName: 'OSL v2',
      sourceDescription: 'New runtime for migration testing',
      oslVersion: 'v2',
    };

    const result = mapToWorkflowOverviewDTO(overview);

    expect(result).toMatchObject({
      workflowId: 'migration-workflow',
      sourceId: 'osl-v2',
      sourceName: 'OSL v2',
      sourceDescription: 'New runtime for migration testing',
      oslVersion: 'v2',
    });
  });

  it('maps workflow run count fields', () => {
    const overview: WorkflowOverview = generateTestWorkflowOverview({
      workflowRunStats: {
        successCount: 8,
        errorCount: 2,
        totalCount: 10,
        successRatio: 0.8,
        runsLastMonth: 10,
      },
    });

    const result = mapToWorkflowOverviewDTO(overview);

    expect(result.workflowRunStats).toEqual({
      successCount: 8,
      errorCount: 2,
      totalCount: 10,
      successRatio: 0.8,
      runsLastMonth: 10,
    });
  });
});
describe('scenarios to verify mapGatewayInstanceToProcessInstanceDTO', () => {
  it('maps Gateway metadata and normalizes RUNNING to ACTIVE', () => {
    const result = mapGatewayInstanceToProcessInstanceDTO(
      {
        id: 'gateway-instance-1',
        namespace: 'default',
        name: 'yamlgreet',
        version: '1.0.0',
        status: 'RUNNING',
        startedAt: '2026-11-18T12:00:00.000Z',
      },
      'osl-v2',
      'OSL v2 Gateway',
    );

    expect(result).toEqual({
      id: 'gateway-instance-1',
      sourceId: 'osl-v2',
      sourceName: 'OSL v2 Gateway',
      version: '1.0.0',
      processId: 'yamlgreet',
      processName: 'yamlgreet',
      state: ProcessInstanceStatusDTO.Active,
      start: '2026-11-18T12:00:00.000Z',
      end: undefined,
      duration: undefined,
      nodes: [],
    });
  });
});

describe('scenarios to verify mapToProcessInstanceDTO', () => {
  it('correctly maps ProcessInstanceDTO for not completed workflow', () => {
    // Arrange
    const processInstanceV1: ProcessInstance = generateProcessInstance(1);
    processInstanceV1.end = undefined;

    // Act
    const result = mapToProcessInstanceDTO(processInstanceV1);

    // Assert
    expect(result).toBeDefined();
    expect(result.id).toBeDefined();
    expect(result.start).toBeDefined();
    expect(result.start).toEqual(processInstanceV1.start);
    expect(result.end).toBeUndefined();
    expect(result.duration).toBeUndefined();
    expect(result.state).toBeDefined();
    expect(result.state).toBe(ProcessInstanceStatusDTO.Active);
    expect(result.description).toEqual(processInstanceV1.description);
    expect(result.workflowdata).toEqual(
      // @ts-ignore
      processInstanceV1?.variables?.workflowdata,
    );
  });
  it('does not throw and omits duration when start is missing', () => {
    // Arrange
    const processInstanceV1: ProcessInstance = generateProcessInstance(1);
    processInstanceV1.start = undefined as unknown as string;

    // Act
    const result = mapToProcessInstanceDTO(processInstanceV1);

    // Assert
    expect(result.duration).toBeUndefined();
    expect(result.start).toBeUndefined();
  });
  it('does not throw and omits duration when start is invalid', () => {
    // Arrange
    const processInstanceV1: ProcessInstance = generateProcessInstance(1);
    processInstanceV1.start = 'not-a-date';

    // Act
    const result = mapToProcessInstanceDTO(processInstanceV1);

    // Assert
    expect(result.duration).toBeUndefined();
    expect(result.start).toBe('not-a-date');
  });
  it('correctly maps ProcessInstanceDTO', () => {
    // Arrange
    const processIntanceV1: ProcessInstance = generateProcessInstance(1);

    const start = DateTime.fromISO(processIntanceV1.start as string, {
      setZone: true,
    });
    const end = DateTime.fromISO(processIntanceV1.end as string, {
      setZone: true,
    });
    const duration = Duration.fromMillis(end.diff(start).toMillis())
      .shiftTo('hours', 'minutes', 'seconds')
      .toHuman({ unitDisplay: 'long' });
    // Act
    const result = mapToProcessInstanceDTO(processIntanceV1);

    // Assert
    expect(result.id).toBeDefined();
    expect(result.start).toEqual(processIntanceV1.start);
    expect(result.end).toBeDefined();
    expect(result.end).toEqual(processIntanceV1.end);
    expect(result.duration).toEqual(duration);

    expect(result).toBeDefined();
    expect(result.state).toBeDefined();
    expect(result.state).toBe(ProcessInstanceStatusDTO.Active);
    expect(processIntanceV1.state).toBeDefined();
    expect(result.end).toEqual(processIntanceV1.end);
    expect(result.duration).toEqual(duration);
    expect(result.description).toEqual(processIntanceV1.description);
    expect(result.workflowdata).toEqual(
      // @ts-ignore
      processIntanceV1?.variables?.workflowdata,
    );
  });

  it('maps the source metadata on a process instance', () => {
    const processInstance: ProcessInstance = {
      ...generateProcessInstance(1),
      sourceId: 'source-b',
      sourceName: 'Data Index B',
      oslVersion: 'v2',
    };

    const result = mapToProcessInstanceDTO(processInstance);

    expect(result).toMatchObject({
      sourceId: 'source-b',
      sourceName: 'Data Index B',
      oslVersion: 'v2',
    });
  });
});

describe('scenarios to verify mapToWorkflowRunStatusDTO', () => {
  it('correctly maps ProcessInstanceState to WorkflowRunStatusDTO', async () => {
    const mappedValue: WorkflowRunStatusDTO = mapToWorkflowRunStatusDTO(
      ProcessInstanceState.Active,
    );

    expect(mappedValue).toBeDefined();
    expect(mappedValue.key).toBeDefined();
    expect(mappedValue.value).toBeDefined();
    expect(mappedValue.key).toEqual('Active');
    expect(mappedValue.value).toEqual('ACTIVE');
  });
});

describe('scenarios to verify getProcessInstancesStatusDTOFromString', () => {
  it('maps ACTIVE state to ProcessInstanceStatusDTO.Active', () => {
    const result = getProcessInstancesStatusDTOFromString(
      ProcessInstanceState.Active,
    );
    expect(result).toBe(ProcessInstanceStatusDTO.Active);
  });

  it('maps ERROR state to ProcessInstanceStatusDTO.Error', () => {
    const result = getProcessInstancesStatusDTOFromString(
      ProcessInstanceState.Error,
    );
    expect(result).toBe(ProcessInstanceStatusDTO.Error);
  });

  it('maps COMPLETED state to ProcessInstanceStatusDTO.Completed', () => {
    const result = getProcessInstancesStatusDTOFromString(
      ProcessInstanceState.Completed,
    );
    expect(result).toBe(ProcessInstanceStatusDTO.Completed);
  });

  it('maps ABORTED state to ProcessInstanceStatusDTO.Aborted', () => {
    const result = getProcessInstancesStatusDTOFromString(
      ProcessInstanceState.Aborted,
    );
    expect(result).toBe(ProcessInstanceStatusDTO.Aborted);
  });

  it('maps SUSPENDED state to ProcessInstanceStatusDTO.Suspended', () => {
    const result = getProcessInstancesStatusDTOFromString(
      ProcessInstanceState.Suspended,
    );
    expect(result).toBe(ProcessInstanceStatusDTO.Suspended);
  });

  it('throws for an invalid state string', () => {
    expect(() => {
      getProcessInstancesStatusDTOFromString('INVALID_STATE');
    }).toThrow(
      'state INVALID_STATE is not one of the values of type ProcessInstanceStatusDTO',
    );
  });
});
