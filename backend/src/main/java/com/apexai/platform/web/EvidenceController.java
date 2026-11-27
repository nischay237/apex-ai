package com.apexai.platform.web;

import com.apexai.platform.common.ApiExceptions;
import com.apexai.platform.common.ApiResponse;
import com.apexai.platform.common.OrgRole;
import com.apexai.platform.config.AiEngineClient;
import com.apexai.platform.config.ApexProperties;
import com.apexai.platform.config.CurrentUser;
import com.apexai.platform.config.JwtService;
import com.apexai.platform.domain.entity.*;
import com.apexai.platform.domain.repo.*;
import com.apexai.platform.service.AuditService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.*;

/**
 * Phase 20: Engineering Evidence Center API.
 * Strictly surfaces 6 honest verification states:
 *   PASSED, FAILED, NOT_EXECUTED, NOT_CONFIGURED, UNAVAILABLE, NEEDS_REVIEW
 * Never fabricates green checks when a subsystem or test run has not executed.
 */
@RestController
@RequestMapping("/api/v1/evidence")
public class EvidenceController {

    public static final Set<String> VALID_STATES = Set.of(
        "PASSED", "FAILED", "NOT_EXECUTED", "NOT_CONFIGURED", "UNAVAILABLE", "NEEDS_REVIEW"
    );

    private final EvidenceRecordRepository evidenceRepository;
    private final TestExecutionRepository testRepository;
    private final SecurityFindingRepository securityRepository;
    private final EvaluationResultRepository evaluationRepository;
    private final ApprovalRepository approvalRepository;
    private final DeadLetterEventRepository dlqRepository;
    private final AiEngineClient aiEngineClient;
    private final ApexProperties properties;
    private final JwtService jwtService;
    private final AuditService auditService;

    public EvidenceController(
        EvidenceRecordRepository evidenceRepository,
        TestExecutionRepository testRepository,
        SecurityFindingRepository securityRepository,
        EvaluationResultRepository evaluationRepository,
        ApprovalRepository approvalRepository,
        DeadLetterEventRepository dlqRepository,
        AiEngineClient aiEngineClient,
        ApexProperties properties,
        JwtService jwtService,
        AuditService auditService
    ) {
        this.evidenceRepository = evidenceRepository;
        this.testRepository = testRepository;
        this.securityRepository = securityRepository;
        this.evaluationRepository = evaluationRepository;
        this.approvalRepository = approvalRepository;
        this.dlqRepository = dlqRepository;
        this.aiEngineClient = aiEngineClient;
        this.properties = properties;
        this.jwtService = jwtService;
        this.auditService = auditService;
    }

    public record CreateEvidenceRequest(
        UUID executionId,
        @NotBlank String category,
        @NotBlank String title,
        @NotBlank String status,
        @NotBlank String summary,
        String metricsJson,
        String artifactRef
    ) {}

    public record EvidenceItemDto(
        String id,
        String category,
        String title,
        String status,
        String summary,
        String artifactRef,
        String verifiedBy,
        String timestamp
    ) {}

    @GetMapping
    @Transactional(readOnly = true)
    public ApiResponse<Map<String, Object>> summary(Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        return ApiResponse.ok(buildEvidencePack(user.organizationId()));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public ApiResponse<EvidenceItemDto> recordEvidence(@Valid @RequestBody CreateEvidenceRequest req, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.DEVELOPER);

        String normalizedStatus = req.status().trim().toUpperCase(Locale.ROOT);
        if (!VALID_STATES.contains(normalizedStatus)) {
            throw new ApiExceptions.BadRequestException(
                "Invalid evidence status '" + req.status() + "'. Must be one of: " + VALID_STATES
            );
        }

        EvidenceRecordEntity entity = new EvidenceRecordEntity();
        entity.setOrganizationId(user.organizationId());
        entity.setExecutionId(req.executionId());
        entity.setCategory(req.category().trim().toUpperCase(Locale.ROOT));
        entity.setTitle(req.title().trim());
        entity.setStatus(normalizedStatus);
        entity.setSummary(req.summary().trim());
        entity.setMetricsJson(req.metricsJson() != null && !req.metricsJson().isBlank() ? req.metricsJson() : "{}");
        entity.setArtifactRef(req.artifactRef());
        entity.setVerifiedBy(user.email());
        evidenceRepository.save(entity);

        auditService.record(
            user.organizationId(), "USER", user.userId().toString(),
            "EVIDENCE_RECORD_CREATE", "EVIDENCE", entity.getId().toString(),
            "SUCCESS", Map.of("category", entity.getCategory(), "status", normalizedStatus),
            ApiResponse.currentTraceId()
        );
        return ApiResponse.ok(toDto(entity));
    }

