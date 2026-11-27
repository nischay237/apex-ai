package com.apexai.platform.domain.entity;

import com.apexai.platform.common.ExecutionStatus;
import com.apexai.platform.common.WorkflowStage;
import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "workflow_executions")
public class WorkflowExecutionEntity {

    @Id
    private UUID id = UUID.randomUUID();

    @Column(name = "workflow_id", nullable = false)
    private UUID workflowId;

    @Column(name = "project_id", nullable = false)
    private UUID projectId;

    @Column(name = "organization_id", nullable = false)
    private UUID organizationId;

    @Column(name = "repository_id")
    private UUID repositoryId;

    @Column(name = "triggered_by")
    private UUID triggeredBy;

    @Column(name = "idempotency_key", nullable = false, length = 128)
    private String idempotencyKey;

    @Column(name = "user_request", nullable = false, columnDefinition = "TEXT")
    private String userRequest;

    @Enumerated(EnumType.STRING)
    @Column(name = "current_stage", nullable = false, length = 64)
    private WorkflowStage currentStage = WorkflowStage.USER_REQUEST;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 32)
    private ExecutionStatus status = ExecutionStatus.PENDING;

    @Column(name = "langgraph_thread_id", nullable = false, length = 128)
    private String langgraphThreadId;

    @Column(name = "checkpoint_id", length = 128)
    private String checkpointId;

    @Column(name = "budget_usd", nullable = false, precision = 12, scale = 4)
    private BigDecimal budgetUsd = new BigDecimal("2.5000");

    @Column(name = "spent_usd", nullable = false, precision = 12, scale = 6)
    private BigDecimal spentUsd = BigDecimal.ZERO;

    @Column(name = "token_budget", nullable = false)
    private int tokenBudget = 150000;

    @Column(name = "tokens_used", nullable = false)
    private int tokensUsed = 0;

    @Column(name = "retry_count", nullable = false)
    private int retryCount = 0;

    @Column(name = "trace_id", length = 64)
    private String traceId;

    @Column(name = "generated_diff_json", columnDefinition = "TEXT")
    private String generatedDiffJson;

    @Column(name = "started_at")
    private Instant startedAt;

    @Column(name = "completed_at")
    private Instant completedAt;

    @Column(name = "error_code", length = 64)
    private String errorCode;

    @Column(name = "error_message", columnDefinition = "TEXT")
    private String errorMessage;

    @Version
    private long version = 0;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getWorkflowId() { return workflowId; }
    public void setWorkflowId(UUID workflowId) { this.workflowId = workflowId; }
    public UUID getProjectId() { return projectId; }
    public void setProjectId(UUID projectId) { this.projectId = projectId; }
    public UUID getOrganizationId() { return organizationId; }
    public void setOrganizationId(UUID organizationId) { this.organizationId = organizationId; }
    public UUID getRepositoryId() { return repositoryId; }
    public void setRepositoryId(UUID repositoryId) { this.repositoryId = repositoryId; }
    public UUID getTriggeredBy() { return triggeredBy; }
    public void setTriggeredBy(UUID triggeredBy) { this.triggeredBy = triggeredBy; }
    public String getIdempotencyKey() { return idempotencyKey; }
    public void setIdempotencyKey(String idempotencyKey) { this.idempotencyKey = idempotencyKey; }
    public String getUserRequest() { return userRequest; }
    public void setUserRequest(String userRequest) { this.userRequest = userRequest; }
    public WorkflowStage getCurrentStage() { return currentStage; }
    public void setCurrentStage(WorkflowStage currentStage) { this.currentStage = currentStage; }
    public ExecutionStatus getStatus() { return status; }
    public void setStatus(ExecutionStatus status) { this.status = status; }
    public String getLanggraphThreadId() { return langgraphThreadId; }
    public void setLanggraphThreadId(String langgraphThreadId) { this.langgraphThreadId = langgraphThreadId; }
    public String getCheckpointId() { return checkpointId; }
    public void setCheckpointId(String checkpointId) { this.checkpointId = checkpointId; }
    public BigDecimal getBudgetUsd() { return budgetUsd; }
    public void setBudgetUsd(BigDecimal budgetUsd) { this.budgetUsd = budgetUsd; }
    public BigDecimal getSpentUsd() { return spentUsd; }
    public void setSpentUsd(BigDecimal spentUsd) { this.spentUsd = spentUsd; }
    public int getTokenBudget() { return tokenBudget; }
    public void setTokenBudget(int tokenBudget) { this.tokenBudget = tokenBudget; }
    public int getTokensUsed() { return tokensUsed; }
    public void setTokensUsed(int tokensUsed) { this.tokensUsed = tokensUsed; }
    public int getRetryCount() { return retryCount; }
    public void setRetryCount(int retryCount) { this.retryCount = retryCount; }
    public String getTraceId() { return traceId; }
    public void setTraceId(String traceId) { this.traceId = traceId; }
    public String getGeneratedDiffJson() { return generatedDiffJson; }
    public void setGeneratedDiffJson(String generatedDiffJson) { this.generatedDiffJson = generatedDiffJson; }
    public Instant getStartedAt() { return startedAt; }
    public void setStartedAt(Instant startedAt) { this.startedAt = startedAt; }
    public Instant getCompletedAt() { return completedAt; }
    public void setCompletedAt(Instant completedAt) { this.completedAt = completedAt; }
    public String getErrorCode() { return errorCode; }
    public void setErrorCode(String errorCode) { this.errorCode = errorCode; }
    public String getErrorMessage() { return errorMessage; }
    public void setErrorMessage(String errorMessage) { this.errorMessage = errorMessage; }
    public long getVersion() { return version; }
    public void setVersion(long version) { this.version = version; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
