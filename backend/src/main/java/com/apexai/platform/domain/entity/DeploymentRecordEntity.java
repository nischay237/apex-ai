package com.apexai.platform.domain.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "deployment_records")
public class DeploymentRecordEntity {

    @Id
    private UUID id = UUID.randomUUID();

    @Column(name = "organization_id", nullable = false)
    private UUID organizationId;

    @Column(name = "project_id", nullable = false)
    private UUID projectId;

    @Column(name = "execution_id")
    private UUID executionId;

    @Column(name = "approval_id")
    private UUID approvalId;

    @Column(nullable = false, length = 32)
    private String environment = "STAGING";

    @Column(name = "image_tag", nullable = false, length = 255)
    private String imageTag;

    @Column(name = "commit_sha", length = 64)
    private String commitSha;

    @Column(name = "pr_number")
    private Integer prNumber;

    @Column(name = "pr_url", length = 512)
    private String prUrl;

    @Column(nullable = false, length = 32)
    private String status = "PREPARING";

    @Column(name = "rollback_of_deployment_id")
    private UUID rollbackOfDeploymentId;

    @Column(name = "health_check_url", length = 512)
    private String healthCheckUrl;

    @Column(name = "health_summary_json", columnDefinition = "TEXT")
    private String healthSummaryJson;

    @Column(name = "deployed_by", length = 128)
    private String deployedBy;

    @Column(name = "started_at", nullable = false)
    private Instant startedAt = Instant.now();

    @Column(name = "completed_at")
    private Instant completedAt;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getOrganizationId() { return organizationId; }
    public void setOrganizationId(UUID organizationId) { this.organizationId = organizationId; }
    public UUID getProjectId() { return projectId; }
    public void setProjectId(UUID projectId) { this.projectId = projectId; }
    public UUID getExecutionId() { return executionId; }
    public void setExecutionId(UUID executionId) { this.executionId = executionId; }
    public UUID getApprovalId() { return approvalId; }
    public void setApprovalId(UUID approvalId) { this.approvalId = approvalId; }
    public String getEnvironment() { return environment; }
    public void setEnvironment(String environment) { this.environment = environment; }
    public String getImageTag() { return imageTag; }
    public void setImageTag(String imageTag) { this.imageTag = imageTag; }
    public String getCommitSha() { return commitSha; }
    public void setCommitSha(String commitSha) { this.commitSha = commitSha; }
    public Integer getPrNumber() { return prNumber; }
    public void setPrNumber(Integer prNumber) { this.prNumber = prNumber; }
    public String getPrUrl() { return prUrl; }
    public void setPrUrl(String prUrl) { this.prUrl = prUrl; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public UUID getRollbackOfDeploymentId() { return rollbackOfDeploymentId; }
    public void setRollbackOfDeploymentId(UUID rollbackOfDeploymentId) { this.rollbackOfDeploymentId = rollbackOfDeploymentId; }
    public String getHealthCheckUrl() { return healthCheckUrl; }
    public void setHealthCheckUrl(String healthCheckUrl) { this.healthCheckUrl = healthCheckUrl; }
    public String getHealthSummaryJson() { return healthSummaryJson; }
    public void setHealthSummaryJson(String healthSummaryJson) { this.healthSummaryJson = healthSummaryJson; }
    public String getDeployedBy() { return deployedBy; }
    public void setDeployedBy(String deployedBy) { this.deployedBy = deployedBy; }
    public Instant getStartedAt() { return startedAt; }
    public void setStartedAt(Instant startedAt) { this.startedAt = startedAt; }
    public Instant getCompletedAt() { return completedAt; }
    public void setCompletedAt(Instant completedAt) { this.completedAt = completedAt; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
