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

export interface WorkflowGatewayDefinitionReference {
  namespace: string;
  name: string;
  version: string;
}

export interface WorkflowGatewayExecutionResponse {
  instanceId: string;
  status: string;
  startedAt?: string;
  completedAt?: string | null;
  workflowApplicationId?: string;
}

export interface WorkflowGatewayInstance {
  id: string;
  namespace: string;
  name: string;
  version: string;
  status: string;
  startedAt?: string;
  endedAt?: string;
}

/**
 * Small OSL v2 Gateway client used by the local integration prototype.
 * It deliberately keeps the Gateway's native response shape so we can compare
 * that contract with the existing Orchestrator API before adding mappings.
 */
export class WorkflowGatewayService {
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  private async getJson<T>(path: string): Promise<T> {
    const response = await fetch(`${this.baseUrl}/v1${path}`);
    if (!response.ok) {
      const details = await response.text();
      throw new Error(
        `OSL v2 Workflow Gateway returned HTTP ${response.status} for ${path}${details ? `: ${details}` : ''}`,
      );
    }
    return (await response.json()) as T;
  }

  public async listDefinitions(): Promise<
    WorkflowGatewayDefinitionReference[]
  > {
    return await this.getJson('/definitions/');
  }

  public async getDefinition(args: {
    namespace: string;
    name: string;
    version: string;
  }): Promise<Record<string, unknown>> {
    const namespace = encodeURIComponent(args.namespace);
    const name = encodeURIComponent(args.name);
    const version = encodeURIComponent(args.version);
    return await this.getJson(`/definitions/${namespace}/${name}/${version}`);
  }

  public async executeWorkflow(args: {
    namespace: string;
    name: string;
    version: string;
    inputData: Record<string, unknown>;
  }): Promise<WorkflowGatewayExecutionResponse> {
    const namespace = encodeURIComponent(args.namespace);
    const name = encodeURIComponent(args.name);
    const version = encodeURIComponent(args.version);
    const path = `/runtime/${namespace}/${name}/${version}`;
    const response = await fetch(`${this.baseUrl}/v1${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(args.inputData),
    });
    if (!response.ok) {
      const details = await response.text();
      throw new Error(
        `OSL v2 Workflow Gateway returned HTTP ${response.status} for ${path}${details ? `: ${details}` : ''}`,
      );
    }
    return (await response.json()) as WorkflowGatewayExecutionResponse;
  }

  public async listInstances(): Promise<WorkflowGatewayInstance[]> {
    return await this.getJson('/instances');
  }

  public async getInstance(
    instanceId: string,
  ): Promise<WorkflowGatewayInstance> {
    return await this.getJson(`/instances/${encodeURIComponent(instanceId)}`);
  }
}
