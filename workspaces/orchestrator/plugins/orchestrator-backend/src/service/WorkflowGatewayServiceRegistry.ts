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

import { NotFoundError } from '@backstage/errors';

import { WorkflowGatewayService } from './WorkflowGatewayService';

export interface WorkflowGatewaySourceConfig {
  id: string;
  name: string;
  url: string;
  description?: string;
}

export interface WorkflowGatewaySource extends WorkflowGatewaySourceConfig {
  workflowGatewayService: WorkflowGatewayService;
}

export class WorkflowGatewayServiceRegistry {
  constructor(
    private readonly registeredSources: readonly WorkflowGatewaySource[],
  ) {
    const sourceIds = new Set<string>();
    for (const source of registeredSources) {
      if (sourceIds.has(source.id)) {
        throw new Error(`Duplicate Workflow Gateway source id: ${source.id}`);
      }
      sourceIds.add(source.id);
    }
  }

  public get sources(): readonly WorkflowGatewaySource[] {
    return this.registeredSources;
  }

  public getSource(sourceId: string): WorkflowGatewaySource {
    const source = this.registeredSources.find(item => item.id === sourceId);
    if (!source) {
      throw new NotFoundError(
        `Workflow Gateway source "${sourceId}" not found.`,
      );
    }
    return source;
  }
}
