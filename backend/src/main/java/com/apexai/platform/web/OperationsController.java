package com.apexai.platform.web;

import com.apexai.platform.common.ApiExceptions;
import com.apexai.platform.common.ApiResponse;
import com.apexai.platform.common.OrgRole;
import com.apexai.platform.common.PageResponse;
import com.apexai.platform.config.AiEngineClient;
import com.apexai.platform.config.CurrentUser;
import com.apexai.platform.config.JwtService;
import com.apexai.platform.domain.entity.ApprovalEntity;
import com.apexai.platform.domain.entity.DeadLetterEventEntity;
import com.apexai.platform.domain.entity.DeploymentRecordEntity;
import com.apexai.platform.domain.entity.IncidentEntity;
import com.apexai.platform.domain.entity.OutboxEventEntity;
import com.apexai.platform.domain.repo.ApprovalRepository;
import com.apexai.platform.domain.repo.DeadLetterEventRepository;
import com.apexai.platform.domain.repo.DeploymentRecordRepository;
import com.apexai.platform.domain.repo.IncidentRepository;
import com.apexai.platform.domain.repo.ProjectRepository;
import com.apexai.platform.dto.PlatformDtos.DeploymentDto;
import com.apexai.platform.dto.PlatformDtos.IncidentDto;
import com.apexai.platform.mapper.PlatformDtoMapper;
import com.apexai.platform.service.AuditService;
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
    private final IncidentRepository incidentRepository;
    private final ApprovalRepository approvalRepository;
    private final ProjectRepository projectRepository;
    private final AiEngineClient aiEngineClient;
    private final JwtService jwtService;
    private final AuditService auditService;
    private final PlatformDtoMapper mapper;
    private final DeadLetterEventRepository dlqRepository;
    private final OutboxRelayService outboxRelayService;

    public OperationsController(
        DeploymentRecordRepository deploymentRepository,
        IncidentRepository incidentRepository,
        ApprovalRepository approvalRepository,
        ProjectRepository projectRepository,
        AiEngineClient aiEngineClient,
        JwtService jwtService,
        AuditService auditService,
        PlatformDtoMapper mapper,
        DeadLetterEventRepository dlqRepository,
        OutboxRelayService outboxRelayService
    ) {
        this.deploymentRepository = deploymentRepository;
        this.incidentRepository = incidentRepository;
        this.approvalRepository = approvalRepository;
        this.projectRepository = projectRepository;
        this.aiEngineClient = aiEngineClient;
        this.jwtService = jwtService;
        this.auditService = auditService;
        this.mapper = mapper;
        this.dlqRepository = dlqRepository;
        this.outboxRelayService = outboxRelayService;
    }

    public record CreateIncidentRequest(
        @NotNull UUID projectId,
        UUID deploymentId,
        @NotBlank String severity,
        @NotBlank String title,
        String description
    ) {}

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
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "50") int size,
        Authentication auth
    ) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        List<IncidentDto> items = incidentRepository
            .findByOrganizationIdOrderByDetectedAtDesc(user.organizationId())
            .stream().map(mapper::toDto).toList();
        return ApiResponse.ok(PageResponse.ofList(items, page, size));
    }

    @PostMapping("/incidents")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public ApiResponse<IncidentDto> createIncident(@Valid @RequestBody CreateIncidentRequest req, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ENGINEER);
        projectRepository.findByIdAndOrganizationId(req.projectId(), user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Project not found"));

        IncidentEntity inc = new IncidentEntity();
        inc.setOrganizationId(user.organizationId());
        inc.setProjectId(req.projectId());
        inc.setDeploymentId(req.deploymentId());
        inc.setSeverity(req.severity().trim().toUpperCase());
        inc.setTitle(req.title().trim());
        inc.setDescription(req.description());
        inc.setStatus("OPEN");
        incidentRepository.save(inc);

        auditService.record(
            user.organizationId(), "USER", user.userId().toString(),
            "INCIDENT_REPORT", "INCIDENT", inc.getId().toString(),
            "SUCCESS", Map.of("severity", inc.getSeverity(), "title", inc.getTitle()), ApiResponse.currentTraceId()
        );
        return ApiResponse.ok(mapper.toDto(inc));
    }

    @PostMapping("/incidents/{id}/investigate")
    @Transactional
    public ApiResponse<IncidentDto> triggerSreInvestigation(@PathVariable UUID id, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ENGINEER);
        IncidentEntity inc = incidentRepository.findByIdAndOrganizationId(id, user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Incident not found"));

        boolean dispatched = aiEngineClient.postSigned("/api/v1/sre/investigate", Map.of(
            "incident_id", inc.getId().toString(),
            "organization_id", user.organizationId().toString(),
            "project_id", inc.getProjectId().toString(),
            "title", inc.getTitle(),
            "description", inc.getDescription() == null ? "" : inc.getDescription(),
            "severity", inc.getSeverity()
        ));

        inc.setStatus("INVESTIGATING");
        if (inc.getRootCauseHypothesis() == null) {
            inc.setRootCauseHypothesis(dispatched
                ? "SRE Agent investigation dispatched; correlating telemetry logs with recent deployment commit."
                : "SRE investigation queued; awaiting AI Execution Plane telemetry worker.");
        }
        inc.setUpdatedAt(Instant.now());
        return ApiResponse.ok(mapper.toDto(incidentRepository.save(inc)));
    }

    @PostMapping("/incidents/{id}/resolve")
    @Transactional
    public ApiResponse<IncidentDto> resolveIncident(@PathVariable UUID id, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ADMIN);
        IncidentEntity inc = incidentRepository.findByIdAndOrganizationId(id, user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Incident not found"));

        inc.setStatus("RESOLVED");
        inc.setResolvedAt(Instant.now());
        inc.setUpdatedAt(Instant.now());
        incidentRepository.save(inc);

        auditService.record(
            user.organizationId(), "USER", user.userId().toString(),
            "INCIDENT_RESOLVED", "INCIDENT", inc.getId().toString(),
            "SUCCESS", Map.of("title", inc.getTitle()), ApiResponse.currentTraceId()
        );
        return ApiResponse.ok(mapper.toDto(inc));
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