    @GetMapping("/export")
    @Transactional(readOnly = true)
    public ResponseEntity<Map<String, Object>> exportEvidencePack(Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        Map<String, Object> pack = buildEvidencePack(user.organizationId());
        return ResponseEntity.ok()
            .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"apex-ai-evidence-pack.json\"")
            .contentType(MediaType.APPLICATION_JSON)
            .body(pack);
    }

    private Map<String, Object> buildEvidencePack(UUID orgId) {
        List<TestExecutionEntity> tests = testRepository.findByOrganizationIdOrderByCreatedAtDesc(orgId);
        List<SecurityFindingEntity> findings = securityRepository.findByOrganizationIdOrderByCreatedAtDesc(orgId);
        List<EvaluationResultEntity> evals = evaluationRepository.findByOrganizationIdOrderByCreatedAtDesc(orgId);
        long pendingApprovals = approvalRepository.countByOrganizationIdAndStatus(orgId, "PENDING");
        long dlqCount = dlqRepository.count();
        boolean aiReachable = aiEngineClient.isHealthy();

        List<EvidenceItemDto> liveChecks = new ArrayList<>();
        String now = Instant.now().toString();

        // 1. Automated Test Verification
        if (tests.isEmpty()) {
            liveChecks.add(new EvidenceItemDto(
                "live-tests", "VERIFICATION", "Automated Test Execution Suite",
                "NOT_EXECUTED", "No test executions recorded yet for this organization.",
                "/api/v1/tests", "control-plane", now
            ));
        } else {
            long failedTests = tests.stream().filter(t -> !"PASSED".equalsIgnoreCase(t.getStatus())).count();
            liveChecks.add(new EvidenceItemDto(
                "live-tests", "VERIFICATION", "Automated Test Execution Suite",
                failedTests == 0 ? "PASSED" : "FAILED",
                tests.size() + " test run(s) recorded (" + failedTests + " failed).",
                "/api/v1/tests", "control-plane", now
            ));
        }

        // 2. Security & SAST Gate
        long blockingFindings = findings.stream()
            .filter(f -> "CRITICAL".equalsIgnoreCase(f.getSeverity()) || "BLOCKING".equalsIgnoreCase(f.getStatus()))
            .count();
        liveChecks.add(new EvidenceItemDto(
            "live-security", "SECURITY", "SAST, Secret Leakage & Prompt Injection Gate",
            findings.isEmpty() ? "NOT_EXECUTED" : (blockingFindings == 0 ? "PASSED" : "FAILED"),
            findings.isEmpty()
                ? "No repository security scans recorded yet for this organization."
                : findings.size() + " security finding(s) recorded (" + blockingFindings + " critical/blocking).",
            "/api/v1/security/findings", "control-plane", now
        ));

        // 3. AI Evaluation & Regression Gate
        if (evals.isEmpty()) {
            liveChecks.add(new EvidenceItemDto(
                "live-evals", "AI_EVALUATION", "Quality & Regression Evaluation Gate",
                "NOT_EXECUTED", "No AI evaluation runs recorded yet for this organization.",
                "/api/v1/evaluations", "control-plane", now
            ));
        } else {
            boolean allPassed = evals.stream().allMatch(EvaluationResultEntity::isPassed);
            double avg = evals.stream().mapToDouble(EvaluationResultEntity::getScore).average().orElse(0.0);
            liveChecks.add(new EvidenceItemDto(
                "live-evals", "AI_EVALUATION", "Quality & Regression Evaluation Gate",
                allPassed ? "PASSED" : "FAILED",
                String.format(Locale.US, "%d evaluation metric(s) recorded; average score=%.3f.", evals.size(), avg),
                "/api/v1/evaluations", "control-plane", now
            ));
        }

        // 4. Human-in-the-Loop Governance
        liveChecks.add(new EvidenceItemDto(
            "live-approvals", "GOVERNANCE", "Human Approval Queue",
            pendingApprovals > 0 ? "NEEDS_REVIEW" : "PASSED",
            pendingApprovals > 0
                ? pendingApprovals + " consequential action(s) awaiting human RBAC review."
                : "Zero unreviewed blocking approvals pending.",
            "/api/v1/approvals", "control-plane", now
        ));

        // 5. AI Execution Plane Connectivity & Resilience4j
        boolean aiUrlConfigured = properties.aiEngineUrl() != null && !properties.aiEngineUrl().isBlank();
        liveChecks.add(new EvidenceItemDto(
            "live-ai-engine", "INFRASTRUCTURE", "AI Execution Plane & Resilience4j Circuit Breaker",
            !aiUrlConfigured ? "NOT_CONFIGURED" : (aiReachable ? "PASSED" : "UNAVAILABLE"),
            !aiUrlConfigured
                ? "APEX_AI_ENGINE_URL is not configured in this environment."
                : (aiReachable ? "AI Execution Plane /health responded OK." : "AI Execution Plane unreachable; circuit breaker state=" + aiEngineClient.getCircuitBreakerState()),
            "/api/v1/health", "control-plane", now
        ));

        // 6. Kafka Distributed Event Bus & DLQ
        liveChecks.add(new EvidenceItemDto(
            "live-kafka-outbox", "DISTRIBUTED_EVENTS", "Transactional Outbox & Dead-Letter Queue",
            !properties.kafka().enabled() ? "NOT_CONFIGURED" : (dlqCount == 0 ? "PASSED" : "NEEDS_REVIEW"),
            !properties.kafka().enabled()
                ? "Kafka broker relay disabled (APEX_KAFKA_ENABLED=false); outbox persists locally."
                : "Kafka relay active; current DLQ depth=" + dlqCount + ".",
            "/api/v1/operations/dlq", "control-plane", now
        ));

        List<EvidenceItemDto> persisted = evidenceRepository
            .findTop100ByOrganizationIdOrderByCreatedAtDesc(orgId)
            .stream().map(this::toDto).toList();

        Map<String, Long> stateCounts = new LinkedHashMap<>();
        for (String st : List.of("PASSED", "FAILED", "NEEDS_REVIEW", "NOT_EXECUTED", "NOT_CONFIGURED", "UNAVAILABLE")) {
            long c1 = liveChecks.stream().filter(i -> st.equals(i.status())).count();
            long c2 = persisted.stream().filter(i -> st.equals(i.status())).count();
            stateCounts.put(st, c1 + c2);
        }

        Map<String, Object> pack = new LinkedHashMap<>();
        pack.put("generatedAt", now);
        pack.put("organizationId", orgId.toString());
        pack.put("stateCounts", stateCounts);
        pack.put("liveChecks", liveChecks);
        pack.put("recordedArtifacts", persisted);
        pack.put("resilience", aiEngineClient.resilienceSnapshot());
        return pack;
    }

    private EvidenceItemDto toDto(EvidenceRecordEntity e) {
        return new EvidenceItemDto(
            e.getId().toString(),
            e.getCategory(),
            e.getTitle(),
            e.getStatus(),
            e.getSummary(),
            e.getArtifactRef() != null ? e.getArtifactRef() : "",
            e.getVerifiedBy(),
            e.getCreatedAt().toString()
        );
    }
}
