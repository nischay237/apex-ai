package com.apexai.platform.service;

import com.apexai.platform.common.ApiExceptions;
import com.apexai.platform.common.ApiResponse;
import com.apexai.platform.common.SecretRedactor;
import com.apexai.platform.config.AiEngineClient;
import com.apexai.platform.config.CurrentUser;
import com.apexai.platform.domain.entity.DeploymentRecordEntity;
import com.apexai.platform.domain.entity.IncidentEntity;
import com.apexai.platform.domain.entity.IncidentTimelineEventEntity;
import com.apexai.platform.domain.repo.DeadLetterEventRepository;
import com.apexai.platform.domain.repo.DeploymentRecordRepository;
import com.apexai.platform.domain.repo.IncidentRepository;
import com.apexai.platform.domain.repo.IncidentTimelineEventRepository;
import com.apexai.platform.domain.repo.ProjectRepository;
import com.apexai.platform.dto.PlatformDtos.DeploymentDto;
import com.apexai.platform.dto.PlatformDtos.IncidentDetailDto;
import com.apexai.platform.dto.PlatformDtos.IncidentDto;
import com.apexai.platform.dto.PlatformDtos.IncidentTimelineEventDto;
import com.apexai.platform.mapper.PlatformDtoMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class IncidentService {

    private static final Set<String> VALID_SEVERITIES = Set.of("SEV1", "SEV2", "SEV3", "SEV4");
    private static final Set<String> VALID_STATUSES = Set.of("OPEN", "TRIAGED", "INVESTIGATING", "MITIGATED", "RESOLVED");
    private static final Set<String> VALID_SOURCES = Set.of("MANUAL", "API", "SAMPLE");

    private final IncidentRepository incidentRepository;
    private final IncidentTimelineEventRepository timelineRepository;
    private final ProjectRepository projectRepository;
    private final DeploymentRecordRepository deploymentRepository;
    private final DeadLetterEventRepository dlqRepository;
    private final AiEngineClient aiEngineClient;
    private final AuditService auditService;
    private final PlatformDtoMapper mapper;
    private final ObjectMapper objectMapper;
    private final SecretRedactor secretRedactor;

    public IncidentService(
        IncidentRepository incidentRepository,
        IncidentTimelineEventRepository timelineRepository,
        ProjectRepository projectRepository,
        DeploymentRecordRepository deploymentRepository,
        DeadLetterEventRepository dlqRepository,
        AiEngineClient aiEngineClient,
        AuditService auditService,
        PlatformDtoMapper mapper,
        ObjectMapper objectMapper,
        SecretRedactor secretRedactor
    ) {
        this.incidentRepository = incidentRepository;
        this.timelineRepository = timelineRepository;
        this.projectRepository = projectRepository;
        this.deploymentRepository = deploymentRepository;
        this.dlqRepository = dlqRepository;
        this.aiEngineClient = aiEngineClient;
        this.auditService = auditService;
        this.mapper = mapper;
        this.objectMapper = objectMapper;
        this.secretRedactor = secretRedactor;
    }

    @Transactional(readOnly = true)
    public List<IncidentDto> listIncidents(UUID organizationId, String status, String severity, String service) {
        String normStatus = normalizeOptional(status);
        String normSeverity = normalizeOptional(severity);
        String normService = service == null || service.isBlank() ? null : service.trim().toLowerCase(Locale.ROOT);

        return incidentRepository.findByOrganizationIdOrderByDetectedAtDesc(organizationId).stream()
            .filter(i -> normStatus == null || normStatus.equalsIgnoreCase(i.getStatus()))
            .filter(i -> normSeverity == null || normSeverity.equalsIgnoreCase(i.getSeverity()))
            .filter(i -> normService == null || (i.getAffectedService() != null
                && i.getAffectedService().toLowerCase(Locale.ROOT).contains(normService)))
            .map(mapper::toDto)
            .toList();
    }

    @Transactional(readOnly = true)
    public IncidentDetailDto getIncidentDetail(UUID organizationId, UUID incidentId) {
        IncidentEntity inc = incidentRepository.findByIdAndOrganizationId(incidentId, organizationId)
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Incident not found"));

        List<IncidentTimelineEventDto> timeline = timelineRepository
            .findByIncidentIdAndOrganizationIdOrderByOccurredAtAsc(inc.getId(), organizationId)
            .stream().map(mapper::toDto).toList();

        DeploymentDto linkedDeployment = null;
        if (inc.getDeploymentId() != null) {
            linkedDeployment = deploymentRepository
                .findByIdAndOrganizationId(inc.getDeploymentId(), organizationId)
                .map(mapper::toDto)
                .orElse(null);
        }

        long dlqBacklog = dlqRepository.countByReplayedAtIsNull();
        Map<String, Object> telemetry = new LinkedHashMap<>();
        telemetry.put("traceId", inc.getTraceId() != null ? inc.getTraceId() : ApiResponse.currentTraceId());
        telemetry.put("affectedService", inc.getAffectedService() != null ? inc.getAffectedService() : "unspecified");
        telemetry.put("source", inc.getSource());
        telemetry.put("controlPlaneDlqBacklog", dlqBacklog);
        telemetry.put("linkedDeploymentStatus", linkedDeployment != null ? linkedDeployment.status() : "NONE_LINKED");
        telemetry.put("prometheusStatus", "NOT_CONFIGURED");
        telemetry.put("distributedTracingStatus", inc.getTraceId() != null ? "CORRELATED" : "NOT_ATTACHED");

        return new IncidentDetailDto(mapper.toDto(inc), timeline, linkedDeployment, telemetry);
    }

    @Transactional
    public IncidentDto createIncident(
        CurrentUser user,
        UUID projectId,
        UUID deploymentId,
        String severity,
        String title,
        String description,
        String affectedService,
        String source,
        String traceId,
        Map<String, Object> evidence
    ) {
        projectRepository.findByIdAndOrganizationId(projectId, user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Project not found"));

        String normSeverity = validateAllowed(severity, VALID_SEVERITIES, "severity");
        String normSource = source == null || source.isBlank()
            ? "MANUAL"
            : validateAllowed(source, VALID_SOURCES, "source");

        String safeTitle = secretRedactor.redact(title.trim());
        String safeDescription = description == null ? null : secretRedactor.redact(description.trim());
        String safeService = affectedService == null || affectedService.isBlank() ? null : affectedService.trim();
        String effectiveTraceId = traceId == null || traceId.isBlank() ? ApiResponse.currentTraceId() : traceId.trim();

        IncidentEntity inc = new IncidentEntity();
        inc.setOrganizationId(user.organizationId());
        inc.setProjectId(projectId);
        inc.setDeploymentId(deploymentId);
        inc.setSeverity(normSeverity);
        inc.setStatus("OPEN");
        inc.setTitle(safeTitle);
        inc.setDescription(safeDescription);
        inc.setAffectedService(safeService);
        inc.setSource(normSource);
        inc.setTraceId(effectiveTraceId);
        if (evidence != null && !evidence.isEmpty()) {
            inc.setEvidenceJson(toRedactedJson(evidence));
        }
        incidentRepository.save(inc);

        recordTimelineEvent(
            user.organizationId(),
            inc.getId(),
            "DETECTED",
            "USER",
            user.email(),
            "Incident reported (" + normSeverity + (safeService != null ? " · " + safeService : "") + "): " + safeTitle,
            Map.of("source", normSource, "traceId", effectiveTraceId)
        );

        auditService.record(
            user.organizationId(), "USER", user.userId().toString(),
            "INCIDENT_REPORT", "INCIDENT", inc.getId().toString(),
            "SUCCESS",
            Map.of("severity", inc.getSeverity(), "title", inc.getTitle(), "source", normSource),
            ApiResponse.currentTraceId()
        );
        return mapper.toDto(inc);
    }

    @Transactional
    public IncidentDetailDto attachEvidence(
        CurrentUser user,
        UUID incidentId,
        String summary,
        String logSnippet,
        String metricSnapshot,
        String traceId,
        String nextStatus
    ) {
        IncidentEntity inc = incidentRepository.findByIdAndOrganizationId(incidentId, user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Incident not found"));

        Map<String, Object> merged = parseJsonMap(inc.getEvidenceJson());
        if (logSnippet != null && !logSnippet.isBlank()) {
            merged.put("logSnippet", secretRedactor.redact(logSnippet.trim()));
        }
        if (metricSnapshot != null && !metricSnapshot.isBlank()) {
            merged.put("metricSnapshot", secretRedactor.redact(metricSnapshot.trim()));
        }
        if (traceId != null && !traceId.isBlank()) {
            inc.setTraceId(traceId.trim());
            merged.put("traceId", traceId.trim());
        }
        merged.put("lastUpdatedBy", user.email());
        merged.put("lastUpdatedAt", Instant.now().toString());
        inc.setEvidenceJson(toRedactedJson(merged));

        String eventType = "EVIDENCE_ATTACHED";
        if (nextStatus != null && !nextStatus.isBlank()) {
            String validatedStatus = validateAllowed(nextStatus, VALID_STATUSES, "status");
            inc.setStatus(validatedStatus);
            if ("RESOLVED".equals(validatedStatus) && inc.getResolvedAt() == null) {
                inc.setResolvedAt(Instant.now());
            }
            eventType = "STATUS_" + validatedStatus;
        }
        inc.setUpdatedAt(Instant.now());
        incidentRepository.save(inc);

        String cleanSummary = summary != null && !summary.isBlank()
            ? secretRedactor.redact(summary.trim())
            : "Attached confirmed observability evidence";

        recordTimelineEvent(
            user.organizationId(), inc.getId(), eventType, "USER", user.email(), cleanSummary,
            Map.of("hasLogs", logSnippet != null && !logSnippet.isBlank(), "hasMetrics", metricSnapshot != null && !metricSnapshot.isBlank())
        );

        auditService.record(
            user.organizationId(), "USER", user.userId().toString(),
            "INCIDENT_EVIDENCE_ATTACHED", "INCIDENT", inc.getId().toString(),
            "SUCCESS", Map.of("eventType", eventType, "status", inc.getStatus()), ApiResponse.currentTraceId()
        );
        return getIncidentDetail(user.organizationId(), inc.getId());
    }

    @Transactional
    public IncidentDto triggerInvestigation(CurrentUser user, UUID incidentId) {
        IncidentEntity inc = incidentRepository.findByIdAndOrganizationId(incidentId, user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Incident not found"));

        boolean dispatched = aiEngineClient.postSigned("/api/v1/sre/investigate", Map.of(
            "incident_id", inc.getId().toString(),
            "organization_id", user.organizationId().toString(),
            "project_id", inc.getProjectId().toString(),
            "title", inc.getTitle(),
            "description", inc.getDescription() == null ? "" : inc.getDescription(),
            "affected_service", inc.getAffectedService() == null ? "" : inc.getAffectedService(),
            "severity", inc.getSeverity()
        ));

        inc.setStatus("INVESTIGATING");
        if (inc.getRootCauseHypothesis() == null) {
            inc.setRootCauseHypothesis(dispatched
                ? "SRE Agent investigation dispatched; correlating telemetry logs with recent deployment commit."
                : "SRE investigation queued; awaiting AI Execution Plane telemetry worker.");
        }
        inc.setUpdatedAt(Instant.now());
        IncidentEntity saved = incidentRepository.save(inc);

        recordTimelineEvent(
            user.organizationId(), inc.getId(), "INVESTIGATION_STARTED", "USER", user.email(),
            dispatched
                ? "Dispatched AI Root Cause Investigation to AI Execution Engine"
                : "Queued AI Root Cause Investigation (AI Engine offline — awaiting worker)",
            Map.of("dispatched", dispatched)
        );
        return mapper.toDto(saved);
    }

    @Transactional
    public IncidentDto resolveIncident(CurrentUser user, UUID incidentId) {
        IncidentEntity inc = incidentRepository.findByIdAndOrganizationId(incidentId, user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Incident not found"));

        inc.setStatus("RESOLVED");
        inc.setResolvedAt(Instant.now());
        inc.setUpdatedAt(Instant.now());
        incidentRepository.save(inc);

        recordTimelineEvent(
            user.organizationId(), inc.getId(), "RESOLVED", "USER", user.email(),
            "Incident marked RESOLVED by " + user.email(),
            Map.of("resolvedAt", inc.getResolvedAt().toString())
        );

        auditService.record(
            user.organizationId(), "USER", user.userId().toString(),
            "INCIDENT_RESOLVED", "INCIDENT", inc.getId().toString(),
            "SUCCESS", Map.of("title", inc.getTitle()), ApiResponse.currentTraceId()
        );
        return mapper.toDto(inc);
    }

    @Transactional
    public List<IncidentDto> seedSampleIncidents(CurrentUser user, UUID projectId) {
        projectRepository.findByIdAndOrganizationId(projectId, user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Project not found"));

        if (incidentRepository.existsByOrganizationIdAndSource(user.organizationId(), "SAMPLE")) {
            return listIncidents(user.organizationId(), null, null, null).stream()
                .filter(i -> "SAMPLE".equals(i.source()))
                .toList();
        }

        Instant now = Instant.now();
        IncidentEntity sample1 = saveSample(
            user.organizationId(), projectId, "SEV1", "OPEN",
            "[SAMPLE] JWT 401 spike on /api/v1/employees after SecurityConfig rollout",
            "Sample demonstration incident: 38% of authenticated API requests started returning HTTP 401 Unauthorized after key-rotation deployment.",
            "apex-control-plane", "trace-sample-jwt-401", "a9f4c21", now.minus(25, ChronoUnit.MINUTES),
            Map.of(
                "sampleData", true,
                "logSnippet", "WARN JwtAuthenticationProvider - Failed to validate JWT signature: kid=v2 not found in JWK set (rate=42/min)",
                "metricSnapshot", "http_server_requests_5xx_4xx_ratio=0.38, p95_latency_ms=84"
            ),
            "Sample alert ingested: 401 rate exceeded 5% threshold on apex-control-plane"
        );

        IncidentEntity sample2 = saveSample(
            user.organizationId(), projectId, "SEV2", "INVESTIGATING",
            "[SAMPLE] HikariCP connection pool exhaustion during workflow burst",
            "Sample demonstration incident: PostgreSQL connection acquisition wait time exceeded 3,000ms under concurrent execution callbacks.",
            "postgres-control-plane", "trace-sample-hikari-02", "d3b8e10", now.minus(52, ChronoUnit.MINUTES),
            Map.of(
                "sampleData", true,
                "logSnippet", "ERROR HikariPool-1 - Connection is not available, request timed out after 3001ms (active=20/20, pending=14)",
                "metricSnapshot", "hikaricp_connections_pending=14, p99_latency_ms=3410"
            ),
            "Sample alert ingested: HikariCP pending connections reached 14"
        );

        IncidentEntity sample3 = saveSample(
            user.organizationId(), projectId, "SEV3", "TRIAGED",
            "[SAMPLE] Kafka outbox relay lag increasing on workflow.events topic",
            "Sample demonstration incident: Outbox relay backlog rose above 120 undelivered rows with transient broker timeout retries.",
            "outbox-relay-worker", "trace-sample-outbox-03", null, now.minus(90, ChronoUnit.MINUTES),
            Map.of(
                "sampleData", true,
                "logSnippet", "WARN OutboxRelayService - Kafka broker timeout publishing topic=workflow.events (retry=3/5, backlog=128)",
                "metricSnapshot", "apex_outbox_pending_count=128, apex_outbox_dlq_backlog=2"
            ),
            "Sample alert ingested: Outbox pending count crossed 100"
        );

        auditService.record(
            user.organizationId(), "USER", user.userId().toString(),
            "INCIDENT_SAMPLES_SEEDED", "INCIDENT", projectId.toString(),
            "SUCCESS", Map.of("count", 3), ApiResponse.currentTraceId()
        );

        return List.of(mapper.toDto(sample1), mapper.toDto(sample2), mapper.toDto(sample3));
    }

    private IncidentEntity saveSample(
        UUID orgId, UUID projectId, String severity, String status, String title, String description,
        String service, String traceId, String commitSha, Instant detectedAt,
        Map<String, Object> evidence, String timelineSummary
    ) {
        IncidentEntity inc = new IncidentEntity();
        inc.setOrganizationId(orgId);
        inc.setProjectId(projectId);
        inc.setSeverity(severity);
        inc.setStatus(status);
        inc.setTitle(title);
        inc.setDescription(description);
        inc.setAffectedService(service);
        inc.setSource("SAMPLE");
        inc.setTraceId(traceId);
        inc.setCorrelatedCommitSha(commitSha);
        inc.setEvidenceJson(toRedactedJson(evidence));
        inc.setDetectedAt(detectedAt);
        inc.setCreatedAt(detectedAt);
        inc.setUpdatedAt(detectedAt);
        incidentRepository.save(inc);

        IncidentTimelineEventEntity ev = new IncidentTimelineEventEntity();
        ev.setOrganizationId(orgId);
        ev.setIncidentId(inc.getId());
        ev.setEventType("DETECTED");
        ev.setActorType("SYSTEM");
        ev.setActorId("sample-seeder");
        ev.setSummary(timelineSummary);
        ev.setMetadataJson(toRedactedJson(Map.of("sampleData", true, "service", service)));
        ev.setOccurredAt(detectedAt);
        timelineRepository.save(ev);
        return inc;
    }

    private void recordTimelineEvent(
        UUID orgId, UUID incidentId, String eventType, String actorType, String actorId,
        String summary, Map<String, Object> metadata
    ) {
        IncidentTimelineEventEntity ev = new IncidentTimelineEventEntity();
        ev.setOrganizationId(orgId);
        ev.setIncidentId(incidentId);
        ev.setEventType(eventType);
        ev.setActorType(actorType);
        ev.setActorId(actorId);
        ev.setSummary(summary);
        ev.setMetadataJson(toRedactedJson(metadata));
        timelineRepository.save(ev);
    }

    private String validateAllowed(String raw, Set<String> allowed, String fieldName) {
        if (raw == null || raw.isBlank()) {
            throw new ApiExceptions.BadRequestException(fieldName + " is required");
        }
        String norm = raw.trim().toUpperCase(Locale.ROOT);
        if (!allowed.contains(norm)) {
            throw new ApiExceptions.BadRequestException("Unsupported " + fieldName + ": " + raw + ". Allowed: " + allowed);
        }
        return norm;
    }

    private String normalizeOptional(String raw) {
        return raw == null || raw.isBlank() ? null : raw.trim().toUpperCase(Locale.ROOT);
    }

    private String toRedactedJson(Map<String, Object> data) {
        try {
            return secretRedactor.redact(objectMapper.writeValueAsString(data));
        } catch (Exception ex) {
            return "{}";
        }
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> parseJsonMap(String json) {
        if (json == null || json.isBlank()) {
            return new LinkedHashMap<>();
        }
        try {
            return new LinkedHashMap<>(objectMapper.readValue(json, Map.class));
        } catch (Exception ex) {
            return new LinkedHashMap<>();
        }
    }
}
