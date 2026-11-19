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

import { WorkflowGatewayService } from './WorkflowGatewayService';

describe('WorkflowGatewayService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('uses the OSL v2 definitions API and preserves the native response', async () => {
    const responseBody = [
      { namespace: 'default', name: 'yamlgreet', version: '1.0.0' },
    ];
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => responseBody,
    } as Response);
    const service = new WorkflowGatewayService('http://localhost/');

    await expect(service.listDefinitions()).resolves.toEqual(responseBody);
    expect(fetchMock).toHaveBeenCalledWith('http://localhost/v1/definitions/');
  });

  it('fetches a full definition including its inline input schema', async () => {
    const definition = {
      document: { namespace: 'default', name: 'yamlgreet', version: '1.0.0' },
      input: { schema: { document: { type: 'object' } } },
    };
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => definition,
    } as Response);
    const service = new WorkflowGatewayService('http://localhost');

    await expect(
      service.getDefinition({
        namespace: 'default',
        name: 'yamlgreet',
        version: '1.0.0',
      }),
    ).resolves.toEqual(definition);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost/v1/definitions/default/yamlgreet/1.0.0',
    );
  });

  it('posts workflow input to the Gateway runtime and returns its instance ID', async () => {
    const execution = {
      instanceId: 'instance-1',
      status: 'RUNNING',
      startedAt: '2026-11-18T12:00:00Z',
      completedAt: null,
      workflowApplicationId: 'quarkus-flow-runner',
    };
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => execution,
    } as Response);
    const service = new WorkflowGatewayService('http://localhost/');

    await expect(
      service.executeWorkflow({
        namespace: 'default',
        name: 'yamlgreet',
        version: '1.0.0',
        inputData: { name: 'Codex' },
      }),
    ).resolves.toEqual(execution);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost/v1/runtime/default/yamlgreet/1.0.0',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"name":"Codex"}',
      },
    );
  });

  it('lists and fetches Gateway instance metadata', async () => {
    const instances = [
      {
        id: 'instance-1',
        namespace: 'default',
        name: 'yamlgreet',
        version: '1.0.0',
        status: 'COMPLETED',
      },
    ];
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({
        ok: true,
        json: async () => instances,
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => instances[0],
      } as Response);
    const service = new WorkflowGatewayService('http://localhost');

    await expect(service.listInstances()).resolves.toEqual(instances);
    await expect(service.getInstance('instance-1')).resolves.toEqual(
      instances[0],
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'http://localhost/v1/instances',
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'http://localhost/v1/instances/instance-1',
    );
  });

  it('surfaces Gateway error responses', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: false,
      status: 503,
      text: async () => 'Data Index unavailable',
    } as Response);
    const service = new WorkflowGatewayService('http://localhost');

    await expect(service.listInstances()).rejects.toThrow(
      'OSL v2 Workflow Gateway returned HTTP 503 for /instances: Data Index unavailable',
    );
  });
});
