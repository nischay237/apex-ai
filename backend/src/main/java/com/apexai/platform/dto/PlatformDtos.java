package com.apexai.platform.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Public API DTO contracts. Internal JPA entities must NEVER be serialized directly through REST controllers.
 */
public final class PlatformDtos {

    private PlatformDtos() {}

    public record OrganizationDto(
        UUID id,
        String name,
        String slug,
        String planTier,
        BigDecimal monthlyBudgetUsd,
        Instant createdAt,
        Instant updatedAt
    ) {}

    public record MemberDto(
        UUID userId,
        String email,
        String fullName,
        String role,
        Instant joinedAt
    ) {}

    public record ProjectDto(
        UUID id,
        UUID organizationId,
        String name,
        String slug,
        String description,
        String defaultBranch,
        String approvalPolicyJson,
        BigDecimal monthlyBudgetUsd,
        UUID createdBy,
        Instant createdAt,
        Instant updatedAt
    ) {}

    public record RepositoryDto(
        UUID id,
        UUID projectId,
        UUID organizationId,
        String provider,
        String owner,
        String name,
        String fullName,
        String cloneUrl,
        String defaultBranch,
        String accessScope,
        boolean hasStoredCredential,
        Instant lastIndexedAt,
        String lastIndexedCommitSha,
        int indexedChunkCount,
        String status,
        Instant createdAt,
        Instant updatedAt
    ) {}

    public record AgentDto(
        UUID id,
        UUID organizationId,
        String code,
        String name,
        String department,
        String description,
        String status,
        Instant createdAt,
        Instant updatedAt
    ) {}

    public record AgentConfigDto(
        UUID id,
        UUID agentId,
        int version,
        String modelProvider,
        String modelName,
        double temperature,
        int maxTokens,
        int maxToolCalls,
        int maxIterations,
        int timeoutSeconds,
        String systemPrompt,
        String promptHash,
        String allowedToolsJson,
        boolean active,
        Instant createdAt
    ) {}

    public record AgentSummaryDto(
        AgentDto agent,
        AgentConfigDto activeConfig,
        int configVersions
    ) {}

    public record WorkflowDto(
        UUID id,
        UUID projectId,
        UUID organizationId,
        String name,
        String description,
        int version,
        String definitionGraphJson,
        String triggerType,
        boolean active,
        Instant createdAt,
        Instant updatedAt
    ) {}

    public record WorkflowExecutionDto(
        UUID id,
        UUID workflowId,
        UUID projectId,
        UUID organizationId,
        UUID repositoryId,
        String idempotencyKey,
        String userRequest,
        String currentStage,
        String status,
        String langgraphThreadId,
        String checkpointId,
        BigDecimal budgetUsd,
        BigDecimal spentUsd,
        int tokenBudget,
        int tokensUsed,
        int retryCount,
        String traceId,
        String generatedDiffJson,
        Instant startedAt,
        Instant completedAt,
        String errorCode,
        String errorMessage,
        Instant createdAt,
        Instant updatedAt
    ) {}

    public record WorkflowTaskDto(
        UUID id,
        UUID executionId,
        String stage,
        String title,
        String description,
        String status,
        int attemptNumber,
        int maxAttempts,
        String outputPayloadJson,
        Long latencyMs,
        String errorMessage,
        Instant startedAt,
        Instant completedAt,
        Instant createdAt
    ) {}

    public record AgentMessageDto(
        UUID id,
        UUID executionId,
        String agentCode,
        String role,
        String contentRedacted,
        String structuredOutputJson,
        int tokenCount,
        String spanId,
        Instant createdAt
    ) {}

    public record ToolCallDto(
        UUID id,
        UUID executionId,
        String agentCode,
        String toolName,
        String mcpServer,
        String argumentsRedactedJson,
        String resultRedactedJson,
        String status,
        boolean idempotent,
        String idempotencyKey,
        Long durationMs,
        String errorMessage,
        Instant createdAt
    ) {}

