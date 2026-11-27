package com.apexai.platform.web;

import com.apexai.platform.common.ApiResponse;
import com.apexai.platform.common.ExecutionStatus;
import com.apexai.platform.common.PageResponse;
import com.apexai.platform.config.CurrentUser;
import com.apexai.platform.config.JwtService;
import com.apexai.platform.domain.entity.*;
import com.apexai.platform.domain.repo.*;
import com.apexai.platform.dto.PlatformDtos.AuditEventDto;
import com.apexai.platform.mapper.PlatformDtoMapper;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.util.*;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/v1")
public class AnalyticsAuditController {

    private final WorkflowExecutionRepository executionRepository;
    private final ApprovalRepository approvalRepository;
    private final ProjectRepository projectRepository;
    private final RepositoryJpaRepository repoRepository;
    private final IncidentRepository incidentRepository;
    private final TokenUsageRepository tokenUsageRepository;
    private final CostRecordRepository costRecordRepository;
    private final EvaluationResultRepository evaluationRepository;
    private final SecurityFindingRepository securityRepository;
    private final AuditEventRepository auditRepository;
    private final JwtService jwtService;
    private final PlatformDtoMapper mapper;

    public AnalyticsAuditController(
        WorkflowExecutionRepository executionRepository,
        ApprovalRepository approvalRepository,
        ProjectRepository projectRepository,
        RepositoryJpaRepository repoRepository,
        IncidentRepository incidentRepository,
        TokenUsageRepository tokenUsageRepository,
        CostRecordRepository costRecordRepository,
        EvaluationResultRepository evaluationRepository,
        SecurityFindingRepository securityRepository,
        AuditEventRepository auditRepository,
        JwtService jwtService,
        PlatformDtoMapper mapper
    ) {
        this.executionRepository = executionRepository;
        this.approvalRepository = approvalRepository;
        this.projectRepository = projectRepository;
        this.repoRepository = repoRepository;
        this.incidentRepository = incidentRepository;
        this.tokenUsageRepository = tokenUsageRepository;
        this.costRecordRepository = costRecordRepository;
        this.evaluationRepository = evaluationRepository;
        this.securityRepository = securityRepository;
        this.auditRepository = auditRepository;
        this.jwtService = jwtService;
        this.mapper = mapper;
    }

    @GetMapping("/analytics/overview")
    @Transactional(readOnly = true)
    public ApiResponse<Map<String, Object>> overview(Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        UUID orgId = user.organizationId();

        List<WorkflowExecutionEntity> executions = executionRepository.findTop100ByOrganizationIdOrderByCreatedAtDesc(orgId);
        Set<UUID> execIds = executions.stream().map(WorkflowExecutionEntity::getId).collect(Collectors.toSet());
        List<CostRecordEntity> costs = costRecordRepository.findByOrganizationIdOrderByRecordedAtDesc(orgId);
        List<TokenUsageEntity> tokens = tokenUsageRepository.findByOrganizationIdOrderByRecordedAtDesc(orgId);

        BigDecimal totalCost = costs.stream()
            .map(CostRecordEntity::getAmountUsd)
            .reduce(BigDecimal.ZERO, BigDecimal::add);
        long totalTokens = tokens.stream().mapToLong(TokenUsageEntity::getTotalTokens).sum();

        List<EvaluationResultEntity> orgEvals = execIds.isEmpty()
            ? List.of()
            : evaluationRepository.findByExecutionIdInOrderByCreatedAtDesc(execIds);
        double avgEvalScore = orgEvals.isEmpty() ? 0.0
            : orgEvals.stream().mapToDouble(EvaluationResultEntity::getScore).average().orElse(0.0);

        long blockingSecurityCount = execIds.isEmpty() ? 0L : securityRepository.findByExecutionIdInOrderByCreatedAtDesc(execIds)
            .stream()
            .filter(f -> "CRITICAL".equalsIgnoreCase(f.getSeverity()) || "BLOCKING".equalsIgnoreCase(f.getStatus()))
            .count();

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("totalProjects", projectRepository.findByOrganizationIdOrderByCreatedAtDesc(orgId).size());
        resp.put("connectedRepositories", repoRepository.findByOrganizationIdOrderByCreatedAtDesc(orgId).size());
        resp.put("totalExecutions", executions.size());
        resp.put("runningExecutions", executionRepository.countByOrganizationIdAndStatus(orgId, ExecutionStatus.RUNNING));
        resp.put("awaitingApprovalCount", approvalRepository.countByOrganizationIdAndStatus(orgId, "PENDING"));
        resp.put("succeededExecutions", executionRepository.countByOrganizationIdAndStatus(orgId, ExecutionStatus.SUCCEEDED));
        resp.put("failedExecutions", executionRepository.countByOrganizationIdAndStatus(orgId, ExecutionStatus.FAILED));
        resp.put("openIncidents", incidentRepository.countByOrganizationIdAndStatus(orgId, "OPEN"));
        resp.put("totalTokensUsed", totalTokens);
        resp.put("totalSpentUsd", totalCost);
        resp.put("averageEvaluationScore", avgEvalScore);
        resp.put("blockingSecurityFindings", blockingSecurityCount);
        return ApiResponse.ok(resp);
    }

