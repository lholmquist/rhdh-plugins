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

import { Route, Routes } from 'react-router-dom';

import {
  entityInstanceRouteRef,
  entityWorkflowRouteRef,
  executeWorkflowRouteRef,
  oslV2ExecuteWorkflowRouteRef,
  oslV2WorkflowRouteRef,
  workflowInstanceRouteRef,
  workflowRouteRef,
} from '../routes';
import { CatalogWorkflowPage } from './catalogComponents/CatalogWorkflowPage';
import { ExecuteWorkflowPage } from './ExecuteWorkflowPage/ExecuteWorkflowPage';
import { OrchestratorPage } from './OrchestratorPage/OrchestratorPage';
import { OslV2ExecuteWorkflowPage } from './OslV2WorkflowPage/OslV2ExecuteWorkflowPage';
import { OslV2WorkflowPage } from './OslV2WorkflowPage/OslV2WorkflowPage';
import { WorkflowInstancePage } from './WorkflowInstancePage/WorkflowInstancePage';
import { WorkflowPage } from './WorkflowPage/WorkflowPage';

export const Router = () => {
  return (
    // relative to orchestrator/
    <Routes>
      <Route
        path={oslV2ExecuteWorkflowRouteRef.path}
        element={<OslV2ExecuteWorkflowPage />}
      />
      <Route
        path={`${oslV2WorkflowRouteRef.path}/*`}
        element={<OslV2WorkflowPage />}
      />
      <Route path="/*" element={<OrchestratorPage />} />
      <Route path={`${workflowRouteRef.path}/*`} element={<WorkflowPage />} />
      <Route
        path={executeWorkflowRouteRef.path}
        element={<ExecuteWorkflowPage />}
      />
      <Route
        path={workflowInstanceRouteRef.path}
        element={<WorkflowInstancePage />}
      />
      <Route
        path={entityWorkflowRouteRef.path}
        element={<CatalogWorkflowPage />}
      />
      <Route
        path={entityInstanceRouteRef.path}
        element={<WorkflowInstancePage />}
      />
    </Routes>
  );
};
