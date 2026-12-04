package com.apexai.platform.domain.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "incidents")
public class IncidentEntity {

    @Id
    private UUID id = UUID.randomUUID();

    @Column(name = "organization_id", nullable = false)
    private UUID organizationId;

    @Column(name = "project_id", nullable = false)
    private UUID projectId;

    @Column(name = "deployment_id")
    private UUID deploymentId;

    @Column(nullable = false, length = 16)
    private String severity;

    @Column(nullable = false, length = 32)
    private String status = "OPEN";

    @Column(nullable = false, length = 255)
    private String title;

    @Column(columnDefinition = "TEXT")
    private String description;

    @Column(name = "affected_service", length = 128)
    private String affectedService;

    @Column(nullable = false, length = 24)
    private String source = "MANUAL";

    @Column(name = "trace_id", length = 128)
    private String traceId;

    @Column(name = "evidence_json", columnDefinition = "TEXT")
    private String evidenceJson;

    @Column(name = "rca_analysis_json", columnDefinition = "TEXT")
    private String rcaAnalysisJson;

    @Column(name = "impact_analysis_json", columnDefinition = "TEXT")
    private String impactAnalysisJson;

    @Column(name = "fix_proposal_json", columnDefinition = "TEXT")
    private String fixProposalJson;

    @Column(name = "verification_report_json", columnDefinition = "TEXT")
    private String verificationReportJson;

    @Column(name = "safety_report_json", columnDefinition = "TEXT")
    private String safetyReportJson;

    @Column(name = "release_plan_json", columnDefinition = "TEXT")
    private String releasePlanJson;

    @Column(name = "correlated_commit_sha", length = 64)
    private String correlatedCommitSha;

    @Column(name = "root_cause_hypothesis", columnDefinition = "TEXT")
    private String rootCauseHypothesis;

    @Column(name = "matched_runbook_refs_json", columnDefinition = "TEXT")
    private String matchedRunbookRefsJson;

    @Column(name = "recommended_actions_json", columnDefinition = "TEXT")
    private String recommendedActionsJson;

    @Column(name = "recovery_approval_id")
    private UUID recoveryApprovalId;

    @Column(name = "detected_at", nullable = false)
    private Instant detectedAt = Instant.now();

    @Column(name = "resolved_at")
    private Instant resolvedAt;

    @Version
    private long version = 0;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getOrganizationId() { return organizationId; }
    public void setOrganizationId(UUID organizationId) { this.organizationId = organizationId; }
    public UUID getProjectId() { return projectId; }
    public void setProjectId(UUID projectId) { this.projectId = projectId; }
    public UUID getDeploymentId() { return deploymentId; }
    public void setDeploymentId(UUID deploymentId) { this.deploymentId = deploymentId; }
    public String getSeverity() { return severity; }
    public void setSeverity(String severity) { this.severity = severity; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public String getAffectedService() { return affectedService; }
    public void setAffectedService(String affectedService) { this.affectedService = affectedService; }
    public String getSource() { return source; }
    public void setSource(String source) { this.source = source; }
    public String getTraceId() { return traceId; }
    public void setTraceId(String traceId) { this.traceId = traceId; }
    public String getEvidenceJson() { return evidenceJson; }
    public void setEvidenceJson(String evidenceJson) { this.evidenceJson = evidenceJson; }
    public String getRcaAnalysisJson() { return rcaAnalysisJson; }
    public void setRcaAnalysisJson(String rcaAnalysisJson) { this.rcaAnalysisJson = rcaAnalysisJson; }
    public String getImpactAnalysisJson() { return impactAnalysisJson; }
    public void setImpactAnalysisJson(String impactAnalysisJson) { this.impactAnalysisJson = impactAnalysisJson; }
    public String getFixProposalJson() { return fixProposalJson; }
    public void setFixProposalJson(String fixProposalJson) { this.fixProposalJson = fixProposalJson; }
    public String getVerificationReportJson() { return verificationReportJson; }
    public void setVerificationReportJson(String verificationReportJson) { this.verificationReportJson = verificationReportJson; }
    public String getSafetyReportJson() { return safetyReportJson; }
    public void setSafetyReportJson(String safetyReportJson) { this.safetyReportJson = safetyReportJson; }
    public String getReleasePlanJson() { return releasePlanJson; }
    public void setReleasePlanJson(String releasePlanJson) { this.releasePlanJson = releasePlanJson; }
    public String getCorrelatedCommitSha() { return correlatedCommitSha; }
    public void setCorrelatedCommitSha(String correlatedCommitSha) { this.correlatedCommitSha = correlatedCommitSha; }
    public String getRootCauseHypothesis() { return rootCauseHypothesis; }
    public void setRootCauseHypothesis(String rootCauseHypothesis) { this.rootCauseHypothesis = rootCauseHypothesis; }
    public String getMatchedRunbookRefsJson() { return matchedRunbookRefsJson; }
    public void setMatchedRunbookRefsJson(String matchedRunbookRefsJson) { this.matchedRunbookRefsJson = matchedRunbookRefsJson; }
    public String getRecommendedActionsJson() { return recommendedActionsJson; }
    public void setRecommendedActionsJson(String recommendedActionsJson) { this.recommendedActionsJson = recommendedActionsJson; }
    public UUID getRecoveryApprovalId() { return recoveryApprovalId; }
    public void setRecoveryApprovalId(UUID recoveryApprovalId) { this.recoveryApprovalId = recoveryApprovalId; }
    public Instant getDetectedAt() { return detectedAt; }
    public void setDetectedAt(Instant detectedAt) { this.detectedAt = detectedAt; }
    public Instant getResolvedAt() { return resolvedAt; }
    public void setResolvedAt(Instant resolvedAt) { this.resolvedAt = resolvedAt; }
    public long getVersion() { return version; }
    public void setVersion(long version) { this.version = version; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