    @GetMapping("/analytics/costs")
    @Transactional(readOnly = true)
    public ApiResponse<Map<String, Object>> costs(Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        UUID orgId = user.organizationId();

        List<TokenUsageEntity> tokens = tokenUsageRepository.findByOrganizationIdOrderByRecordedAtDesc(orgId);
        List<CostRecordEntity> costs = costRecordRepository.findByOrganizationIdOrderByRecordedAtDesc(orgId);

        Map<String, Long> tokensByAgent = new LinkedHashMap<>();
        Map<String, Long> tokensByModel = new LinkedHashMap<>();
        for (TokenUsageEntity t : tokens) {
            String agent = t.getAgentCode() == null ? "orchestrator" : t.getAgentCode();
            tokensByAgent.merge(agent, (long) t.getTotalTokens(), Long::sum);
            tokensByModel.merge(t.getModelProvider() + "/" + t.getModelName(), (long) t.getTotalTokens(), Long::sum);
        }

        BigDecimal totalSpend = costs.stream().map(CostRecordEntity::getAmountUsd).reduce(BigDecimal.ZERO, BigDecimal::add);

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("totalSpentUsd", totalSpend);
        resp.put("tokensByAgent", tokensByAgent);
        resp.put("tokensByModel", tokensByModel);
        resp.put("recentTokenUsage", tokens.stream().limit(50).map(mapper::toDto).toList());
        resp.put("recentCostRecords", costs.stream().limit(50).map(mapper::toDto).toList());
        return ApiResponse.ok(resp);
    }

    @GetMapping("/analytics/traces")
    @Transactional(readOnly = true)
    public ApiResponse<PageResponse<Map<String, Object>>> traces(
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "50") int size,
        Authentication auth
    ) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        List<Map<String, Object>> traces = executionRepository
            .findTop100ByOrganizationIdOrderByCreatedAtDesc(user.organizationId())
            .stream().map(exec -> {
                Map<String, Object> trace = new LinkedHashMap<>();
                trace.put("executionId", exec.getId());
                trace.put("traceId", exec.getTraceId());
                trace.put("threadId", exec.getLanggraphThreadId());
                trace.put("userRequest", exec.getUserRequest());
                trace.put("currentStage", exec.getCurrentStage());
                trace.put("status", exec.getStatus());
                trace.put("tokensUsed", exec.getTokensUsed());
                trace.put("spentUsd", exec.getSpentUsd());
                trace.put("retryCount", exec.getRetryCount());
                trace.put("startedAt", exec.getStartedAt());
                trace.put("completedAt", exec.getCompletedAt());
                return trace;
            }).toList();
        return ApiResponse.ok(PageResponse.ofList(traces, page, size));
    }

    @GetMapping("/audit-logs")
    @Transactional(readOnly = true)
    public ApiResponse<PageResponse<AuditEventDto>> auditLogs(
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "50") int size,
        Authentication auth
    ) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        List<AuditEventDto> items = auditRepository
            .findTop200ByOrganizationIdOrderByCreatedAtDesc(user.organizationId())
            .stream().map(mapper::toDto).toList();
        return ApiResponse.ok(PageResponse.ofList(items, page, size));
    }
}
