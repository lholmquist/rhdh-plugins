# DefaultApi

All URIs are relative to *http://localhost*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**abortWorkflow**](DefaultApi.md#abortWorkflow) | **DELETE** /v2/workflows/instances/{instanceId}/abort | Abort a workflow instance |
| [**executeOslV2Workflow**](DefaultApi.md#executeOslV2Workflow) | **POST** /v3/osl-v2/gateways/{sourceId}/workflows/{namespace}/{name}/{version}/execute | Execute an OSL v2 workflow through its Gateway |
| [**executeWorkflow**](DefaultApi.md#executeWorkflow) | **POST** /v2/workflows/{workflowId}/execute | Execute a workflow |
| [**getGatewayInstance**](DefaultApi.md#getGatewayInstance) | **GET** /v2/gateway/{sourceId}/instances/{instanceId} | Get OSL v2 Gateway instance metadata (prototype) |
| [**getInstanceById**](DefaultApi.md#getInstanceById) | **GET** /v2/workflows/instances/{instanceId} | Get Workflow Instance by ID |
| [**getInstances**](DefaultApi.md#getInstances) | **POST** /v2/workflows/instances | Get instances |
| [**getOslV2WorkflowDefinition**](DefaultApi.md#getOslV2WorkflowDefinition) | **GET** /v3/osl-v2/gateways/{sourceId}/workflows/{namespace}/{name}/{version} | Get an OSL v2 workflow definition |
| [**getWorkflowInputSchemaById**](DefaultApi.md#getWorkflowInputSchemaById) | **GET** /v2/workflows/{workflowId}/inputSchema |  |
| [**getWorkflowInstances**](DefaultApi.md#getWorkflowInstances) | **POST** /v2/workflows/{workflowId}/instances | Get instances for a specific workflow |
| [**getWorkflowLogById**](DefaultApi.md#getWorkflowLogById) | **GET** /v2/workflows/instances/{instanceId}/logs |  |
| [**getWorkflowOverviewById**](DefaultApi.md#getWorkflowOverviewById) | **GET** /v2/workflows/{workflowId}/overview |  |
| [**getWorkflowSourceById**](DefaultApi.md#getWorkflowSourceById) | **GET** /v2/workflows/{workflowId}/source |  |
| [**getWorkflowStatuses**](DefaultApi.md#getWorkflowStatuses) | **GET** /v2/workflows/instances/statuses | Get workflow status list |
| [**getWorkflowsOverview**](DefaultApi.md#getWorkflowsOverview) | **POST** /v2/workflows/overview |  |
| [**getWorkflowsOverviewForEntity**](DefaultApi.md#getWorkflowsOverviewForEntity) | **POST** /v2/workflows/overview/entity |  |
| [**listGatewayDefinitions**](DefaultApi.md#listGatewayDefinitions) | **GET** /v2/gateway/{sourceId}/definitions | List OSL v2 Gateway workflow definitions (prototype) |
| [**listGatewayInstances**](DefaultApi.md#listGatewayInstances) | **GET** /v2/gateway/{sourceId}/instances | List OSL v2 Gateway instance metadata (prototype) |
| [**listOslV2WorkflowOverviews**](DefaultApi.md#listOslV2WorkflowOverviews) | **GET** /v3/osl-v2/gateways/{sourceId}/workflows/overview | List OSL v2 workflow overviews |
| [**pingWorkflowServiceById**](DefaultApi.md#pingWorkflowServiceById) | **GET** /v2/workflows/{workflowId}/pingWorkflowService |  |
| [**retriggerInstance**](DefaultApi.md#retriggerInstance) | **POST** /v2/workflows/{workflowId}/{instanceId}/retrigger | Retrigger an instance |


<a name="abortWorkflow"></a>
# **abortWorkflow**
> String abortWorkflow(instanceId, sourceId)

Abort a workflow instance

    Aborts a workflow instance identified by the provided instanceId.

### Parameters

|Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **instanceId** | **String**| The identifier of the workflow instance to abort. | [default to null] |
| **sourceId** | **String**| Data Index source ID for the instance, when known | [optional] [default to null] |

### Return type

**String**

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: text/plain, application/json

<a name="executeOslV2Workflow"></a>
# **executeOslV2Workflow**
> ExecuteWorkflowResponseDTO executeOslV2Workflow(sourceId, namespace, name, version, ExecuteWorkflowRequestDTO)

Execute an OSL v2 workflow through its Gateway

    Starts the exact workflow definition identified by source, namespace, name, and version.

### Parameters

|Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **sourceId** | **String**|  | [default to null] |
| **namespace** | **String**|  | [default to null] |
| **name** | **String**|  | [default to null] |
| **version** | **String**|  | [default to null] |
| **ExecuteWorkflowRequestDTO** | [**ExecuteWorkflowRequestDTO**](../Models/ExecuteWorkflowRequestDTO.md)|  | |

### Return type

[**ExecuteWorkflowResponseDTO**](../Models/ExecuteWorkflowResponseDTO.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: application/json
- **Accept**: application/json

<a name="executeWorkflow"></a>
# **executeWorkflow**
> ExecuteWorkflowResponseDTO executeWorkflow(workflowId, ExecuteWorkflowRequestDTO, sourceId)

Execute a workflow

    Execute a workflow

### Parameters

|Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **workflowId** | **String**| ID of the workflow to execute | [default to null] |
| **ExecuteWorkflowRequestDTO** | [**ExecuteWorkflowRequestDTO**](../Models/ExecuteWorkflowRequestDTO.md)|  | |
| **sourceId** | **String**| Workflow Gateway source ID, when executing through OSL v2 | [optional] [default to null] |

### Return type

[**ExecuteWorkflowResponseDTO**](../Models/ExecuteWorkflowResponseDTO.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: application/json
- **Accept**: application/json

<a name="getGatewayInstance"></a>
# **getGatewayInstance**
> Object getGatewayInstance(sourceId, instanceId)

Get OSL v2 Gateway instance metadata (prototype)

### Parameters

|Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **sourceId** | **String**|  | [default to null] |
| **instanceId** | **String**|  | [default to null] |

### Return type

**Object**

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: application/json

<a name="getInstanceById"></a>
# **getInstanceById**
> ProcessInstanceDTO getInstanceById(instanceId, sourceId)

Get Workflow Instance by ID

    Get a workflow execution/run (instance)

### Parameters

|Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **instanceId** | **String**| ID of the workflow instance | [default to null] |
| **sourceId** | **String**| Data Index or Workflow Gateway source ID for the instance, when known | [optional] [default to null] |

### Return type

[**ProcessInstanceDTO**](../Models/ProcessInstanceDTO.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: application/json

<a name="getInstances"></a>
# **getInstances**
> ProcessInstanceListResultDTO getInstances(SearchRequest)

Get instances

    Retrieve an array of workflow executions (instances)

### Parameters

|Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **SearchRequest** | [**SearchRequest**](../Models/SearchRequest.md)| Parameters for retrieving instances | [optional] |

### Return type

[**ProcessInstanceListResultDTO**](../Models/ProcessInstanceListResultDTO.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: application/json
- **Accept**: application/json

<a name="getOslV2WorkflowDefinition"></a>
# **getOslV2WorkflowDefinition**
> Object getOslV2WorkflowDefinition(sourceId, namespace, name, version)

Get an OSL v2 workflow definition

    Returns the native Gateway definition, including its inline input schema or external schema reference.

### Parameters

|Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **sourceId** | **String**|  | [default to null] |
| **namespace** | **String**|  | [default to null] |
| **name** | **String**|  | [default to null] |
| **version** | **String**|  | [default to null] |

### Return type

**Object**

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: application/json

<a name="getWorkflowInputSchemaById"></a>
# **getWorkflowInputSchemaById**
> InputSchemaResponseDTO getWorkflowInputSchemaById(workflowId, instanceId, sourceId)



    Get the workflow input schema. It defines the input fields of the workflow

### Parameters

|Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **workflowId** | **String**| ID of the workflow to fetch | [default to null] |
| **instanceId** | **String**| ID of instance | [optional] [default to null] |
| **sourceId** | **String**| Data Index source ID for the instance, when known | [optional] [default to null] |

### Return type

[**InputSchemaResponseDTO**](../Models/InputSchemaResponseDTO.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: application/json

<a name="getWorkflowInstances"></a>
# **getWorkflowInstances**
> ProcessInstanceListResultDTO getWorkflowInstances(workflowId, SearchRequest)

Get instances for a specific workflow

    Retrieve an array of workflow executions (instances) for the given workflow

### Parameters

|Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **workflowId** | **String**| ID of the workflow | [default to null] |
| **SearchRequest** | [**SearchRequest**](../Models/SearchRequest.md)| Parameters for retrieving workflow instances | [optional] |

### Return type

[**ProcessInstanceListResultDTO**](../Models/ProcessInstanceListResultDTO.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: application/json
- **Accept**: application/json

<a name="getWorkflowLogById"></a>
# **getWorkflowLogById**
> WorkflowLogsResponse getWorkflowLogById(instanceId, sourceId, rawlog)



    Returns the log for a given workflow ID.

### Parameters

|Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **instanceId** | **String**| ID of the workflow instance | [default to null] |
| **sourceId** | **String**| Data Index source ID for the instance, when known | [optional] [default to null] |
| **rawlog** | **Boolean**| whether to return the raw log or not | [optional] [default to false] |

### Return type

[**WorkflowLogsResponse**](../Models/WorkflowLogsResponse.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: application/json

<a name="getWorkflowOverviewById"></a>
# **getWorkflowOverviewById**
> WorkflowOverviewDTO getWorkflowOverviewById(workflowId)



    Returns the key fields of the workflow including data on the last run instance

### Parameters

|Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **workflowId** | **String**| Unique identifier of the workflow | [default to null] |

### Return type

[**WorkflowOverviewDTO**](../Models/WorkflowOverviewDTO.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: application/json

<a name="getWorkflowSourceById"></a>
# **getWorkflowSourceById**
> String getWorkflowSourceById(workflowId, sourceId)



    Get the workflow&#39;s definition

### Parameters

|Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **workflowId** | **String**| ID of the workflow to fetch | [default to null] |
| **sourceId** | **String**| Data Index source ID for the workflow, when known | [optional] [default to null] |

### Return type

**String**

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: text/plain, application/json

<a name="getWorkflowStatuses"></a>
# **getWorkflowStatuses**
> List getWorkflowStatuses()

Get workflow status list

    Retrieve array with the status of all instances

### Parameters
This endpoint does not need any parameter.

### Return type

[**List**](../Models/WorkflowRunStatusDTO.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: application/json

<a name="getWorkflowsOverview"></a>
# **getWorkflowsOverview**
> WorkflowOverviewListResultDTO getWorkflowsOverview(SearchRequest)



    Returns the key fields of the workflow including data on the last run instance

### Parameters

|Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **SearchRequest** | [**SearchRequest**](../Models/SearchRequest.md)| Pagination and filters | [optional] |

### Return type

[**WorkflowOverviewListResultDTO**](../Models/WorkflowOverviewListResultDTO.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: application/json
- **Accept**: application/json

<a name="getWorkflowsOverviewForEntity"></a>
# **getWorkflowsOverviewForEntity**
> WorkflowOverviewListResultDTO getWorkflowsOverviewForEntity(getWorkflowsOverviewForEntity\_request)



    Returns the key fields of the workflow including data on the last run instance

### Parameters

|Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **getWorkflowsOverviewForEntity\_request** | [**getWorkflowsOverviewForEntity_request**](../Models/getWorkflowsOverviewForEntity_request.md)| Target entity reference and annotation workflow ids | [optional] |

### Return type

[**WorkflowOverviewListResultDTO**](../Models/WorkflowOverviewListResultDTO.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: application/json
- **Accept**: application/json

<a name="listGatewayDefinitions"></a>
# **listGatewayDefinitions**
> List listGatewayDefinitions(sourceId)

List OSL v2 Gateway workflow definitions (prototype)

    Returns native OSL v2 workflow identity objects visible to the caller.

### Parameters

|Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **sourceId** | **String**|  | [default to null] |

### Return type

[**List**](../Models/listGatewayDefinitions_200_response_inner.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: application/json

<a name="listGatewayInstances"></a>
# **listGatewayInstances**
> List listGatewayInstances(sourceId)

List OSL v2 Gateway instance metadata (prototype)

    Queries the Gateway&#39;s instance endpoint and filters to workflow definitions visible to the caller.

### Parameters

|Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **sourceId** | **String**|  | [default to null] |

### Return type

[**List**](../Models/listGatewayInstances_200_response_inner.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: application/json

<a name="listOslV2WorkflowOverviews"></a>
# **listOslV2WorkflowOverviews**
> WorkflowOverviewListResultDTO listOslV2WorkflowOverviews(sourceId, offset, limit)

List OSL v2 workflow overviews

    Returns configured Workflow Gateway definitions mapped to the Orchestrator workflow overview response shape.

### Parameters

|Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **sourceId** | **String**|  | [default to null] |
| **offset** | **Integer**|  | [optional] [default to null] |
| **limit** | **Integer**|  | [optional] [default to null] |

### Return type

[**WorkflowOverviewListResultDTO**](../Models/WorkflowOverviewListResultDTO.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: application/json

<a name="pingWorkflowServiceById"></a>
# **pingWorkflowServiceById**
> Boolean pingWorkflowServiceById(workflowId)



    Returns true if the workflow service is up for the given workflow ID.

### Parameters

|Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **workflowId** | **String**| ID of the workflow to fetch | [default to null] |

### Return type

**Boolean**

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: application/json

<a name="retriggerInstance"></a>
# **retriggerInstance**
> Object retriggerInstance(workflowId, instanceId, RetriggerInstanceRequestDTO, sourceId)

Retrigger an instance

    Retrigger an instance

### Parameters

|Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **workflowId** | **String**| ID of the workflow | [default to null] |
| **instanceId** | **String**| ID of the instance to retrigger | [default to null] |
| **RetriggerInstanceRequestDTO** | [**RetriggerInstanceRequestDTO**](../Models/RetriggerInstanceRequestDTO.md)|  | |
| **sourceId** | **String**| Data Index source ID for the instance, when known | [optional] [default to null] |

### Return type

**Object**

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: application/json
- **Accept**: application/json

