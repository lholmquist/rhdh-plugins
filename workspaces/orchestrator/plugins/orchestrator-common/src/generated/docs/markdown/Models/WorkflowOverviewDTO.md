# WorkflowOverviewDTO
## Properties

| Name | Type | Description | Notes |
|------------ | ------------- | ------------- | -------------|
| **workflowId** | **String** | Workflow unique identifier | [default to null] |
| **sourceId** | **String** | Stable identifier of the Data Index service that provides the workflow | [optional] [default to null] |
| **sourceName** | **String** | Display name of the Data Index service that provides the workflow | [optional] [default to null] |
| **sourceDescription** | **String** | Optional description of the Data Index service | [optional] [default to null] |
| **oslVersion** | **String** | Optional OSL version configured for the Data Index service | [optional] [default to null] |
| **name** | **String** | Workflow name | [optional] [default to null] |
| **namespace** | **String** | OSL v2 workflow namespace | [optional] [default to null] |
| **format** | [**WorkflowFormatDTO**](WorkflowFormatDTO.md) |  | [default to null] |
| **lastRunId** | **String** |  | [optional] [default to null] |
| **lastTriggeredMs** | **BigDecimal** |  | [optional] [default to null] |
| **lastRunStatus** | [**ProcessInstanceStatusDTO**](ProcessInstanceStatusDTO.md) |  | [optional] [default to null] |
| **description** | **String** |  | [optional] [default to null] |
| **isAvailable** | **Boolean** |  | [optional] [default to null] |
| **availability** | [**WorkflowAvailabilityResponseDTO**](WorkflowAvailabilityResponseDTO.md) |  | [optional] [default to null] |
| **version** | **String** | Workflow definition version | [optional] [default to null] |
| **workflowRunStats** | [**WorkflowRunStatsDTO**](WorkflowRunStatsDTO.md) |  | [optional] [default to null] |

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)

