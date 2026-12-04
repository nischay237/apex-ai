package com.apexai.platform.web;

import com.apexai.platform.common.ApiExceptions;
import com.apexai.platform.common.ApiResponse;
import com.apexai.platform.common.OrgRole;
import com.apexai.platform.common.PageResponse;
import com.apexai.platform.config.AiEngineClient;
import com.apexai.platform.config.CurrentUser;
import com.apexai.platform.config.JwtService;
import com.apexai.platform.domain.entity.ApprovalEntity;
import com.apexai.platform.domain.entity.DeploymentRecordEntity;
import com.apexai.platform.domain.entity.OutboxEventEntity;
import com.apexai.platform.domain.repo.ApprovalRepository;
import com.apexai.platform.domain.repo.DeadLetterEventRepository;
import com.apexai.platform.domain.repo.DeploymentRecordRepository;
import com.apexai.platform.dto.PlatformDtos.DeploymentDto;
import com.apexai.platform.dto.PlatformDtos.IncidentDetailDto;
import com.apexai.platform.dto.PlatformDtos.IncidentDto;
import com.apexai.platform.mapper.PlatformDtoMapper;
import com.apexai.platform.service.AuditService;
import com.apexai.platform.service.IncidentDeliveryService;
import com.apexai.platform.service.IncidentService;
import com.apexai.platform.service.OutboxRelayService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1")
public class OperationsController {

    private final DeploymentRecordRepository deploymentRepository;
    private final ApprovalRepository approvalRepository;
    private final JwtService jwtService;
    private final AuditService auditService;
    private final PlatformDtoMapper mapper;
    private final DeadLetterEventRepository dlqRepository;
    private final OutboxRelayService outboxRelayService;
    private final IncidentService incidentService;
    private final IncidentDeliveryService deliveryService;

    public OperationsController(
        DeploymentRecordRepository deploymentRepository,
        ApprovalRepository approvalRepository,
        JwtService jwtService,
        AuditService auditService,
        PlatformDtoMapper mapper,
        DeadLetterEventRepository dlqRepository,
        OutboxRelayService outboxRelayService,
        IncidentService incidentService,
        IncidentDeliveryService deliveryService
    ) {
        this.deploymentRepository = deploymentRepository;
        this.approvalRepository = approvalRepository;
        this.jwtService = jwtService;
        this.auditService = auditService;
        this.mapper = mapper;
        this.dlqRepository = dlqRepository;
        this.outboxRelayService = outboxRelayService;
        this.incidentService = incidentService;
        this.deliveryService = deliveryService;
    }

    public record CreateIncidentRequest(
        @NotNull UUID projectId,
        UUID deploymentId,
        @NotBlank String severity,
        @NotBlank String title,
        String description,
        String affectedService,
        String source,
        String traceId,
        Map<String, Object> evidence
    ) {}

    public record AttachEvidenceRequest(
        String summary,
        String logSnippet,
        String metricSnapshot,
        String traceId,
        String nextStatus
    ) {}

    public record SeedSamplesRequest(@NotNull UUID projectId) {}

    public record ImpactSimulateRequest(List<String> targetFiles, String proposedSql) {}

    public record VerifyFixRequest(String overrideDiff, Boolean simulateFirstFailure) {}

    public record SafetyAnalyzeRequest(
        String migrationSql,
        Map<String, Object> beforeMetrics,
        Map<String, Object> afterMetrics,
        Boolean useSampleDemo
    ) {}

    public record ReleaseApprovalRequest(Boolean approved, String comment) {}

    public record ReleaseExecuteRequest(String environment) {}

    public record RollbackRequest(@NotNull UUID approvalId, String reason) {}

