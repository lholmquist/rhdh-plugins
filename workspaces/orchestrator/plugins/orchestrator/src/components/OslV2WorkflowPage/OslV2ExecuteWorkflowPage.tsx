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

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAsync } from 'react-use';

import {
  InfoCard,
  Progress,
  ResponseErrorPanel,
} from '@backstage/core-components';
import { useApi, useRouteRefParams } from '@backstage/core-plugin-api';
import type { JsonObject } from '@backstage/types';

import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import type { JSONSchema7 } from 'json-schema';

import type { AuthTokenDescriptor } from '@red-hat-developer-hub/backstage-plugin-orchestrator-common';
import {
  OrchestratorForm,
  SubmitButton,
  type TranslationFunction,
} from '@red-hat-developer-hub/backstage-plugin-orchestrator-form-react';

import { orchestratorApiRef } from '../../api';
import { useOrchestratorAuth } from '../../hooks/useOrchestratorAuth';
import { useTranslation } from '../../hooks/useTranslation';
import { oslV2ExecuteWorkflowRouteRef } from '../../routes';
import { getErrorObject } from '../../utils/ErrorUtils';
import { getSchemaUpdater } from '../ExecuteWorkflowPage/schemaUpdater';
import { BaseOrchestratorPage } from '../ui/BaseOrchestratorPage';

type JsonRecord = Record<string, unknown>;

const asRecord = (value: unknown): JsonRecord | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonRecord)
    : undefined;

export const OslV2ExecuteWorkflowPage = () => {
  const { t } = useTranslation();
  const { sourceId, namespace, name, version } = useRouteRefParams(
    oslV2ExecuteWorkflowRouteRef,
  );
  const orchestratorApi = useApi(orchestratorApiRef);
  const { authenticate } = useOrchestratorAuth();
  const [isExecuting, setIsExecuting] = useState(false);
  const [executeError, setExecuteError] = useState<Error>();
  const [instanceId, setInstanceId] = useState<string>();
  const [authTokenDescriptors, setAuthTokenDescriptors] = useState<
    AuthTokenDescriptor[]
  >([]);
  const [schema, setSchema] = useState<JSONSchema7>();

  const {
    value: definition,
    loading,
    error,
  } = useAsync(async () => {
    const response = await orchestratorApi.getOslV2WorkflowDefinition(
      sourceId,
      namespace,
      name,
      version,
    );
    return asRecord(response.data);
  }, [orchestratorApi, sourceId, namespace, name, version]);

  const input = asRecord(definition?.input);
  const schemaDeclaration = input?.schema;
  const schemaDeclarationObject = asRecord(schemaDeclaration);
  const schemaDocument = asRecord(schemaDeclarationObject?.document) as
    JSONSchema7 | undefined;
  const hasSchemaDeclaration =
    schemaDeclaration !== undefined && schemaDeclaration !== null;
  const hasInlineSchema = schemaDocument !== undefined;
  const waitingForSchema = hasInlineSchema && !schema;

  useEffect(() => {
    setSchema(schemaDocument);
  }, [schemaDocument]);

  const updateSchema = useMemo(
    () => getSchemaUpdater(schema, setSchema),
    [schema],
  );

  const handleExecute = useCallback(
    async (parameters: JsonObject) => {
      setExecuteError(undefined);
      setInstanceId(undefined);
      try {
        setIsExecuting(true);
        const authTokens = await authenticate(authTokenDescriptors);
        const response = await orchestratorApi.executeOslV2Workflow({
          sourceId,
          namespace,
          name,
          version,
          parameters,
          authTokens,
        });
        setInstanceId(response.data.id);
      } catch (err) {
        setExecuteError(getErrorObject(err));
      } finally {
        setIsExecuting(false);
      }
    },
    [
      authenticate,
      authTokenDescriptors,
      name,
      namespace,
      orchestratorApi,
      sourceId,
      version,
    ],
  );

  let executeFormContent;
  if (hasInlineSchema) {
    executeFormContent = (
      <OrchestratorForm
        schema={schema as JSONSchema7}
        updateSchema={updateSchema}
        handleExecute={handleExecute}
        isExecuting={isExecuting}
        initialFormData={{}}
        setAuthTokenDescriptors={setAuthTokenDescriptors}
        t={t as unknown as TranslationFunction}
        executeLabel={t('common.run')}
      />
    );
  } else if (hasSchemaDeclaration) {
    executeFormContent = (
      <Alert severity="info">
        {t('messages.oslV2ExternalSchemaUnsupported')}
      </Alert>
    );
  } else {
    executeFormContent = (
      <Alert
        severity="info"
        action={
          <SubmitButton
            submitting={isExecuting}
            handleClick={() => handleExecute({})}
          >
            {t('common.run')}
          </SubmitButton>
        }
      >
        {t('messages.oslV2NoInputSchema')}
      </Alert>
    );
  }

  return (
    <BaseOrchestratorPage
      title={`${name} run`}
      type="OSL v2"
      typeLink="/orchestrator/osl-v2"
      noPadding
    >
      <Box sx={{ p: 2 }}>
        {(loading || waitingForSchema) && <Progress />}
        {error && <ResponseErrorPanel error={error} />}
        {!loading && !waitingForSchema && !error && (
          <InfoCard title={t('run.title')}>
            {executeError && <ResponseErrorPanel error={executeError} />}
            {instanceId && (
              <Alert severity="success" sx={{ mb: 2 }}>
                {t('workflow.oslV2ExecutionStarted')} <code>{instanceId}</code>
              </Alert>
            )}
            {executeFormContent}
          </InfoCard>
        )}
      </Box>
    </BaseOrchestratorPage>
  );
};
