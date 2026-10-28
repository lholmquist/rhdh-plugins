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

import { LoggerService, SchedulerService } from '@backstage/backend-plugin-api';

import { WorkflowAvailabilityResponse } from '@red-hat-developer-hub/backstage-plugin-orchestrator-common';

import { DataIndexService } from './DataIndexService';
import { DataIndexServiceRegistry } from './DataIndexServiceRegistry';
import type { DataIndexServiceSource } from './DataIndexServiceRegistry';
import { SonataFlowService } from './SonataFlowService';

export type CacheHandler = 'skip' | 'throw';
export type DataIndexAvailabilityStatus =
  'unknown' | 'available' | 'unavailable';

export interface CachedWorkflowReference {
  sourceId: string;
  definitionId: string;
  isAvailable: boolean;
}

interface SourceWorkflowCache {
  dataIndexStatus: DataIndexAvailabilityStatus;
  definitionIds: Set<string>;
  unavailableDefinitionIds: Set<string>;
}

export class WorkflowCacheService {
  private readonly TASK_ID = 'task__Orchestrator__WorkflowCacheService';
  private readonly DEFAULT_FREQUENCY_IN_SECONDS = 5;
  private readonly DEFAULT_TIMEOUT_IN_MINUTES = 10;
  private readonly dataIndexSources: readonly DataIndexServiceSource[];
  private readonly primarySourceId: string;
  private readonly sourceCaches = new Map<string, SourceWorkflowCache>();

  constructor(
    private readonly logger: LoggerService,
    dataIndexService: DataIndexService,
    private readonly sonataFlowService: SonataFlowService,
    registry?: DataIndexServiceRegistry,
  ) {
    this.dataIndexSources = registry?.sources ?? [
      {
        id: 'default',
        name: 'Data Index',
        url: '',
        dataIndexService,
      },
    ];
    this.primarySourceId = registry?.primarySource.id ?? 'default';

    for (const source of this.dataIndexSources) {
      this.sourceCaches.set(source.id, this.createSourceCache());
    }
  }

  private createSourceCache(): SourceWorkflowCache {
    return {
      dataIndexStatus: 'unknown',
      definitionIds: new Set<string>(),
      unavailableDefinitionIds: new Set<string>(),
    };
  }

  private getSourceCache(sourceId: string): SourceWorkflowCache | undefined {
    return this.sourceCaches.get(sourceId);
  }

  /**
   * Compatibility view for callers that still operate on one Data Index.
   * Multi-source aggregation will use workflowReferences and source-specific
   * getters.
   */
  public get definitionIds(): string[] {
    return this.getDefinitionIds(this.primarySourceId);
  }

  public get unavailableDefinitionIds(): string[] {
    return this.getUnavailableDefinitionIds(this.primarySourceId);
  }

  public get workflowReferences(): CachedWorkflowReference[] {
    return this.dataIndexSources.flatMap(source => {
      const sourceCache = this.getSourceCache(source.id);
      if (!sourceCache) {
        return [];
      }

      return [
        ...Array.from(sourceCache.definitionIds, definitionId => ({
          sourceId: source.id,
          definitionId,
          isAvailable: true,
        })),
        ...Array.from(sourceCache.unavailableDefinitionIds, definitionId => ({
          sourceId: source.id,
          definitionId,
          isAvailable: false,
        })),
      ];
    });
  }

  public get dataIndexStatuses(): Array<{
    sourceId: string;
    status: DataIndexAvailabilityStatus;
  }> {
    return this.dataIndexSources.map(source => ({
      sourceId: source.id,
      status: this.getSourceCache(source.id)?.dataIndexStatus ?? 'unknown',
    }));
  }

  public getDefinitionIds(sourceId: string): string[] {
    return Array.from(this.getSourceCache(sourceId)?.definitionIds ?? []);
  }

  public getUnavailableDefinitionIds(sourceId: string): string[] {
    return Array.from(
      this.getSourceCache(sourceId)?.unavailableDefinitionIds ?? [],
    );
  }

