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

import type {
  LoggerService,
  SchedulerService,
} from '@backstage/backend-plugin-api';
import { ConfigReader } from '@backstage/config';

import type { WorkflowLogsProvidersRegistry } from '../providers/WorkflowLogsProvidersRegistry';
import { DataIndexService } from './DataIndexService';
import {
  initPublicServices,
  readDataIndexServiceConfigs,
} from './initPublicServices';

const createLogger = (): jest.Mocked<LoggerService> =>
  ({
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
    child: jest.fn(),
  }) as unknown as jest.Mocked<LoggerService>;

const createWorkflowLogsProvidersRegistry = (): WorkflowLogsProvidersRegistry =>
  ({
    getProvider: jest.fn(),
  }) as unknown as WorkflowLogsProvidersRegistry;

describe('readDataIndexServiceConfigs', () => {
  it('normalizes the legacy URL to the default source', () => {
    const config = new ConfigReader({
      orchestrator: {
        dataIndexService: { url: 'http://localhost:8080' },
      },
    });

    expect(readDataIndexServiceConfigs(config, createLogger())).toEqual([
      {
        id: 'default',
        name: 'Data Index',
        url: 'http://localhost:8080',
      },
    ]);
  });

  it('reads plural source metadata and truncates long descriptions with a warning', () => {
    const description = 'd'.repeat(501);
    const logger = createLogger();
    const config = new ConfigReader({
      orchestrator: {
        dataIndexServices: [
          {
            id: 'source-a',
            name: 'Source A',
            url: 'http://localhost:8080',
            description,
            oslVersion: 'v1',
          },
        ],
      },
    });

    expect(readDataIndexServiceConfigs(config, logger)).toEqual([
      {
        id: 'source-a',
        name: 'Source A',
        url: 'http://localhost:8080',
        description: description.slice(0, 500),
        oslVersion: 'v1',
      },
    ]);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('Description for Data Index service source-a'),
    );
  });

  it('rejects simultaneous legacy and plural config shapes', () => {
    const config = new ConfigReader({
      orchestrator: {
        dataIndexService: { url: 'http://localhost:8080' },
        dataIndexServices: [
          {
            id: 'source-a',
            name: 'Source A',
            url: 'http://localhost:8081',
          },
        ],
      },
    });

    expect(() => readDataIndexServiceConfigs(config, createLogger())).toThrow(
      'Configure either orchestrator.dataIndexService or orchestrator.dataIndexServices, not both.',
    );
  });

  it('rejects an empty plural source list', () => {
    const config = new ConfigReader({
      orchestrator: {
        dataIndexServices: [],
      },
    });

    expect(() => readDataIndexServiceConfigs(config, createLogger())).toThrow(
      'orchestrator.dataIndexServices must contain at least one service.',
    );
  });

  it('rejects duplicate source IDs', () => {
    const config = new ConfigReader({
      orchestrator: {
        dataIndexServices: [
          {
            id: 'duplicate',
            name: 'First',
            url: 'http://localhost:8080',
          },
          {
            id: 'duplicate',
            name: 'Second',
            url: 'http://localhost:8081',
          },
        ],
      },
    });

    expect(() => readDataIndexServiceConfigs(config, createLogger())).toThrow(
      'Duplicate Data Index service id: duplicate',
    );
  });
});

describe('initPublicServices', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('creates and refreshes a separate Data Index client for each source', async () => {
    const logger = createLogger();
    const fetchWorkflowServiceUrls = jest
      .spyOn(DataIndexService.prototype, 'fetchWorkflowServiceUrls')
      .mockResolvedValue({});
    const config = new ConfigReader({
      orchestrator: {
        dataIndexServices: [
          {
            id: 'source-a',
            name: 'Source A',
            url: 'http://localhost:8080',
          },
          {
            id: 'source-b',
            name: 'Source B',
            url: 'http://localhost:8081',
          },
        ],
      },
    });

    let scheduledTask: (() => Promise<void>) | undefined;
    const scheduler = {
      scheduleTask: jest.fn(({ fn }) => {
        scheduledTask = fn;
      }),
    } as unknown as SchedulerService;

    initPublicServices(
      logger,
      config,
      scheduler,
      createWorkflowLogsProvidersRegistry(),
    );

    expect(scheduler.scheduleTask).toHaveBeenCalledTimes(1);
    await scheduledTask!();

    expect(fetchWorkflowServiceUrls).toHaveBeenCalledTimes(2);
    expect(new Set(fetchWorkflowServiceUrls.mock.contexts).size).toBe(2);
  });
});