    @GetMapping("/deployments")
    @Transactional(readOnly = true)
    public ApiResponse<PageResponse<DeploymentDto>> listDeployments(
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "50") int size,
        Authentication auth
    ) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        List<DeploymentDto> items = deploymentRepository
            .findByOrganizationIdOrderByCreatedAtDesc(user.organizationId())
            .stream().map(mapper::toDto).toList();
        return ApiResponse.ok(PageResponse.ofList(items, page, size));
    }

    @PostMapping("/deployments/{id}/rollback")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public ApiResponse<DeploymentDto> rollback(
        @PathVariable UUID id,
        @Valid @RequestBody RollbackRequest req,
        Authentication auth
    ) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ADMIN);

        DeploymentRecordEntity target = deploymentRepository.findByIdAndOrganizationId(id, user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Deployment not found"));

        ApprovalEntity approval = approvalRepository.findByIdAndOrganizationId(req.approvalId(), user.organizationId())
            .orElseThrow(() -> new ApiExceptions.ForbiddenException("Rollback requires an approved recovery authorization"));
        if (!"APPROVED".equals(approval.getStatus())) {
            throw new ApiExceptions.ForbiddenException("Approval must be APPROVED before rollback");
        }

        target.setStatus("ROLLED_BACK");
        deploymentRepository.save(target);

        DeploymentRecordEntity rollbackRecord = new DeploymentRecordEntity();
        rollbackRecord.setOrganizationId(user.organizationId());
        rollbackRecord.setProjectId(target.getProjectId());
        rollbackRecord.setExecutionId(target.getExecutionId());
        rollbackRecord.setApprovalId(approval.getId());
        rollbackRecord.setEnvironment(target.getEnvironment());
        rollbackRecord.setImageTag(target.getImageTag() + "-rollback");
        rollbackRecord.setCommitSha(target.getCommitSha());
        rollbackRecord.setRollbackOfDeploymentId(target.getId());
        rollbackRecord.setStatus("HEALTHY");
        rollbackRecord.setDeployedBy(user.email());
        rollbackRecord.setCompletedAt(Instant.now());
        deploymentRepository.save(rollbackRecord);

        auditService.record(
            user.organizationId(), "USER", user.userId().toString(),
            "DEPLOYMENT_ROLLBACK", "DEPLOYMENT", target.getId().toString(),
            "SUCCESS", Map.of("rollbackId", rollbackRecord.getId().toString(), "reason", req.reason() == null ? "" : req.reason()),
            ApiResponse.currentTraceId()
        );
        return ApiResponse.ok(mapper.toDto(rollbackRecord));
    }

    @GetMapping("/incidents")
    @Transactional(readOnly = true)
    public ApiResponse<PageResponse<IncidentDto>> listIncidents(
        @RequestParam(required = false) String status,
        @RequestParam(required = false) String severity,
        @RequestParam(required = false) String service,
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "50") int size,
        Authentication auth
    ) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        List<IncidentDto> items = incidentService.listIncidents(user.organizationId(), status, severity, service);
        return ApiResponse.ok(PageResponse.ofList(items, page, size));
    }

    @GetMapping("/incidents/{id}")
    @Transactional(readOnly = true)
    public ApiResponse<IncidentDetailDto> getIncidentDetail(@PathVariable UUID id, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        return ApiResponse.ok(incidentService.getIncidentDetail(user.organizationId(), id));
    }

    @PostMapping("/incidents")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<IncidentDto> createIncident(@Valid @RequestBody CreateIncidentRequest req, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ENGINEER);
        return ApiResponse.ok(incidentService.createIncident(
            user, req.projectId(), req.deploymentId(), req.severity(), req.title(),
            req.description(), req.affectedService(), req.source(), req.traceId(), req.evidence()
        ));
    }

    @PostMapping("/incidents/{id}/evidence")
    public ApiResponse<IncidentDetailDto> attachIncidentEvidence(
        @PathVariable UUID id,
        @Valid @RequestBody AttachEvidenceRequest req,
        Authentication auth
    ) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ENGINEER);
        return ApiResponse.ok(incidentService.attachEvidence(
            user, id, req.summary(), req.logSnippet(), req.metricSnapshot(), req.traceId(), req.nextStatus()
        ));
    }

    @PostMapping("/incidents/samples")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<List<IncidentDto>> seedSampleIncidents(
        @Valid @RequestBody SeedSamplesRequest req,
        Authentication auth
    ) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ENGINEER);
        return ApiResponse.ok(incidentService.seedSampleIncidents(user, req.projectId()));
    }

    @PostMapping("/incidents/{id}/investigate")
    public ApiResponse<IncidentDto> triggerSreInvestigation(@PathVariable UUID id, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ENGINEER);
        return ApiResponse.ok(incidentService.triggerInvestigation(user, id));
    }

    @PostMapping("/incidents/{id}/resolve")
    public ApiResponse<IncidentDto> resolveIncident(@PathVariable UUID id, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ADMIN);
        return ApiResponse.ok(incidentService.resolveIncident(user, id));
    }

    // ── PHASES 2–7: AUTONOMOUS DELIVERY & RELIABILITY WORKFLOW ──────────────

    @PostMapping("/incidents/{id}/diagnose")
    public ApiResponse<IncidentDetailDto> diagnoseIncident(@PathVariable UUID id, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ENGINEER);
        return ApiResponse.ok(deliveryService.diagnoseRootCause(user, id));
    }

    @PostMapping("/incidents/{id}/impact")
    public ApiResponse<IncidentDetailDto> simulateIncidentImpact(
        @PathVariable UUID id,
        @RequestBody(required = false) ImpactSimulateRequest req,
        Authentication auth
    ) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ENGINEER);
        return ApiResponse.ok(deliveryService.simulateImpact(
            user, id, req != null ? req.targetFiles() : null, req != null ? req.proposedSql() : null
        ));
    }

    @PostMapping("/incidents/{id}/fix-proposal")
    public ApiResponse<IncidentDetailDto> generateIncidentFix(@PathVariable UUID id, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ENGINEER);
        return ApiResponse.ok(deliveryService.generateFixProposal(user, id));
    }

    @PostMapping("/incidents/{id}/verify")
    public ApiResponse<IncidentDetailDto> verifyIncidentFix(
        @PathVariable UUID id,
        @RequestBody(required = false) VerifyFixRequest req,
        Authentication auth
    ) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ENGINEER);
        return ApiResponse.ok(deliveryService.runVerification(
            user, id, req != null ? req.overrideDiff() : null, req != null && Boolean.TRUE.equals(req.simulateFirstFailure())
        ));
    }

    @PostMapping("/incidents/{id}/safety")
    public ApiResponse<IncidentDetailDto> analyzeIncidentSafety(
        @PathVariable UUID id,
        @RequestBody(required = false) SafetyAnalyzeRequest req,
        Authentication auth
    ) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ENGINEER);
        return ApiResponse.ok(deliveryService.runSafetyAnalysis(
            user, id,
            req != null ? req.migrationSql() : null,
            req != null ? req.beforeMetrics() : null,
            req != null ? req.afterMetrics() : null,
            req != null && Boolean.TRUE.equals(req.useSampleDemo())
        ));
    }

    @PostMapping("/incidents/{id}/release-plan")
    public ApiResponse<IncidentDetailDto> prepareIncidentReleasePlan(@PathVariable UUID id, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ENGINEER);
        return ApiResponse.ok(deliveryService.prepareReleasePlan(user, id));
    }

    @PostMapping("/incidents/{id}/release/approve")
    public ApiResponse<IncidentDetailDto> approveIncidentRelease(
        @PathVariable UUID id,
        @RequestBody ReleaseApprovalRequest req,
        Authentication auth
    ) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.REVIEWER);
        return ApiResponse.ok(deliveryService.decideReleaseApproval(user, id, Boolean.TRUE.equals(req.approved()), req.comment()));
    }

    @PostMapping("/incidents/{id}/release/execute")
    public ApiResponse<IncidentDetailDto> executeIncidentRelease(
        @PathVariable UUID id,
        @RequestBody(required = false) ReleaseExecuteRequest req,
        Authentication auth
    ) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ADMIN);
        return ApiResponse.ok(deliveryService.executeRelease(user, id, req != null ? req.environment() : "STAGING"));
    }

    @GetMapping("/operations/dlq")
    @PreAuthorize("hasAnyRole('OWNER','ADMIN')")
    @Transactional(readOnly = true)
    public ApiResponse<List<Map<String, Object>>> listDeadLetterEvents(Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ADMIN);
        List<Map<String, Object>> items = dlqRepository.findTop100ByOrderByCreatedAtDesc().stream()
            .map(d -> Map.<String, Object>of(
                "id", d.getId(),
                "topic", d.getTopic(),
                "aggregateKey", d.getAggregateKey(),
                "failureReason", d.getFailureReason(),
                "retryCount", d.getRetryCount(),
                "replayedAt", d.getReplayedAt() != null ? d.getReplayedAt().toString() : "",
                "createdAt", d.getCreatedAt().toString()
            ))
            .toList();
        return ApiResponse.ok(items);
    }

    @PostMapping("/operations/dlq/{id}/replay")
    @PreAuthorize("hasAnyRole('OWNER','ADMIN')")
    public ApiResponse<Map<String, Object>> replayDeadLetter(@PathVariable UUID id, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ADMIN);
        OutboxEventEntity replayed = outboxRelayService.replayDeadLetter(id);
        auditService.record(
            user.organizationId(), "USER", user.userId().toString(),
            "DLQ_EVENT_REPLAY", "DEAD_LETTER_EVENT", id.toString(),
            "SUCCESS", Map.of("newOutboxId", replayed.getId().toString(), "topic", replayed.getTopic()),
            ApiResponse.currentTraceId()
        );
        return ApiResponse.ok(Map.of(
            "replayedOutboxId", replayed.getId(),
            "topic", replayed.getTopic(),
            "status", replayed.getStatus()
        ));
    }
}
