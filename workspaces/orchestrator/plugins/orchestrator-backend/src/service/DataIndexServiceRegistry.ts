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

import { DataIndexService } from './DataIndexService';

export interface DataIndexSourceConfig {
  id: string;
  name: string;
  url: string;
  description?: string;
  oslVersion?: string;
}

export interface DataIndexServiceSource extends DataIndexSourceConfig {
  dataIndexService: DataIndexService;
}

/**
 * Holds the configured Data Index sources and the client created for each one.
 */
export class DataIndexServiceRegistry {
  constructor(
    private readonly registeredSources: readonly DataIndexServiceSource[],
  ) {
    if (registeredSources.length === 0) {
      throw new Error('At least one Data Index service must be configured.');
    }

    const sourceIds = new Set<string>();
    for (const source of registeredSources) {
      if (sourceIds.has(source.id)) {
        throw new Error(`Duplicate Data Index service id: ${source.id}`);
      }
      sourceIds.add(source.id);
    }
  }

  public get sources(): readonly DataIndexServiceSource[] {
    return this.registeredSources;
  }

  public get primarySource(): DataIndexServiceSource {
    const source = this.registeredSources[0];
    if (!source) {
      throw new Error('At least one Data Index service must be configured.');
    }
    return source;
  }

  public getSource(sourceId: string): DataIndexServiceSource | undefined {
    return this.registeredSources.find(source => source.id === sourceId);
  }
}