    public record TestExecutionDto(
        UUID id,
        UUID executionId,
        UUID repositoryId,
        String commitSha,
        String suiteType,
        String sandboxContainerId,
        String commandExecuted,
        String status,
        int totalTests,
        int passedTests,
        int failedTests,
        int skippedTests,
        Double lineCoveragePct,
        Double branchCoveragePct,
        Long durationMs,
        String stdoutTail,
        Instant createdAt
    ) {}

    public record SecurityFindingDto(
        UUID id,
        UUID executionId,
        UUID repositoryId,
        String scanner,
        String ruleId,
        String severity,
        String category,
        String filePath,
        Integer lineNumber,
        String title,
        String description,
        String remediation,
        String status,
        Instant createdAt
    ) {}

    public record EvaluationResultDto(
        UUID id,
        UUID executionId,
        String datasetName,
        String evaluatorType,
        String metricName,
        double score,
        double threshold,
        boolean passed,
        String reasoning,
        Double baselineScore,
        boolean regressionDetected,
        Long latencyMs,
        BigDecimal costUsd,
        Instant createdAt
    ) {}

    public record ApprovalDto(
        UUID id,
        UUID organizationId,
        UUID executionId,
        String actionType,
        String riskLevel,
        String status,
        String summary,
        String diffOrPlanPayloadJson,
        String requestedByAgentCode,
        UUID decidedByUserId,
        String decisionComment,
        Instant expiresAt,
        Instant decidedAt,
        Instant createdAt
    ) {}

    public record DeploymentDto(
        UUID id,
        UUID organizationId,
        UUID projectId,
        UUID executionId,
        UUID approvalId,
        String environment,
        String imageTag,
        String commitSha,
        Integer prNumber,
        String prUrl,
        String status,
        UUID rollbackOfDeploymentId,
        String healthCheckUrl,
        String healthSummaryJson,
        String deployedBy,
        Instant startedAt,
        Instant completedAt,
        Instant createdAt
    ) {}

    public record IncidentDto(
        UUID id,
        UUID organizationId,
        UUID projectId,
        UUID deploymentId,
        String severity,
        String status,
        String title,
        String description,
        String affectedService,
        String source,
        String traceId,
        String evidenceJson,
        String rcaAnalysisJson,
        String impactAnalysisJson,
        String fixProposalJson,
        String verificationReportJson,
        String safetyReportJson,
        String releasePlanJson,
        String correlatedCommitSha,
        String rootCauseHypothesis,
        String matchedRunbookRefsJson,
        String recommendedActionsJson,
        UUID recoveryApprovalId,
        Instant detectedAt,
        Instant resolvedAt,
        Instant createdAt
    ) {}

    public record IncidentTimelineEventDto(
        UUID id,
        UUID incidentId,
        String eventType,
        String actorType,
        String actorId,
        String summary,
        String metadataJson,
        Instant occurredAt
    ) {}

    public record IncidentDetailDto(
        IncidentDto incident,
        List<IncidentTimelineEventDto> timeline,
        DeploymentDto linkedDeployment,
        Map<String, Object> observabilityContext
    ) {}

    public record AuditEventDto(
        UUID id,
        UUID organizationId,
        String actorType,
        String actorId,
        String action,
        String resourceType,
        String resourceId,
        String traceId,
        String metadataRedactedJson,
        String outcome,
        Instant createdAt
    ) {}

    public record TokenUsageDto(
        UUID id,
        UUID executionId,
        String agentCode,
        String modelProvider,
        String modelName,
        int promptTokens,
        int completionTokens,
        int cachedTokens,
        int totalTokens,
        Long latencyMs,
        Instant recordedAt
    ) {}

    public record CostRecordDto(
        UUID id,
        UUID executionId,
        String costCategory,
        BigDecimal amountUsd,
        String currency,
        String pricingVersion,
        Instant recordedAt
    ) {}

    public record ExecutionDetailDto(
        WorkflowExecutionDto execution,
        List<WorkflowTaskDto> tasks,
        List<AgentMessageDto> messages,
        List<ToolCallDto> toolCalls,
        List<TestExecutionDto> testExecutions,
        List<SecurityFindingDto> securityFindings,
        List<EvaluationResultDto> evaluations,
        List<ApprovalDto> approvals,
        List<DeploymentDto> deployments,
        List<TokenUsageDto> tokenUsage
    ) {}
}
