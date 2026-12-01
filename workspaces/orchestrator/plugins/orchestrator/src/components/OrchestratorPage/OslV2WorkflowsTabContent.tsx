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

import { useAsync } from 'react-use';

import {
  Content,
  Link,
  Progress,
  ResponseErrorPanel,
  Table,
  TableColumn,
} from '@backstage/core-components';
import { useApi, useRouteRef } from '@backstage/core-plugin-api';

import Typography from '@mui/material/Typography';

import { WorkflowOverviewDTO } from '@red-hat-developer-hub/backstage-plugin-orchestrator-common';

import { orchestratorApiRef } from '../../api';
import { useTranslation } from '../../hooks/useTranslation';
import { oslV2WorkflowRouteRef } from '../../routes';

const OSL_V2_SOURCE_ID = 'osl-v2';

type OslV2WorkflowRow = WorkflowOverviewDTO & {
  name: string;
  version: string;
  namespace: string;
  source: string;
};

export const OslV2WorkflowsTabContent = () => {
  const { t } = useTranslation();
  const orchestratorApi = useApi(orchestratorApiRef);
  const oslV2WorkflowRoute = useRouteRef(oslV2WorkflowRouteRef);

  const { value, loading, error } = useAsync(async () => {
    const response =
      await orchestratorApi.listOslV2WorkflowOverviews(OSL_V2_SOURCE_ID);
    return response.data.overviews ?? [];
  }, [orchestratorApi]);

  const rows: OslV2WorkflowRow[] = (value ?? []).map(workflow => ({
    ...workflow,
    name: workflow.name ?? workflow.workflowId,
    version: workflow.version ?? '',
    namespace: workflow.namespace ?? '',
    source: workflow.sourceName ?? workflow.sourceId ?? OSL_V2_SOURCE_ID,
  }));

  const columns: TableColumn<OslV2WorkflowRow>[] = [
    {
      title: t('table.headers.name'),
      field: 'name',
      render: row =>
        row.namespace && row.version ? (
          <Link
            to={oslV2WorkflowRoute({
              sourceId: row.sourceId ?? OSL_V2_SOURCE_ID,
              namespace: row.namespace,
              name: row.name,
              version: row.version,
            })}
          >
            {row.name}
          </Link>
        ) : (
          row.name
        ),
    },
    { title: t('table.headers.namespace'), field: 'namespace' },
    { title: t('table.headers.version'), field: 'version' },
    { title: t('table.headers.source'), field: 'source' },
  ];

  return (
    <Content noPadding>
      {loading && <Progress />}
      {error && <ResponseErrorPanel error={error} />}
      {!loading && !error && rows.length === 0 ? (
        <Typography>{t('messages.noOslV2Workflows')}</Typography>
      ) : null}
      {!loading && !error && rows.length > 0 ? (
        <Table
          columns={columns}
          data={rows}
          options={{ paging: false, search: true }}
        />
      ) : null}
    </Content>
  );
};
