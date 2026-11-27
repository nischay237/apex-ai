package com.apexai.platform.domain.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "test_executions")
public class TestExecutionEntity {

    @Id
    private UUID id = UUID.randomUUID();

    @Column(name = "organization_id")
    private UUID organizationId;

    @Column(name = "execution_id", nullable = false)
    private UUID executionId;

    @Column(name = "task_id")
    private UUID taskId;

    @Column(name = "repository_id")
    private UUID repositoryId;

    @Column(name = "commit_sha", length = 64)
    private String commitSha;

    @Column(name = "suite_type", nullable = false, length = 32)
    private String suiteType;

    @Column(name = "sandbox_container_id", length = 128)
    private String sandboxContainerId;

    @Column(name = "command_executed", nullable = false, columnDefinition = "TEXT")
    private String commandExecuted;

    @Column(nullable = false, length = 32)
    private String status;

    @Column(name = "total_tests", nullable = false)
    private int totalTests;

    @Column(name = "passed_tests", nullable = false)
    private int passedTests;

    @Column(name = "failed_tests", nullable = false)
    private int failedTests;

    @Column(name = "skipped_tests", nullable = false)
    private int skippedTests;

    @Column(name = "line_coverage_pct")
    private Double lineCoveragePct;

    @Column(name = "branch_coverage_pct")
    private Double branchCoveragePct;

    @Column(name = "duration_ms")
    private Long durationMs;

    @Column(name = "report_json", columnDefinition = "TEXT")
    private String reportJson;

    @Column(name = "stdout_tail", columnDefinition = "TEXT")
    private String stdoutTail;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getOrganizationId() { return organizationId; }
    public void setOrganizationId(UUID organizationId) { this.organizationId = organizationId; }
    public UUID getExecutionId() { return executionId; }
    public void setExecutionId(UUID executionId) { this.executionId = executionId; }
    public UUID getTaskId() { return taskId; }
    public void setTaskId(UUID taskId) { this.taskId = taskId; }
    public UUID getRepositoryId() { return repositoryId; }
    public void setRepositoryId(UUID repositoryId) { this.repositoryId = repositoryId; }
    public String getCommitSha() { return commitSha; }
    public void setCommitSha(String commitSha) { this.commitSha = commitSha; }
    public String getSuiteType() { return suiteType; }
    public void setSuiteType(String suiteType) { this.suiteType = suiteType; }
    public String getSandboxContainerId() { return sandboxContainerId; }
    public void setSandboxContainerId(String sandboxContainerId) { this.sandboxContainerId = sandboxContainerId; }
    public String getCommandExecuted() { return commandExecuted; }
    public void setCommandExecuted(String commandExecuted) { this.commandExecuted = commandExecuted; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public int getTotalTests() { return totalTests; }
    public void setTotalTests(int totalTests) { this.totalTests = totalTests; }
    public int getPassedTests() { return passedTests; }
    public void setPassedTests(int passedTests) { this.passedTests = passedTests; }
    public int getFailedTests() { return failedTests; }
    public void setFailedTests(int failedTests) { this.failedTests = failedTests; }
    public int getSkippedTests() { return skippedTests; }
    public void setSkippedTests(int skippedTests) { this.skippedTests = skippedTests; }
    public Double getLineCoveragePct() { return lineCoveragePct; }
    public void setLineCoveragePct(Double lineCoveragePct) { this.lineCoveragePct = lineCoveragePct; }
    public Double getBranchCoveragePct() { return branchCoveragePct; }
    public void setBranchCoveragePct(Double branchCoveragePct) { this.branchCoveragePct = branchCoveragePct; }
    public Long getDurationMs() { return durationMs; }
    public void setDurationMs(Long durationMs) { this.durationMs = durationMs; }
    public String getReportJson() { return reportJson; }
    public void setReportJson(String reportJson) { this.reportJson = reportJson; }
    public String getStdoutTail() { return stdoutTail; }
    public void setStdoutTail(String stdoutTail) { this.stdoutTail = stdoutTail; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
