package com.apexai.platform.mapper;

import com.apexai.platform.domain.entity.*;
import com.apexai.platform.dto.PlatformDtos.*;
import org.springframework.stereotype.Component;

/**
 * Centralized Entity -> DTO boundary mapper ensuring internal JPA entities, password hashes,
 * and encrypted credential ciphertexts are never exposed over REST responses.
 */
@Component
public class PlatformDtoMapper {

    public OrganizationDto toDto(OrganizationEntity e) {
        return new OrganizationDto(
            e.getId(), e.getName(), e.getSlug(), e.getPlanTier(),
            e.getMonthlyBudgetUsd(), e.getCreatedAt(), e.getUpdatedAt()
        );
    }

    public ProjectDto toDto(ProjectEntity e) {
        return new ProjectDto(
            e.getId(), e.getOrganizationId(), e.getName(), e.getSlug(), e.getDescription(),
            e.getDefaultBranch(), e.getApprovalPolicyJson(), e.getMonthlyBudgetUsd(),
            e.getCreatedBy(), e.getCreatedAt(), e.getUpdatedAt()
        );
    }

    public RepositoryDto toDto(RepositoryEntity e) {
        return new RepositoryDto(
            e.getId(), e.getProjectId(), e.getOrganizationId(), e.getProvider(),
            e.getOwner(), e.getName(), e.getFullName(), e.getCloneUrl(),
            e.getDefaultBranch(), e.getAccessScope(),
            e.getEncryptedCredentialRef() != null && !e.getEncryptedCredentialRef().isBlank(),
            e.getLastIndexedAt(), e.getLastIndexedCommitSha(), e.getIndexedChunkCount(),
            e.getStatus(), e.getCreatedAt(), e.getUpdatedAt()
        );
    }

    public AgentDto toDto(AgentEntity e) {
        return new AgentDto(
            e.getId(), e.getOrganizationId(), e.getCode(), e.getName(),
            e.getDepartment(), e.getDescription(), e.getStatus(), e.getCreatedAt(), e.getUpdatedAt()
        );
    }

    public AgentConfigDto toDto(AgentConfigurationEntity e) {
        if (e == null) return null;
        return new AgentConfigDto(
            e.getId(), e.getAgentId(), e.getVersion(), e.getModelProvider(), e.getModelName(),
            e.getTemperature(), e.getMaxTokens(), e.getMaxToolCalls(), e.getMaxIterations(),
            e.getTimeoutSeconds(), e.getSystemPrompt(), e.getPromptHash(), e.getAllowedToolsJson(),
            e.isActive(), e.getCreatedAt()
        );
    }

    public WorkflowDto toDto(WorkflowEntity e) {
        return new WorkflowDto(
            e.getId(), e.getProjectId(), e.getOrganizationId(), e.getName(), e.getDescription(),
            e.getVersion(), e.getDefinitionGraphJson(), e.getTriggerType(), e.isActive(),
            e.getCreatedAt(), e.getUpdatedAt()
        );
    }

    public WorkflowExecutionDto toDto(WorkflowExecutionEntity e) {
        return new WorkflowExecutionDto(
            e.getId(), e.getWorkflowId(), e.getProjectId(), e.getOrganizationId(), e.getRepositoryId(),
            e.getIdempotencyKey(), e.getUserRequest(), e.getCurrentStage().name(), e.getStatus().name(),
            e.getLanggraphThreadId(), e.getCheckpointId(), e.getBudgetUsd(), e.getSpentUsd(),
            e.getTokenBudget(), e.getTokensUsed(), e.getRetryCount(), e.getTraceId(),
            e.getGeneratedDiffJson(), e.getStartedAt(), e.getCompletedAt(),
            e.getErrorCode(), e.getErrorMessage(), e.getCreatedAt(), e.getUpdatedAt()
        );
    }

    public WorkflowTaskDto toDto(WorkflowTaskEntity e) {
        return new WorkflowTaskDto(
            e.getId(), e.getExecutionId(), e.getStage(), e.getTitle(), e.getDescription(),
            e.getStatus(), e.getAttemptNumber(), e.getMaxAttempts(), e.getOutputPayloadJson(),
            e.getLatencyMs(), e.getErrorMessage(), e.getStartedAt(), e.getCompletedAt(), e.getCreatedAt()
        );
    }

    public AgentMessageDto toDto(AgentMessageEntity e) {
        return new AgentMessageDto(
            e.getId(), e.getExecutionId(), e.getAgentCode(), e.getRole(), e.getContentRedacted(),
            e.getStructuredOutputJson(), e.getTokenCount(), e.getSpanId(), e.getCreatedAt()
        );
    }

    public ToolCallDto toDto(ToolCallEntity e) {
        return new ToolCallDto(
            e.getId(), e.getExecutionId(), e.getAgentCode(), e.getToolName(), e.getMcpServer(),
            e.getArgumentsRedactedJson(), e.getResultRedactedJson(), e.getStatus(),
            e.isIdempotent(), e.getIdempotencyKey(), e.getDurationMs(), e.getErrorMessage(), e.getCreatedAt()
        );
    }

