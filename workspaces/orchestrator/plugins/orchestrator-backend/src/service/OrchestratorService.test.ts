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
  ProcessInstance,
  WorkflowDefinition,
  WorkflowExecutionResponse,
  WorkflowInfo,
  WorkflowOverview,
} from '@red-hat-developer-hub/backstage-plugin-orchestrator-common';

import { DataIndexService } from './DataIndexService';
import { DataIndexServiceRegistry } from './DataIndexServiceRegistry';
import { OrchestratorService } from './OrchestratorService';
import { SonataFlowService } from './SonataFlowService';
import { WorkflowCacheService } from './WorkflowCacheService';

// Mocked data helpers
const createInstanceIdMock = (x: number): string => `instance${x}`;
const createDefinitionIdMock = (x: number): string => `definition${x}`;
const createWorkflowInfoMock = (x: number): WorkflowInfo => {
  return {
    id: createDefinitionIdMock(x),
  };
};
const createWorkflowOverviewMock = (x: number): WorkflowOverview => {
  return {
    workflowId: createDefinitionIdMock(x),
    format: 'yaml',
  };
};
const createWorkflowOverviewsMock = (size: number): WorkflowOverview[] =>
  Array.from({ length: size }, (_, i) => createWorkflowOverviewMock(i + 1));
const createInstanceMock = (x: number): ProcessInstance => {
  return {
    id: createInstanceIdMock(x),
    processId: createDefinitionIdMock(x),
    endpoint: `endpoint${x}`,
    nodes: [],
  };
};
const createInstancesMock = (size: number): ProcessInstance[] => {
  const result: ProcessInstance[] = [];
  for (let i = 1; i <= size; i++) {
    result.push(createInstanceMock(i));
  }
  return result;
};

// Mocked data
const instanceId = createInstanceIdMock(1);
const definitionId = createDefinitionIdMock(1);
const workflowInfo = createWorkflowInfoMock(1);
const workflowOverviews = createWorkflowOverviewsMock(3);
const instance = createInstanceMock(1);
const instances = createInstancesMock(3);
const serviceUrl = 'http://localhost';
const inputData = { foo: 'bar' };

// Mocked dependencies
const sonataFlowServiceMock = {} as SonataFlowService;
const workflowCacheServiceMock = {} as WorkflowCacheService;
const dataIndexServiceMock = {} as DataIndexService;

// Target
const orchestratorService = new OrchestratorService(
  sonataFlowServiceMock,
  dataIndexServiceMock,
  workflowCacheServiceMock,
);