  public getDataIndexStatus(
    sourceId: string,
  ): DataIndexAvailabilityStatus | undefined {
    return this.getSourceCache(sourceId)?.dataIndexStatus;
  }

  public isAvailable(
    definitionId?: string,
    cacheHandler: CacheHandler = 'skip',
    sourceId: string = this.primarySourceId,
  ): boolean {
    if (!definitionId) {
      return false;
    }

    const isAvailable =
      this.getSourceCache(sourceId)?.definitionIds.has(definitionId) ?? false;
    if (!isAvailable && cacheHandler === 'throw') {
      throw new Error(
        `Workflow service "${definitionId}" not available at the moment`,
      );
    }
    return isAvailable;
  }

  public schedule(args: {
    scheduler: SchedulerService;
    frequencyInSeconds?: number;
    timeoutInMinutes?: number;
  }): void {
    const {
      scheduler,
      frequencyInSeconds = this.DEFAULT_FREQUENCY_IN_SECONDS,
      timeoutInMinutes = this.DEFAULT_TIMEOUT_IN_MINUTES,
    } = args;

    scheduler.scheduleTask({
      id: this.TASK_ID,
      frequency: { seconds: frequencyInSeconds },
      timeout: { minutes: timeoutInMinutes },
      fn: async () => {
        await this.runTask();
      },
    });
  }

  private async runTask(): Promise<void> {
    try {
      await Promise.all(
        this.dataIndexSources.map(source => this.updateSource(source)),
      );

      const workflowReferences = this.workflowReferences;
      const cacheSummary = workflowReferences.length
        ? workflowReferences
            .map(
              workflow =>
                `${workflow.sourceId}/${
                  workflow.definitionId
                }${workflow.isAvailable ? ' (available)' : ' (unavailable)'}`,
            )
            .join(', ')
        : 'empty cache';

      this.logger.debug(
        `${this.TASK_ID} updated the workflow cache to: ${cacheSummary}`,
      );
    } catch (error) {
      this.logger.error(`Error running ${this.TASK_ID}: ${error}`);
    }
  }

  private async updateSource(source: DataIndexServiceSource): Promise<void> {
    const sourceCache = this.getSourceCache(source.id);
    if (!sourceCache) {
      return;
    }

    try {
      const idUrlMap = await source.dataIndexService.fetchWorkflowServiceUrls();
      sourceCache.dataIndexStatus = 'available';

      for (const definitionId of sourceCache.definitionIds) {
        if (idUrlMap[definitionId] === undefined) {
          sourceCache.definitionIds.delete(definitionId);
        }
      }
      for (const definitionId of sourceCache.unavailableDefinitionIds) {
        if (idUrlMap[definitionId] === undefined) {
          sourceCache.unavailableDefinitionIds.delete(definitionId);
        }
      }

      await Promise.all(
        Object.entries(idUrlMap).map(async ([definitionId, serviceUrl]) => {
          let isServiceUp: WorkflowAvailabilityResponse | undefined;
          try {
            isServiceUp = await this.sonataFlowService.pingWorkflowService({
              definitionId,
              serviceUrl,
            });
          } catch (error) {
            this.logger.error(
              `Ping workflow ${definitionId} from Data Index source ${
                source.id
              } threw error: ${error}`,
            );
          }

          if (isServiceUp?.isAvailable) {
            sourceCache.definitionIds.add(definitionId);
            sourceCache.unavailableDefinitionIds.delete(definitionId);
          } else {
            this.logger.error(
              `Failed to ping service for workflow ${
                definitionId
              } from Data Index source ${source.id} at ${serviceUrl}`,
            );
            sourceCache.definitionIds.delete(definitionId);
            sourceCache.unavailableDefinitionIds.add(definitionId);
          }
        }),
      );
    } catch (error) {
      // Keep this source's last known workflow cache so a temporary Data Index
      // outage does not erase workflows. Other sources refresh independently.
      sourceCache.dataIndexStatus = 'unavailable';
      this.logger.error(
        `Error refreshing Data Index source ${source.id}: ${error}`,
      );
    }
  }
}