    public TestExecutionDto toDto(TestExecutionEntity e) {
        return new TestExecutionDto(
            e.getId(), e.getExecutionId(), e.getRepositoryId(), e.getCommitSha(), e.getSuiteType(),
            e.getSandboxContainerId(), e.getCommandExecuted(), e.getStatus(),
            e.getTotalTests(), e.getPassedTests(), e.getFailedTests(), e.getSkippedTests(),
            e.getLineCoveragePct(), e.getBranchCoveragePct(), e.getDurationMs(), e.getStdoutTail(), e.getCreatedAt()
        );
    }

    public SecurityFindingDto toDto(SecurityFindingEntity e) {
        return new SecurityFindingDto(
            e.getId(), e.getExecutionId(), e.getRepositoryId(), e.getScanner(), e.getRuleId(),
            e.getSeverity(), e.getCategory(), e.getFilePath(), e.getLineNumber(),
            e.getTitle(), e.getDescription(), e.getRemediation(), e.getStatus(), e.getCreatedAt()
        );
    }

    public EvaluationResultDto toDto(EvaluationResultEntity e) {
        return new EvaluationResultDto(
            e.getId(), e.getExecutionId(), e.getDatasetName(), e.getEvaluatorType(), e.getMetricName(),
            e.getScore(), e.getThreshold(), e.isPassed(), e.getReasoning(), e.getBaselineScore(),
            e.isRegressionDetected(), e.getLatencyMs(), e.getCostUsd(), e.getCreatedAt()
        );
    }

    public ApprovalDto toDto(ApprovalEntity e) {
        return new ApprovalDto(
            e.getId(), e.getOrganizationId(), e.getExecutionId(), e.getActionType(), e.getRiskLevel(),
            e.getStatus(), e.getSummary(), e.getDiffOrPlanPayloadJson(), e.getRequestedByAgentCode(),
            e.getDecidedByUserId(), e.getDecisionComment(), e.getExpiresAt(), e.getDecidedAt(), e.getCreatedAt()
        );
    }

    public DeploymentDto toDto(DeploymentRecordEntity e) {
        return new DeploymentDto(
            e.getId(), e.getOrganizationId(), e.getProjectId(), e.getExecutionId(), e.getApprovalId(),
            e.getEnvironment(), e.getImageTag(), e.getCommitSha(), e.getPrNumber(), e.getPrUrl(),
            e.getStatus(), e.getRollbackOfDeploymentId(), e.getHealthCheckUrl(), e.getHealthSummaryJson(),
            e.getDeployedBy(), e.getStartedAt(), e.getCompletedAt(), e.getCreatedAt()
        );
    }

    public IncidentDto toDto(IncidentEntity e) {
        return new IncidentDto(
            e.getId(), e.getOrganizationId(), e.getProjectId(), e.getDeploymentId(), e.getSeverity(),
            e.getStatus(), e.getTitle(), e.getDescription(), e.getAffectedService(), e.getSource(),
            e.getTraceId(), e.getEvidenceJson(), e.getRcaAnalysisJson(), e.getImpactAnalysisJson(),
            e.getFixProposalJson(), e.getVerificationReportJson(), e.getSafetyReportJson(),
            e.getReleasePlanJson(), e.getCorrelatedCommitSha(),
            e.getRootCauseHypothesis(), e.getMatchedRunbookRefsJson(), e.getRecommendedActionsJson(),
            e.getRecoveryApprovalId(), e.getDetectedAt(), e.getResolvedAt(), e.getCreatedAt()
        );
    }

    public IncidentTimelineEventDto toDto(IncidentTimelineEventEntity e) {
        return new IncidentTimelineEventDto(
            e.getId(), e.getIncidentId(), e.getEventType(), e.getActorType(), e.getActorId(),
            e.getSummary(), e.getMetadataJson(), e.getOccurredAt()
        );
    }

    public AuditEventDto toDto(AuditEventEntity e) {
        return new AuditEventDto(
            e.getId(), e.getOrganizationId(), e.getActorType(), e.getActorId(), e.getAction(),
            e.getResourceType(), e.getResourceId(), e.getTraceId(), e.getMetadataRedactedJson(),
            e.getOutcome(), e.getCreatedAt()
        );
    }

    public TokenUsageDto toDto(TokenUsageEntity e) {
        return new TokenUsageDto(
            e.getId(), e.getExecutionId(), e.getAgentCode(), e.getModelProvider(), e.getModelName(),
            e.getPromptTokens(), e.getCompletionTokens(), e.getCachedTokens(), e.getTotalTokens(),
            e.getLatencyMs(), e.getRecordedAt()
        );
    }

    public CostRecordDto toDto(CostRecordEntity e) {
        return new CostRecordDto(
            e.getId(), e.getExecutionId(), e.getCostCategory(), e.getAmountUsd(),
            e.getCurrency(), e.getPricingVersion(), e.getRecordedAt()
        );
    }
}