describe('OrchestratorService', () => {
  describe('abortWorkflowInstance', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('should execute the operation', async () => {
      sonataFlowServiceMock.abortInstance = jest.fn(
        (_args: {
          definitionId: string;
          instanceId: string;
          serviceUrl: string;
        }) => Promise.resolve(),
      );

      await orchestratorService.abortWorkflowInstance({
        definitionId,
        instanceId,
        serviceUrl,
      });

      expect(sonataFlowServiceMock.abortInstance).toHaveBeenCalledWith({
        definitionId,
        instanceId,
        serviceUrl,
      });
    });
  });

  describe('fetchInstances', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('should throw error when data index returns error', async () => {
      const errMsg = 'Failed to load instances';
      dataIndexServiceMock.fetchInstances = jest.fn().mockImplementation(() => {
        throw new Error(errMsg);
      });

      const promise = orchestratorService.fetchInstances({});
      await expect(promise).rejects.toThrow(errMsg);
    });

    it('should execute the operation', async () => {
      dataIndexServiceMock.fetchInstances = jest
        .fn()
        .mockResolvedValue(instances);
      const pagination = { limit: 5, offset: 10 };
      const filter = {
        field: 'state',
        operator: 'EQ' as const,
        value: 'ACTIVE',
      };

      const result = await orchestratorService.fetchInstances({
        pagination,
        filter,
        workflowIds: [definitionId],
      });

      expect(result).toHaveLength(instances.length);
      expect(dataIndexServiceMock.fetchInstances).toHaveBeenCalledWith({
        definitionIds: [definitionId],
        pagination,
        filter,
      });
    });

    it('aggregates instances from authorized sources before global pagination', async () => {
      const duplicateInstance = {
        ...createInstanceMock(1),
        id: 'shared-instance-id',
        processId: 'shared-workflow-id',
        start: '2026-10-28T12:00:00Z',
      };
      const sourceADataIndex = {
        fetchInstances: jest.fn().mockResolvedValue([
          duplicateInstance,
          {
            ...createInstanceMock(2),
            start: '2026-10-28T10:00:00-05:00',
          },
        ]),
      } as unknown as DataIndexService;
      const sourceBDataIndex = {
        fetchInstances: jest.fn().mockResolvedValue([
          {
            ...duplicateInstance,
            endpoint: 'source-b-endpoint',
            start: '2026-10-28T13:00:00Z',
          },
        ]),
      } as unknown as DataIndexService;
      const registry = new DataIndexServiceRegistry([
        {
          id: 'source-a',
          name: 'Source A',
          url: 'http://data-index-a',
          oslVersion: 'v1',
          dataIndexService: sourceADataIndex,
        },
        {
          id: 'source-b',
          name: 'Source B',
          url: 'http://data-index-b',
          oslVersion: 'v2',
          dataIndexService: sourceBDataIndex,
        },
      ]);
      const sourceAwareCache = {
        workflowReferences: [
          { sourceId: 'source-a', definitionId: 'shared-workflow-id' },
          { sourceId: 'source-a', definitionId: 'workflow-a' },
          { sourceId: 'source-b', definitionId: 'shared-workflow-id' },
        ],
      } as unknown as WorkflowCacheService;
      const service = new OrchestratorService(
        sonataFlowServiceMock,
        sourceADataIndex,
        sourceAwareCache,
        undefined,
        registry,
      );

      const result = await service.fetchInstancesResult({
        workflowReferences: [
          { sourceId: 'source-a', definitionId: 'shared-workflow-id' },
          { sourceId: 'source-a', definitionId: 'workflow-a' },
          { sourceId: 'source-b', definitionId: 'shared-workflow-id' },
        ],
        pagination: {
          offset: 1,
          limit: 1,
          sortField: 'start',
          order: 'DESC',
        },
      });

      expect(sourceADataIndex.fetchInstances).toHaveBeenCalledWith({
        definitionIds: ['shared-workflow-id', 'workflow-a'],
        filter: undefined,
      });
      expect(sourceBDataIndex.fetchInstances).toHaveBeenCalledWith({
        definitionIds: ['shared-workflow-id'],
        filter: undefined,
      });
      expect(result).toMatchObject({
        totalCount: 3,
        unavailableSourceIds: [],
        instances: [
          {
            id: 'shared-instance-id',
            sourceId: 'source-b',
            sourceName: 'Source B',
            oslVersion: 'v2',
          },
        ],
      });
    });

    it('returns partial instances and identifies a failed source', async () => {
      const sourceADataIndex = {
        fetchInstances: jest.fn().mockResolvedValue([createInstanceMock(1)]),
      } as unknown as DataIndexService;
      const sourceBDataIndex = {
        fetchInstances: jest
          .fn()
          .mockRejectedValue(new Error('Data Index unavailable')),
      } as unknown as DataIndexService;
      const registry = new DataIndexServiceRegistry([
        {
          id: 'source-a',
          name: 'Source A',
          url: 'http://data-index-a',
          dataIndexService: sourceADataIndex,
        },
        {
          id: 'source-b',
          name: 'Source B',
          url: 'http://data-index-b',
          dataIndexService: sourceBDataIndex,
        },
      ]);
      const service = new OrchestratorService(
        sonataFlowServiceMock,
        sourceADataIndex,
        workflowCacheServiceMock,
        undefined,
        registry,
      );

      const result = await service.fetchInstancesResult({
        workflowReferences: [
          { sourceId: 'source-a', definitionId: 'definition1' },
          { sourceId: 'source-b', definitionId: 'definition2' },
        ],
      });

      expect(result).toMatchObject({
        totalCount: 1,
        unavailableSourceIds: ['source-b'],
        instances: [{ id: 'instance1', sourceId: 'source-a' }],
      });
    });
  });

  describe('fetchWorkflowOverviews', () => {
    const availabilityResponse = {
      isAvailable: false,
      statusCode: 503,
      urlToFetch: `${serviceUrl}/management/processes/${definitionId}`,
      reason: 'Service Unavailable',
    };

    beforeEach(() => {
      jest.clearAllMocks();
      sonataFlowServiceMock.pingWorkflowService = jest
        .fn()
        .mockResolvedValue(availabilityResponse);
      dataIndexServiceMock.fetchWorkflowServiceUrls = jest
        .fn()
        .mockResolvedValue({ [definitionId]: serviceUrl });
    });

    it('should throw error when data index returns error', async () => {
      const errMsg = 'Failed to get workflows overview';
      sonataFlowServiceMock.fetchWorkflowOverviews = jest
        .fn()
        .mockImplementation(() => {
          throw new Error(errMsg);
        });

      const promise = orchestratorService.fetchWorkflowOverviews({});
      await expect(promise).rejects.toThrow();
    });

    it('should execute the operation', async () => {
      sonataFlowServiceMock.fetchWorkflowOverviews = jest
        .fn()
        .mockResolvedValue(workflowOverviews);
      workflowCacheServiceMock.isAvailable = jest.fn().mockReturnValue(true);

      const result = await orchestratorService.fetchWorkflowOverviews({});

      expect(result).toHaveLength(workflowOverviews.length);
      expect(sonataFlowServiceMock.fetchWorkflowOverviews).toHaveBeenCalled();
      expect(sonataFlowServiceMock.pingWorkflowService).not.toHaveBeenCalled();
    });

    it('pings unavailable workflows and sets availability on each overview', async () => {
      sonataFlowServiceMock.fetchWorkflowOverviews = jest
        .fn()
        .mockResolvedValue([createWorkflowOverviewMock(1)]);
      workflowCacheServiceMock.isAvailable = jest.fn().mockReturnValue(false);

      const result = await orchestratorService.fetchWorkflowOverviews({});

      expect(result).toHaveLength(1);
      expect(result?.[0].isAvailable).toBe(false);
      expect(result?.[0].availability).toEqual(availabilityResponse);
      expect(
        dataIndexServiceMock.fetchWorkflowServiceUrls,
      ).toHaveBeenCalledTimes(1);
      expect(sonataFlowServiceMock.pingWorkflowService).toHaveBeenCalledWith({
        definitionId,
        serviceUrl,
      });
    });

    it('uses each workflow source for cache checks and service URLs', async () => {
      const sourceADataIndex = {
        fetchWorkflowServiceUrls: jest.fn().mockResolvedValue({
          [definitionId]: 'http://source-a',
        }),
      } as unknown as DataIndexService;
      const sourceBDataIndex = {
        fetchWorkflowServiceUrls: jest.fn().mockResolvedValue({
          [definitionId]: 'http://source-b',
        }),
      } as unknown as DataIndexService;
      const registry = new DataIndexServiceRegistry([
        {
          id: 'source-a',
          name: 'Source A',
          url: 'http://data-index-a',
          dataIndexService: sourceADataIndex,
        },
        {
          id: 'source-b',
          name: 'Source B',
          url: 'http://data-index-b',
          dataIndexService: sourceBDataIndex,
        },
      ]);
      const sourceAwareWorkflowCache = {
        workflowReferences: [
          { sourceId: 'source-a', definitionId, isAvailable: true },
          { sourceId: 'source-b', definitionId, isAvailable: false },
        ],
        isAvailable: jest.fn(
          (_id, _handler, sourceId) => sourceId === 'source-a',
        ),
      } as unknown as WorkflowCacheService;
      const sourceAwareSonataFlowService = {
        ...sonataFlowServiceMock,
        fetchWorkflowOverviews: jest.fn().mockResolvedValue([
          { ...createWorkflowOverviewMock(1), sourceId: 'source-a' },
          { ...createWorkflowOverviewMock(1), sourceId: 'source-b' },
        ]),
        pingWorkflowService: jest.fn().mockResolvedValue(availabilityResponse),
      } as unknown as SonataFlowService;
      const sourceAwareOrchestratorService = new OrchestratorService(
        sourceAwareSonataFlowService,
        sourceADataIndex,
        sourceAwareWorkflowCache,
        undefined,
        registry,
      );

      const result =
        await sourceAwareOrchestratorService.fetchWorkflowOverviews({});

      expect(sourceADataIndex.fetchWorkflowServiceUrls).toHaveBeenCalledTimes(
        1,
      );
      expect(sourceBDataIndex.fetchWorkflowServiceUrls).toHaveBeenCalledTimes(
        1,
      );
      expect(
        sourceAwareSonataFlowService.fetchWorkflowOverviews,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          workflowReferences: [
            { sourceId: 'source-a', definitionId, isAvailable: true },
            { sourceId: 'source-b', definitionId, isAvailable: false },
          ],
        }),
      );
      expect(sourceAwareWorkflowCache.isAvailable).toHaveBeenCalledWith(
        definitionId,
        'skip',
        'source-a',
      );
      expect(sourceAwareWorkflowCache.isAvailable).toHaveBeenCalledWith(
        definitionId,
        'skip',
        'source-b',
      );
      expect(result?.map(overview => overview.isAvailable)).toEqual([
        true,
        false,
      ]);
      expect(
        sourceAwareSonataFlowService.pingWorkflowService,
      ).toHaveBeenCalledWith({
        definitionId,
        serviceUrl: 'http://source-b',
      });
    });
  });

  describe('fetchWorkflowInfo', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('should execute the operation', async () => {
      dataIndexServiceMock.fetchWorkflowInfo = jest
        .fn()
        .mockResolvedValue(workflowInfo);

      const result = await orchestratorService.fetchWorkflowInfo({
        definitionId,
      });

      expect(result).toBeDefined();
    });
  });

  describe('fetchWorkflowSource', () => {
    const workflowSource = 'workflow source';
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('should execute the operation', async () => {
      dataIndexServiceMock.fetchWorkflowSource = jest
        .fn()
        .mockResolvedValue(workflowSource);

      const result = await orchestratorService.fetchWorkflowSource({
        definitionId,
      });

      expect(result).toBeDefined();
    });

    it('fetches workflow source from the requested Data Index', async () => {
      const sourceADataIndex = {
        fetchWorkflowSource: jest.fn(),
      } as unknown as DataIndexService;
      const sourceBDataIndex = {
        fetchWorkflowSource: jest.fn().mockResolvedValue('source-b workflow'),
      } as unknown as DataIndexService;
      const registry = new DataIndexServiceRegistry([
        {
          id: 'source-a',
          name: 'Source A',
          url: 'http://data-index-a',
          dataIndexService: sourceADataIndex,
        },
        {
          id: 'source-b',
          name: 'Source B',
          url: 'http://data-index-b',
          dataIndexService: sourceBDataIndex,
        },
      ]);
      const service = new OrchestratorService(
        sonataFlowServiceMock,
        sourceADataIndex,
        workflowCacheServiceMock,
        undefined,
        registry,
      );

      await expect(
        service.fetchWorkflowSource({ definitionId, sourceId: 'source-b' }),
      ).resolves.toBe('source-b workflow');
      expect(sourceADataIndex.fetchWorkflowSource).not.toHaveBeenCalled();
      expect(sourceBDataIndex.fetchWorkflowSource).toHaveBeenCalledWith(
        definitionId,
      );
    });
  });

  describe('fetchInstanceVariables', () => {
    const variables: object = { foo: 'bar' };

    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('should execute the operation', async () => {
      dataIndexServiceMock.fetchDefinitionIdByInstanceId = jest
        .fn()
        .mockResolvedValue(definitionId);
      dataIndexServiceMock.fetchInstanceVariables = jest
        .fn()
        .mockResolvedValue(variables);

      const result = await orchestratorService.fetchInstanceVariables({
        instanceId,
      });

      expect(result).toBeDefined();
    });
  });

  describe('fetchInstance', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('should execute the operation', async () => {
      dataIndexServiceMock.fetchInstance = jest
        .fn()
        .mockResolvedValue(instance);

      const result = await orchestratorService.fetchInstance({
        instanceId,
      });

      expect(result).toBeDefined();
    });

    it('fetches duplicate instance IDs from the requested Data Index source', async () => {
      const sourceADataIndex = {
        fetchInstance: jest.fn().mockResolvedValue({
          ...instance,
          processId: 'source-a-workflow',
        }),
      } as unknown as DataIndexService;
      const sourceBDataIndex = {
        fetchInstance: jest.fn().mockResolvedValue({
          ...instance,
          processId: 'source-b-workflow',
        }),
      } as unknown as DataIndexService;
      const registry = new DataIndexServiceRegistry([
        {
          id: 'source-a',
          name: 'Source A',
          url: 'http://data-index-a',
          dataIndexService: sourceADataIndex,
        },
        {
          id: 'source-b',
          name: 'Source B',
          url: 'http://data-index-b',
          oslVersion: 'v2',
          dataIndexService: sourceBDataIndex,
        },
      ]);
      const service = new OrchestratorService(
        sonataFlowServiceMock,
        sourceADataIndex,
        workflowCacheServiceMock,
        undefined,
        registry,
      );

      const result = await service.fetchInstance({
        instanceId,
        sourceId: 'source-b',
      });

      expect(sourceADataIndex.fetchInstance).not.toHaveBeenCalled();
      expect(sourceBDataIndex.fetchInstance).toHaveBeenCalledWith(instanceId);
      expect(result).toMatchObject({
        processId: 'source-b-workflow',
        sourceId: 'source-b',
        sourceName: 'Source B',
        oslVersion: 'v2',
      });
    });

    it('uses the primary Data Index when sourceId is omitted', async () => {
      const sourceADataIndex = {
        fetchInstance: jest.fn().mockResolvedValue(instance),
      } as unknown as DataIndexService;
      const sourceBDataIndex = {
        fetchInstance: jest.fn(),
      } as unknown as DataIndexService;
      const registry = new DataIndexServiceRegistry([
        {
          id: 'source-a',
          name: 'Source A',
          url: 'http://data-index-a',
          dataIndexService: sourceADataIndex,
        },
        {
          id: 'source-b',
          name: 'Source B',
          url: 'http://data-index-b',
          dataIndexService: sourceBDataIndex,
        },
      ]);
      const service = new OrchestratorService(
        sonataFlowServiceMock,
        sourceADataIndex,
        workflowCacheServiceMock,
        undefined,
        registry,
      );

      await service.fetchInstance({ instanceId });

      expect(sourceADataIndex.fetchInstance).toHaveBeenCalledWith(instanceId);
      expect(sourceBDataIndex.fetchInstance).not.toHaveBeenCalled();
    });

    it('rejects an unknown Data Index source ID', async () => {
      await expect(
        orchestratorService.fetchInstance({
          instanceId,
          sourceId: 'missing-source',
        }),
      ).rejects.toThrow('Data Index source "missing-source" not found.');
    });
  });

  describe('fetchWorkflowInfoOnService', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('should execute the operation', async () => {
      sonataFlowServiceMock.fetchWorkflowInfoOnService = jest
        .fn()
        .mockResolvedValue(workflowInfo);

      const result = await orchestratorService.fetchWorkflowInfoOnService({
        definitionId,
        serviceUrl,
      });

      expect(result).toBeDefined();
    });
  });

  describe('fetchWorkflowDefinition', () => {
    const definition: WorkflowDefinition = {
      id: 'test_workflowId',
      specVersion: '0.8',
      states: [{}],
    };

    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('should execute the operation', async () => {
      sonataFlowServiceMock.fetchWorkflowDefinition = jest
        .fn()
        .mockResolvedValue(definition);

      const result = await orchestratorService.fetchWorkflowDefinition({
        definitionId,
      });

      expect(result).toBeDefined();
    });

    it('parses the workflow definition from the requested Data Index', async () => {
      const sourceADataIndex = {
        fetchWorkflowSource: jest.fn(),
      } as unknown as DataIndexService;
      const sourceBDataIndex = {
        fetchWorkflowSource: jest
          .fn()
          .mockResolvedValue(
            'id: source-b-workflow\nspecVersion: "0.8"\nstart: start\nstates:\n  - name: start\n    type: inject\n    data: {}\n    end: true\n',
          ),
      } as unknown as DataIndexService;
      const registry = new DataIndexServiceRegistry([
        {
          id: 'source-a',
          name: 'Source A',
          url: 'http://data-index-a',
          dataIndexService: sourceADataIndex,
        },
        {
          id: 'source-b',
          name: 'Source B',
          url: 'http://data-index-b',
          dataIndexService: sourceBDataIndex,
        },
      ]);
      const service = new OrchestratorService(
        sonataFlowServiceMock,
        sourceADataIndex,
        workflowCacheServiceMock,
        undefined,
        registry,
      );

      const result = await service.fetchWorkflowDefinition({
        definitionId,
        sourceId: 'source-b',
      });

      expect(result?.id).toBe('source-b-workflow');
      expect(sourceADataIndex.fetchWorkflowSource).not.toHaveBeenCalled();
      expect(sourceBDataIndex.fetchWorkflowSource).toHaveBeenCalledWith(
        definitionId,
      );
    });
  });

  describe('fetchWorkflowOverview', () => {
    const availabilityResponse = {
      isAvailable: false,
      statusCode: 503,
      urlToFetch: `${serviceUrl}/management/processes/${definitionId}`,
      reason: 'Service Unavailable',
    };

    beforeEach(() => {
      jest.clearAllMocks();
      sonataFlowServiceMock.fetchWorkflowOverview = jest
        .fn()
        .mockResolvedValue(createWorkflowOverviewMock(1));
      sonataFlowServiceMock.pingWorkflowService = jest
        .fn()
        .mockResolvedValue(availabilityResponse);
      dataIndexServiceMock.fetchWorkflowServiceUrls = jest
        .fn()
        .mockResolvedValue({ [definitionId]: serviceUrl });
    });

    it('sets isAvailable from cache when workflow is available', async () => {
      workflowCacheServiceMock.isAvailable = jest.fn().mockReturnValue(true);

      const result = await orchestratorService.fetchWorkflowOverview({
        definitionId,
      });

      expect(workflowCacheServiceMock.isAvailable).toHaveBeenCalledWith(
        definitionId,
      );
      expect(result?.isAvailable).toBe(true);
      expect(result?.availability).toBeUndefined();
      expect(sonataFlowServiceMock.pingWorkflowService).not.toHaveBeenCalled();
    });

    it('pings workflow service and sets availability when workflow is unavailable', async () => {
      workflowCacheServiceMock.isAvailable = jest.fn().mockReturnValue(false);

      const result = await orchestratorService.fetchWorkflowOverview({
        definitionId,
      });

      expect(result?.isAvailable).toBe(false);
      expect(result?.availability).toEqual(availabilityResponse);
      expect(dataIndexServiceMock.fetchWorkflowServiceUrls).toHaveBeenCalled();
      expect(sonataFlowServiceMock.pingWorkflowService).toHaveBeenCalledWith({
        definitionId,
        serviceUrl,
      });
    });

    it('returns undefined without setting availability when overview is not found', async () => {
      workflowCacheServiceMock.isAvailable = jest.fn().mockReturnValue(false);
      sonataFlowServiceMock.fetchWorkflowOverview = jest
        .fn()
        .mockResolvedValue(undefined);

      const result = await orchestratorService.fetchWorkflowOverview({
        definitionId,
      });

      expect(result).toBeUndefined();
      expect(sonataFlowServiceMock.pingWorkflowService).not.toHaveBeenCalled();
    });
  });

  describe('pingWorkflowService', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('returns true when the workflow service is available', async () => {
      sonataFlowServiceMock.pingWorkflowService = jest.fn().mockResolvedValue({
        isAvailable: true,
        statusCode: 200,
        urlToFetch: `${serviceUrl}/management/processes/${definitionId}`,
        reason: 'OK',
      });

      const result = await orchestratorService.pingWorkflowService({
        definitionId,
        serviceUrl,
      });

      expect(result).toBe(true);
      expect(sonataFlowServiceMock.pingWorkflowService).toHaveBeenCalledWith({
        definitionId,
        serviceUrl,
      });
    });

    it('returns false when the workflow service is unavailable', async () => {
      sonataFlowServiceMock.pingWorkflowService = jest.fn().mockResolvedValue({
        isAvailable: false,
        statusCode: 503,
        urlToFetch: `${serviceUrl}/management/processes/${definitionId}`,
        reason: 'Service Unavailable',
      });

      const result = await orchestratorService.pingWorkflowService({
        definitionId,
        serviceUrl,
      });

      expect(result).toBe(false);
    });
  });

  describe('executeWorkflow', () => {
    const executeResponse: WorkflowExecutionResponse = {
      id: createInstanceIdMock(1),
    };

    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('should execute the operation', async () => {
      sonataFlowServiceMock.executeWorkflow = jest
        .fn()
        .mockResolvedValue(executeResponse);

      const result = await orchestratorService.executeWorkflow({
        definitionId,
        serviceUrl,
        inputData,
      });

      expect(result).toEqual(executeResponse);
      expect(sonataFlowServiceMock.executeWorkflow).toHaveBeenCalledWith({
        definitionId,
        serviceUrl,
        inputData,
      });
    });
  });

  describe('executeWorkflowAsCloudEvent', () => {
    const executeResponse: WorkflowExecutionResponse = {
      id: createInstanceIdMock(1),
    };

    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('should execute the operation', async () => {
      sonataFlowServiceMock.executeWorkflowAsCloudEvent = jest
        .fn()
        .mockResolvedValue(executeResponse);

      const result = await orchestratorService.executeWorkflowAsCloudEvent({
        definitionId,
        workflowSource: 'local',
        workflowEventType: 'lock-event',
        contextAttribute: 'lockId',
        inputData,
      });

      expect(result).toBeDefined();
    });
  });
});
