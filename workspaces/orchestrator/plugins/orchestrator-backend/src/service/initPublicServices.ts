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
import { DataIndexServiceRegistry } from './DataIndexServiceRegistry';
import type { DataIndexSourceConfig } from './DataIndexServiceRegistry';
import { DataInputSchemaService } from './DataInputSchemaService';
import { OrchestratorService } from './OrchestratorService';
import { SonataFlowService } from './SonataFlowService';
import { WorkflowCacheService } from './WorkflowCacheService';
import { WorkflowGatewayService } from './WorkflowGatewayService';
import { WorkflowGatewayServiceRegistry } from './WorkflowGatewayServiceRegistry';
import type { WorkflowGatewaySourceConfig } from './WorkflowGatewayServiceRegistry';

const MAX_DATA_INDEX_DESCRIPTION_LENGTH = 500;

export function readDataIndexServiceConfigs(
  config: Config,
  logger: LoggerService,
): DataIndexSourceConfig[] {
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

export function readWorkflowGatewayServiceConfigs(
  config: Config,
): WorkflowGatewaySourceConfig[] {
  if (!config.has('orchestrator.workflowGatewayServices')) {
    return [];
  }

  const services = config
    .getConfigArray('orchestrator.workflowGatewayServices')
    .map(serviceConfig => ({
      id: serviceConfig.getString('id'),
      name: serviceConfig.getString('name'),
      url: serviceConfig.getString('url'),
      description: serviceConfig.getOptionalString('description'),
    }));

  if (services.length === 0) {
    throw new Error(
      'orchestrator.workflowGatewayServices must contain at least one service.',
    );
  }

  const serviceIds = new Set<string>();
  for (const service of services) {
    if (serviceIds.has(service.id)) {
      throw new Error(`Duplicate Workflow Gateway source id: ${service.id}`);
    }
    serviceIds.add(service.id);
  }

  return services;
}

export interface PublicServices {
  dataInputSchemaService: DataInputSchemaService;
  orchestratorService: OrchestratorService;
  workflowGatewayServiceRegistry: WorkflowGatewayServiceRegistry;
}

export function initPublicServices(
  logger: LoggerService,
  config: Config,
  scheduler: SchedulerService,
  workflowLogsProvidersRegistry: WorkflowLogsProvidersRegistry,
): PublicServices {
  const dataIndexServiceConfigs = readDataIndexServiceConfigs(config, logger);
  const dataIndexServiceRegistry = new DataIndexServiceRegistry(
    dataIndexServiceConfigs.map(source => ({
      ...source,
      dataIndexService: new DataIndexService(source.url, logger),
    })),
  );
  const workflowGatewayServiceRegistry = new WorkflowGatewayServiceRegistry(
    readWorkflowGatewayServiceConfigs(config).map(source => ({
      ...source,
      workflowGatewayService: new WorkflowGatewayService(source.url),
    })),
  );
  const dataIndexService =
    dataIndexServiceRegistry.primarySource.dataIndexService;
  const orchestratorKafka: OrchestratorKafkaServiceOptions | undefined =
    config.getOptional('orchestrator.kafka');
  const sonataFlowService = new SonataFlowService(
    dataIndexService,
    logger,
    orchestratorKafka,
    dataIndexServiceRegistry,
  );

  const workflowCacheService = new WorkflowCacheService(
    logger,
    dataIndexService,
    sonataFlowService,
    dataIndexServiceRegistry,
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
    dataIndexServiceRegistry,
    logger,
  );

  const dataInputSchemaService = new DataInputSchemaService();

  return {
    orchestratorService,
    dataInputSchemaService,
    workflowGatewayServiceRegistry,
  };
}
