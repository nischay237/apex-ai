package com.apexai.platform.web;

import com.apexai.platform.common.ExecutionStatus;
import com.apexai.platform.config.CurrentUser;
import com.apexai.platform.config.JwtService;
import com.apexai.platform.domain.entity.*;
import com.apexai.platform.domain.repo.*;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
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
        JwtService jwtService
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
    }

    @GetMapping("/analytics/overview")
    public Map<String, Object> overview(Authentication auth) {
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

        List<EvaluationResultEntity> orgEvals = evaluationRepository.findTop200ByOrderByCreatedAtDesc().stream()
            .filter(e -> execIds.contains(e.getExecutionId()))
            .toList();
        double avgEvalScore = orgEvals.isEmpty() ? 0.0
            : orgEvals.stream().mapToDouble(EvaluationResultEntity::getScore).average().orElse(0.0);

        long blockingSecurityCount = securityRepository.findTop200ByOrderByCreatedAtDesc().stream()
            .filter(f -> execIds.contains(f.getExecutionId()))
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
        return resp;
    }

    @GetMapping("/analytics/costs")
    public Map<String, Object> costs(Authentication auth) {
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
        resp.put("recentTokenUsage", tokens.stream().limit(50).toList());
        resp.put("recentCostRecords", costs.stream().limit(50).toList());
        return resp;
    }

    @GetMapping("/analytics/traces")
    public List<Map<String, Object>> traces(Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        List<WorkflowExecutionEntity> executions =
            executionRepository.findTop100ByOrganizationIdOrderByCreatedAtDesc(user.organizationId());
        return executions.stream().map(exec -> {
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
    }

    @GetMapping("/audit-logs")
    public List<AuditEventEntity> auditLogs(Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        return auditRepository.findTop200ByOrganizationIdOrderByCreatedAtDesc(user.organizationId());
    }
}
