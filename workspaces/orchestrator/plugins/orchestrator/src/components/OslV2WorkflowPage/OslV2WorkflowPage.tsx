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

import { useNavigate } from 'react-router-dom';
import { useAsync } from 'react-use';

import {
  Progress,
  ResponseErrorPanel,
  TabbedLayout,
} from '@backstage/core-components';
import {
  useApi,
  useRouteRef,
  useRouteRefParams,
} from '@backstage/core-plugin-api';

import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';

import { orchestratorApiRef } from '../../api';
import { useTranslation } from '../../hooks/useTranslation';
import {
  oslV2ExecuteWorkflowRouteRef,
  oslV2WorkflowRouteRef,
} from '../../routes';
import { BaseOrchestratorPage } from '../ui/BaseOrchestratorPage';

type JsonRecord = Record<string, unknown>;

const asRecord = (value: unknown): JsonRecord | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonRecord)
    : undefined;

const JsonPanel = ({ value }: { value: unknown }) => (
  <Typography
    component="pre"
    sx={{
      m: 0,
      p: 2,
      overflow: 'auto',
      whiteSpace: 'pre-wrap',
      overflowWrap: 'anywhere',
      fontFamily: 'monospace',
    }}
  >
    {JSON.stringify(value, null, 2)}
  </Typography>
);

export const OslV2WorkflowPage = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const executeRoute = useRouteRef(oslV2ExecuteWorkflowRouteRef);
  const { sourceId, namespace, name, version } = useRouteRefParams(
    oslV2WorkflowRouteRef,
  );
  const orchestratorApi = useApi(orchestratorApiRef);
  const { value, loading, error } = useAsync(async () => {
    const response = await orchestratorApi.getOslV2WorkflowDefinition(
      sourceId,
      namespace,
      name,
      version,
    );
    return response.data;
  }, [orchestratorApi, sourceId, namespace, name, version]);

  const definition = asRecord(value);
  const input = asRecord(definition?.input);
  const rawSchema = input?.schema;
  const schema = asRecord(rawSchema);
  const schemaDocument = schema?.document;
  const hasSchemaDeclaration = rawSchema !== undefined && rawSchema !== null;
  const hasExternalReference =
    hasSchemaDeclaration &&
    schemaDocument === undefined &&
    (typeof rawSchema === 'string' ||
      (schema !== undefined &&
        Object.keys(schema).some(key =>
          ['resource', 'uri', '$ref', 'reference'].includes(key),
        )));

  let schemaTabContent;
  if (schemaDocument !== undefined) {
    schemaTabContent = <JsonPanel value={schemaDocument} />;
  } else if (hasSchemaDeclaration) {
    schemaTabContent = (
      <>
        {hasExternalReference && (
          <Typography sx={{ px: 2, pt: 2 }}>
            {t('workflow.oslV2SchemaReferenceNote')}
          </Typography>
        )}
        <JsonPanel value={schema ?? rawSchema} />
      </>
    );
  } else {
    schemaTabContent = (
      <Typography sx={{ p: 2 }}>
        {t('messages.noInputSchemaWorkflow')}
      </Typography>
    );
  }

  return (
    <BaseOrchestratorPage
      title={`${name} (${version})`}
      type="OSL v2"
      typeLink="/orchestrator/osl-v2"
      noPadding
    >
      <Box>
        {!loading && !error && definition && (
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', p: 2 }}>
            <Button
              variant="contained"
              onClick={() =>
                navigate(executeRoute({ sourceId, namespace, name, version }))
              }
            >
              {t('workflow.buttons.runWorkflow')}
            </Button>
          </Box>
        )}
        {loading && <Progress />}
        {error && <ResponseErrorPanel error={error} />}
        {!loading && !error && definition && (
          <TabbedLayout>
            <TabbedLayout.Route path="/" title={t('workflow.definition')}>
              <JsonPanel value={definition} />
            </TabbedLayout.Route>
            <TabbedLayout.Route path="schema" title={t('workflow.inputSchema')}>
              {schemaTabContent}
            </TabbedLayout.Route>
          </TabbedLayout>
        )}
      </Box>
    </BaseOrchestratorPage>
  );
};
