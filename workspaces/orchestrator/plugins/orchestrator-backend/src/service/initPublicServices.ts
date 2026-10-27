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
import type { Config } from '@backstage/config';

import { WorkflowLogsProvidersRegistry } from '../providers/WorkflowLogsProvidersRegistry';
import { OrchestratorKafkaServiceOptions } from '../types/kafka';
import { DataIndexService } from './DataIndexService';
import { DataInputSchemaService } from './DataInputSchemaService';
import { OrchestratorService } from './OrchestratorService';
import { SonataFlowService } from './SonataFlowService';
import { WorkflowCacheService } from './WorkflowCacheService';

interface DataIndexServiceConfig {
  id: string;
  name: string;
  url: string;
  description?: string;
  oslVersion?: string;
}

const MAX_DATA_INDEX_DESCRIPTION_LENGTH = 500;

function readDataIndexServiceConfigs(
  config: Config,
  logger: LoggerService,
): DataIndexServiceConfig[] {
  const hasLegacyConfig = config.has('orchestrator.dataIndexService');
  const hasMultipleConfig = config.has('orchestrator.dataIndexServices');

  if (hasLegacyConfig && hasMultipleConfig) {
    throw new Error(
      'Configure either orchestrator.dataIndexService or orchestrator.dataIndexServices, not both.',
    );
  }

  if (hasMultipleConfig) {
    const services = config
      .getConfigArray('orchestrator.dataIndexServices')
      .map(serviceConfig => {
        const description = serviceConfig.getOptionalString('description');
        const oslVersion = serviceConfig.getOptionalString('oslVersion');
        return {
          id: serviceConfig.getString('id'),
          name: serviceConfig.getString('name'),
          url: serviceConfig.getString('url'),
          ...(description === undefined ? {} : { description }),
          ...(oslVersion === undefined ? {} : { oslVersion }),
        };
      });

    if (services.length === 0) {
      throw new Error(
        'orchestrator.dataIndexServices must contain at least one service.',
      );
    }

    const serviceIds = new Set<string>();
    for (const service of services) {
      if (serviceIds.has(service.id)) {
        throw new Error(`Duplicate Data Index service id: ${service.id}`);
      }
      serviceIds.add(service.id);

      if (
        service.description &&
        service.description.length > MAX_DATA_INDEX_DESCRIPTION_LENGTH
      ) {
        logger.warn(
          `Description for Data Index service ${service.id} exceeds ${MAX_DATA_INDEX_DESCRIPTION_LENGTH} characters and will be truncated.`,
        );
        service.description = service.description.slice(
          0,
          MAX_DATA_INDEX_DESCRIPTION_LENGTH,
        );
      }
    }

    return services;
  }

  return [
    {
      id: 'default',
      name: 'Data Index',
      url: config.getString('orchestrator.dataIndexService.url'),
    },
  ];
}

export interface PublicServices {
  dataInputSchemaService: DataInputSchemaService;
  orchestratorService: OrchestratorService;
}

export function initPublicServices(
  logger: LoggerService,
  config: Config,
  scheduler: SchedulerService,
  workflowLogsProvidersRegistry: WorkflowLogsProvidersRegistry,
): PublicServices {
  const dataIndexServiceConfigs = readDataIndexServiceConfigs(config, logger);
  if (dataIndexServiceConfigs.length > 1) {
    throw new Error(
      'Multiple Data Index services are configured, but multi-service connections are not initialized yet.',
    );
  }
  const dataIndexServiceConfig = dataIndexServiceConfigs[0];
  if (!dataIndexServiceConfig) {
    throw new Error('At least one Data Index service must be configured.');
  }
  const dataIndexUrl = dataIndexServiceConfig.url;
  const orchestratorKafka: OrchestratorKafkaServiceOptions | undefined =
    config.getOptional('orchestrator.kafka');
  const dataIndexService = new DataIndexService(dataIndexUrl, logger);
  const sonataFlowService = new SonataFlowService(
    dataIndexService,
    logger,
    orchestratorKafka,
  );

  const workflowCacheService = new WorkflowCacheService(
    logger,
    dataIndexService,
    sonataFlowService,
  );
  workflowCacheService.schedule({ scheduler: scheduler });

  const isWorkflowLogProviderAdded = config.getOptional(
    'orchestrator.workflowLogProvider',
  );
  let workflowLogProvider;
  if (isWorkflowLogProviderAdded) {
    workflowLogProvider = workflowLogsProvidersRegistry.getProvider('loki');
  }

  const orchestratorService = new OrchestratorService(
    sonataFlowService,
    dataIndexService,
    workflowCacheService,
    workflowLogProvider,
  );

  const dataInputSchemaService = new DataInputSchemaService();

  return {
    orchestratorService,
    dataInputSchemaService,
  };
}
