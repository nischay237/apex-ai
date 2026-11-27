package com.apexai.platform.service;

import com.apexai.platform.common.*;
import com.apexai.platform.config.AiEngineClient;
import com.apexai.platform.config.CurrentUser;
import com.apexai.platform.config.JwtService;
import com.apexai.platform.domain.entity.*;
import com.apexai.platform.domain.repo.*;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;

@Service
public class PlatformWorkflowService {

    private final WorkflowRepository workflowRepository;
    private final WorkflowExecutionRepository executionRepository;
    private final WorkflowTaskRepository taskRepository;
    private final AgentMessageRepository messageRepository;
    private final ToolCallRepository toolCallRepository;
    private final TestExecutionRepository testRepository;
    private final SecurityFindingRepository securityRepository;
    private final EvaluationResultRepository evaluationRepository;
    private final ApprovalRepository approvalRepository;
    private final DeploymentRecordRepository deploymentRepository;
    private final IncidentRepository incidentRepository;
    private final TokenUsageRepository tokenUsageRepository;
    private final CostRecordRepository costRecordRepository;
    private final OutboxEventRepository outboxRepository;
    private final ProcessedEventRepository processedEventRepository;
    private final RepositoryJpaRepository repositoryJpaRepository;
    private final AiEngineClient aiEngineClient;
    private final ExecutionStreamService streamService;
    private final AuditService auditService;
    private final SecretRedactor secretRedactor;
    private final JwtService jwtService;
    private final ObjectMapper objectMapper;

    public PlatformWorkflowService(
        WorkflowRepository workflowRepository,
        WorkflowExecutionRepository executionRepository,
        WorkflowTaskRepository taskRepository,
        AgentMessageRepository messageRepository,
        ToolCallRepository toolCallRepository,
        TestExecutionRepository testRepository,
        SecurityFindingRepository securityRepository,
        EvaluationResultRepository evaluationRepository,
        ApprovalRepository approvalRepository,
        DeploymentRecordRepository deploymentRepository,
        IncidentRepository incidentRepository,
        TokenUsageRepository tokenUsageRepository,
        CostRecordRepository costRecordRepository,
        OutboxEventRepository outboxRepository,
        ProcessedEventRepository processedEventRepository,
        RepositoryJpaRepository repositoryJpaRepository,
        AiEngineClient aiEngineClient,
        ExecutionStreamService streamService,
        AuditService auditService,
        SecretRedactor secretRedactor,
        JwtService jwtService,
        ObjectMapper objectMapper
    ) {
        this.workflowRepository = workflowRepository;
        this.executionRepository = executionRepository;
        this.taskRepository = taskRepository;
        this.messageRepository = messageRepository;
        this.toolCallRepository = toolCallRepository;
        this.testRepository = testRepository;
        this.securityRepository = securityRepository;
        this.evaluationRepository = evaluationRepository;
        this.approvalRepository = approvalRepository;
        this.deploymentRepository = deploymentRepository;
        this.incidentRepository = incidentRepository;
        this.tokenUsageRepository = tokenUsageRepository;
        this.costRecordRepository = costRecordRepository;
        this.outboxRepository = outboxRepository;
        this.processedEventRepository = processedEventRepository;
        this.repositoryJpaRepository = repositoryJpaRepository;
        this.aiEngineClient = aiEngineClient;
        this.streamService = streamService;
        this.auditService = auditService;
        this.secretRedactor = secretRedactor;
        this.jwtService = jwtService;
        this.objectMapper = objectMapper;
    }

    @Transactional
    public WorkflowExecutionEntity startExecution(
        CurrentUser user,
        UUID workflowId,
        UUID repositoryId,
        String userRequest,
        String idempotencyKey,
        BigDecimal budgetUsd,
        Integer tokenBudget
    ) {
        jwtService.requireRole(user, OrgRole.ENGINEER);

        String effectiveKey = (idempotencyKey == null || idempotencyKey.isBlank())
            ? "exec-" + UUID.randomUUID()
            : idempotencyKey.trim();

        Optional<WorkflowExecutionEntity> existing =
            executionRepository.findByOrganizationIdAndIdempotencyKey(user.organizationId(), effectiveKey);
        if (existing.isPresent()) {
            return existing.get();
        }

        WorkflowEntity workflow = workflowRepository.findByIdAndOrganizationId(workflowId, user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Workflow not found"));

        String repoFullName = null;
        if (repositoryId != null) {
            RepositoryEntity repo = repositoryJpaRepository.findByIdAndOrganizationId(repositoryId, user.organizationId())
                .orElseThrow(() -> new ApiExceptions.NotFoundException("Repository not found"));
            repoFullName = repo.getFullName();
        }

        WorkflowExecutionEntity exec = new WorkflowExecutionEntity();
        exec.setWorkflowId(workflow.getId());
        exec.setProjectId(workflow.getProjectId());
        exec.setOrganizationId(user.organizationId());
        exec.setRepositoryId(repositoryId);
        exec.setTriggeredBy(user.userId());
        exec.setIdempotencyKey(effectiveKey);
        exec.setUserRequest(userRequest.trim());
        exec.setCurrentStage(WorkflowStage.REQUIREMENT_ANALYSIS);
        exec.setStatus(ExecutionStatus.RUNNING);
        exec.setLanggraphThreadId("apex-thread-" + exec.getId());
        exec.setTraceId(UUID.randomUUID().toString().replace("-", ""));
        exec.setBudgetUsd(budgetUsd != null ? budgetUsd : new BigDecimal("2.5000"));
        exec.setTokenBudget(tokenBudget != null ? tokenBudget : 150000);
        exec.setStartedAt(Instant.now());
        executionRepository.save(exec);

        Map<String, Object> commandPayload = new LinkedHashMap<>();
        commandPayload.put("execution_id", exec.getId().toString());
        commandPayload.put("organization_id", exec.getOrganizationId().toString());
        commandPayload.put("project_id", exec.getProjectId().toString());
        commandPayload.put("repository_id", repositoryId != null ? repositoryId.toString() : null);
        commandPayload.put("repository_full_name", repoFullName);
        commandPayload.put("thread_id", exec.getLanggraphThreadId());
        commandPayload.put("trace_id", exec.getTraceId());
        commandPayload.put("user_request", exec.getUserRequest());
        commandPayload.put("budget_usd", exec.getBudgetUsd().doubleValue());
        commandPayload.put("token_budget", exec.getTokenBudget());

        EventEnvelope envelope = EventEnvelope.v1(
            "WORKFLOW_EXECUTION_START",
            exec.getId().toString(),
            exec.getTraceId(),
            commandPayload
        );
        OutboxEventEntity outbox = new OutboxEventEntity();
        outbox.setTopic("apex.workflow.commands");
        outbox.setAggregateKey(exec.getId().toString());
        outbox.setSchemaVersion(envelope.schemaVersion());
        outbox.setTraceId(exec.getTraceId());
        outbox.setPayloadJson(writeJson(envelope));
        outboxRepository.save(outbox);

        auditService.record(
            user.organizationId(), "USER", user.userId().toString(),
            "WORKFLOW_EXECUTION_START", "WORKFLOW_EXECUTION", exec.getId().toString(),
            "SUCCESS", Map.of("workflowId", workflow.getId().toString(), "idempotencyKey", effectiveKey),
            exec.getTraceId()
        );

        aiEngineClient.postSignedAsync("/api/v1/workflows/execute", commandPayload, () ->
            streamService.publish(exec.getId(), "dispatched", Map.of("executionId", exec.getId().toString()))
        );
        return exec;
    }

    @Transactional
    public void ingestInternalEvent(Map<String, Object> event) {
        String eventId = asString(event.get("event_id"));
        String eventType = String.valueOf(event.get("event_type"));
        if (eventId != null && !eventId.isBlank()) {
            if (processedEventRepository.existsById(eventId)) {
                return; // Idempotent deduplication: duplicate delivery safely skipped
            }
            processedEventRepository.save(new ProcessedEventEntity(eventId, "control-plane-ingest", eventType));
        }

        UUID executionId = UUID.fromString(String.valueOf(event.get("execution_id")));
        WorkflowExecutionEntity exec = executionRepository.findById(executionId)
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Execution not found: " + executionId));

        exec.setUpdatedAt(Instant.now());

        switch (eventType) {
            case "STAGE_UPDATE" -> {
                if (event.get("stage") != null) {
                    exec.setCurrentStage(WorkflowStage.valueOf(String.valueOf(event.get("stage"))));
                }
                if (event.get("status") != null) {
                    exec.setStatus(ExecutionStatus.valueOf(String.valueOf(event.get("status"))));
                    if (exec.getStatus() == ExecutionStatus.SUCCEEDED || exec.getStatus() == ExecutionStatus.FAILED) {
                        exec.setCompletedAt(Instant.now());
                    }
                }
                if (event.get("checkpoint_id") != null) {
                    exec.setCheckpointId(String.valueOf(event.get("checkpoint_id")));
                }
                if (event.get("error_message") != null) {
                    exec.setErrorMessage(secretRedactor.redact(String.valueOf(event.get("error_message"))));
                }
                if (event.get("generated_diff") != null) {
                    exec.setGeneratedDiffJson(writeJson(event.get("generated_diff")));
                }
                executionRepository.save(exec);
            }
            case "TASK_RECORD" -> {
                String key = String.valueOf(event.getOrDefault("idempotency_key", UUID.randomUUID().toString()));
                WorkflowTaskEntity task = taskRepository.findByExecutionIdAndIdempotencyKey(executionId, key)
                    .orElseGet(WorkflowTaskEntity::new);
                task.setExecutionId(executionId);
                task.setIdempotencyKey(key);
                task.setStage(String.valueOf(event.getOrDefault("stage", exec.getCurrentStage().name())));
                task.setTitle(String.valueOf(event.getOrDefault("title", task.getStage())));
                task.setDescription(secretRedactor.redact(asString(event.get("description"))));
                task.setStatus(String.valueOf(event.getOrDefault("status", "SUCCEEDED")));
                task.setAttemptNumber(asInt(event.get("attempt_number"), 1));
                task.setOutputPayloadJson(secretRedactor.redact(writeJson(event.get("output_payload"))));
                task.setLatencyMs(asLong(event.get("latency_ms"), 0L));
                task.setCompletedAt(Instant.now());
                taskRepository.save(task);
            }
            case "AGENT_MESSAGE" -> {
                AgentMessageEntity msg = new AgentMessageEntity();
                msg.setExecutionId(executionId);
                msg.setAgentCode(asString(event.get("agent_code")));
                msg.setRole(String.valueOf(event.getOrDefault("role", "ASSISTANT")));
                msg.setContentRedacted(secretRedactor.redact(String.valueOf(event.getOrDefault("content", ""))));
                msg.setStructuredOutputJson(secretRedactor.redact(writeJson(event.get("structured_output"))));
                msg.setTokenCount(asInt(event.get("token_count"), 0));
                msg.setSpanId(asString(event.get("span_id")));
                messageRepository.save(msg);
            }
            case "TOOL_CALL" -> {
                ToolCallEntity tc = new ToolCallEntity();
                tc.setExecutionId(executionId);
                tc.setAgentCode(asString(event.get("agent_code")));
                tc.setToolName(String.valueOf(event.getOrDefault("tool_name", "unknown")));
                tc.setMcpServer(asString(event.get("mcp_server")));
                tc.setArgumentsRedactedJson(secretRedactor.redact(writeJson(event.get("arguments"))));
                tc.setResultRedactedJson(secretRedactor.redact(writeJson(event.get("result"))));
                tc.setStatus(String.valueOf(event.getOrDefault("status", "SUCCEEDED")));
                tc.setIdempotent(Boolean.parseBoolean(String.valueOf(event.getOrDefault("is_idempotent", true))));
                tc.setIdempotencyKey(asString(event.get("idempotency_key")));
                tc.setDurationMs(asLong(event.get("duration_ms"), 0L));
                tc.setErrorMessage(secretRedactor.redact(asString(event.get("error_message"))));
                tc.setSpanId(asString(event.get("span_id")));
                toolCallRepository.save(tc);
            }
            case "TEST_EXECUTION" -> {
                TestExecutionEntity te = new TestExecutionEntity();
                te.setOrganizationId(exec.getOrganizationId());
                te.setExecutionId(executionId);
                te.setRepositoryId(exec.getRepositoryId());
                te.setCommitSha(asString(event.get("commit_sha")));
                te.setSuiteType(String.valueOf(event.getOrDefault("suite_type", "UNIT")));
                te.setSandboxContainerId(asString(event.get("sandbox_container_id")));
                te.setCommandExecuted(String.valueOf(event.getOrDefault("command_executed", "sandbox-test")));
                te.setStatus(String.valueOf(event.getOrDefault("status", "PASSED")));
                te.setTotalTests(asInt(event.get("total_tests"), 0));
                te.setPassedTests(asInt(event.get("passed_tests"), 0));
                te.setFailedTests(asInt(event.get("failed_tests"), 0));
                te.setSkippedTests(asInt(event.get("skipped_tests"), 0));
                te.setLineCoveragePct(asDouble(event.get("line_coverage_pct")));
                te.setBranchCoveragePct(asDouble(event.get("branch_coverage_pct")));
                te.setDurationMs(asLong(event.get("duration_ms"), 0L));
                te.setReportJson(secretRedactor.redact(writeJson(event.get("report"))));
                te.setStdoutTail(secretRedactor.redact(asString(event.get("stdout_tail"))));
                testRepository.save(te);
            }
            case "SECURITY_FINDING" -> {
                SecurityFindingEntity sf = new SecurityFindingEntity();
                sf.setOrganizationId(exec.getOrganizationId());
                sf.setExecutionId(executionId);
                sf.setRepositoryId(exec.getRepositoryId());
                sf.setScanner(String.valueOf(event.getOrDefault("scanner", "POLICY_ENGINE")));
                sf.setRuleId(String.valueOf(event.getOrDefault("rule_id", "APEX-SEC-001")));
                sf.setSeverity(String.valueOf(event.getOrDefault("severity", "LOW")));
                sf.setCategory(String.valueOf(event.getOrDefault("category", "STATIC_ANALYSIS")));
                sf.setFilePath(asString(event.get("file_path")));
                sf.setLineNumber(event.get("line_number") != null ? asInt(event.get("line_number"), 1) : null);
                sf.setTitle(String.valueOf(event.getOrDefault("title", "Security Finding")));
                sf.setDescription(secretRedactor.redact(asString(event.get("description"))));
                sf.setRemediation(asString(event.get("remediation")));
                sf.setStatus(String.valueOf(event.getOrDefault("status", "OPEN")));
                securityRepository.save(sf);
            }
            case "EVALUATION_RESULT" -> {
                EvaluationResultEntity er = new EvaluationResultEntity();
                er.setOrganizationId(exec.getOrganizationId());
                er.setExecutionId(executionId);
                er.setDatasetName(String.valueOf(event.getOrDefault("dataset_name", "apex-swe-v1")));
                er.setEvaluatorType(String.valueOf(event.getOrDefault("evaluator_type", "DETERMINISTIC")));
                er.setMetricName(String.valueOf(event.getOrDefault("metric_name", "task_completion")));
                er.setScore(asDoubleOrDefault(event.get("score"), 0.0));
                er.setThreshold(asDoubleOrDefault(event.get("threshold"), 0.8));
                er.setPassed(Boolean.parseBoolean(String.valueOf(event.getOrDefault("passed", false))));
                er.setReasoning(secretRedactor.redact(asString(event.get("reasoning"))));
                er.setBaselineScore(asDouble(event.get("baseline_score")));
                er.setRegressionDetected(Boolean.parseBoolean(String.valueOf(event.getOrDefault("regression_detected", false))));
                er.setLatencyMs(asLong(event.get("latency_ms"), 0L));
                er.setCostUsd(BigDecimal.valueOf(asDoubleOrDefault(event.get("cost_usd"), 0.0)));
                evaluationRepository.save(er);
            }
            case "APPROVAL_REQUEST" -> {
                ApprovalEntity approval = new ApprovalEntity();
                approval.setOrganizationId(exec.getOrganizationId());
                approval.setExecutionId(executionId);
                approval.setActionType(String.valueOf(event.getOrDefault("action_type", "CREATE_PR")));
                approval.setRiskLevel(String.valueOf(event.getOrDefault("risk_level", "MEDIUM")));
                approval.setStatus("PENDING");
                approval.setSummary(secretRedactor.redact(String.valueOf(event.getOrDefault("summary", "Human approval requested"))));
                approval.setDiffOrPlanPayloadJson(secretRedactor.redact(writeJson(event.get("payload"))));
                approval.setRequestedByAgentCode(String.valueOf(event.getOrDefault("agent_code", "orchestrator")));
                approvalRepository.save(approval);

                exec.setStatus(ExecutionStatus.AWAITING_APPROVAL);
                exec.setCurrentStage(WorkflowStage.HUMAN_APPROVAL);
                executionRepository.save(exec);

                auditService.record(
                    exec.getOrganizationId(), "AGENT", approval.getRequestedByAgentCode(),
                    "APPROVAL_REQUESTED", "APPROVAL", approval.getId().toString(),
                    "SUCCESS", Map.of("actionType", approval.getActionType(), "executionId", executionId.toString()),
                    exec.getTraceId()
                );
            }
            case "TOKEN_USAGE" -> {
                int prompt = asInt(event.get("prompt_tokens"), 0);
                int completion = asInt(event.get("completion_tokens"), 0);
                int cached = asInt(event.get("cached_tokens"), 0);
                int total = asInt(event.get("total_tokens"), prompt + completion);
                BigDecimal costUsd = BigDecimal.valueOf(asDoubleOrDefault(event.get("cost_usd"), 0.0));

                TokenUsageEntity tu = new TokenUsageEntity();
                tu.setOrganizationId(exec.getOrganizationId());
                tu.setProjectId(exec.getProjectId());
                tu.setExecutionId(executionId);
                tu.setAgentCode(asString(event.get("agent_code")));
                tu.setModelProvider(String.valueOf(event.getOrDefault("model_provider", "openai")));
                tu.setModelName(String.valueOf(event.getOrDefault("model_name", "gpt-4.1")));
                tu.setPromptTokens(prompt);
                tu.setCompletionTokens(completion);
                tu.setCachedTokens(cached);
                tu.setTotalTokens(total);
                tu.setLatencyMs(asLong(event.get("latency_ms"), 0L));
                tokenUsageRepository.save(tu);

                CostRecordEntity cr = new CostRecordEntity();
                cr.setOrganizationId(exec.getOrganizationId());
                cr.setProjectId(exec.getProjectId());
                cr.setExecutionId(executionId);
                cr.setTokenUsageId(tu.getId());
                cr.setAmountUsd(costUsd);
                costRecordRepository.save(cr);

                exec.setTokensUsed(exec.getTokensUsed() + total);
                exec.setSpentUsd(exec.getSpentUsd().add(costUsd));
                executionRepository.save(exec);
            }
            case "DEPLOYMENT_RECORD" -> {
                DeploymentRecordEntity dep = new DeploymentRecordEntity();
                dep.setOrganizationId(exec.getOrganizationId());
                dep.setProjectId(exec.getProjectId());
                dep.setExecutionId(executionId);
                if (event.get("approval_id") != null) {
                    dep.setApprovalId(UUID.fromString(String.valueOf(event.get("approval_id"))));
                }
                dep.setEnvironment(String.valueOf(event.getOrDefault("environment", "STAGING")));
                dep.setImageTag(String.valueOf(event.getOrDefault("image_tag", "apex-app:staging")));
                dep.setCommitSha(asString(event.get("commit_sha")));
                dep.setPrNumber(event.get("pr_number") != null ? asInt(event.get("pr_number"), 0) : null);
                dep.setPrUrl(asString(event.get("pr_url")));
                dep.setStatus(String.valueOf(event.getOrDefault("status", "HEALTHY")));
                dep.setHealthCheckUrl(asString(event.get("health_check_url")));
                dep.setHealthSummaryJson(writeJson(event.get("health_summary")));
                dep.setDeployedBy("devops-agent");
                dep.setCompletedAt(Instant.now());
                deploymentRepository.save(dep);
            }
            case "INCIDENT_RECORD" -> {
                IncidentEntity inc = new IncidentEntity();
                inc.setOrganizationId(exec.getOrganizationId());
                inc.setProjectId(exec.getProjectId());
                inc.setSeverity(String.valueOf(event.getOrDefault("severity", "SEV2")));
                inc.setStatus(String.valueOf(event.getOrDefault("status", "INVESTIGATING")));
                inc.setTitle(String.valueOf(event.getOrDefault("title", "Staging Health Anomaly")));
                inc.setDescription(secretRedactor.redact(asString(event.get("description"))));
                inc.setCorrelatedCommitSha(asString(event.get("correlated_commit_sha")));
                inc.setRootCauseHypothesis(secretRedactor.redact(asString(event.get("root_cause_hypothesis"))));
                inc.setMatchedRunbookRefsJson(writeJson(event.get("matched_runbook_refs")));
                inc.setRecommendedActionsJson(writeJson(event.get("recommended_actions")));
                incidentRepository.save(inc);
            }
            default -> {
                // Unknown event types are safely ignored after logging
            }
        }

        streamService.publish(executionId, eventType.toLowerCase(), event);
    }

    @Transactional
    public ApprovalEntity decideApproval(CurrentUser user, UUID approvalId, String decision, String comment) {
        ApprovalEntity approval = approvalRepository.findByIdAndOrganizationId(approvalId, user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Approval not found"));

        if (!"PENDING".equals(approval.getStatus())) {
            throw new ApiExceptions.ConflictException("Approval has already been decided: " + approval.getStatus());
        }
        if (approval.getExpiresAt().isBefore(Instant.now())) {
            approval.setStatus("EXPIRED");
            approvalRepository.save(approval);
            throw new ApiExceptions.ConflictException("Approval request has expired");
        }

        // Strict RBAC enforcement per consequential action type
        if ("DEPLOY_STAGING".equals(approval.getActionType()) || "EXECUTE_RECOVERY".equals(approval.getActionType())) {
            jwtService.requireRole(user, OrgRole.ADMIN);
        } else {
            jwtService.requireRole(user, OrgRole.REVIEWER);
        }

        String normalizedDecision = decision.trim().toUpperCase();
        if (!normalizedDecision.equals("APPROVED") && !normalizedDecision.equals("REJECTED")) {
            throw new ApiExceptions.BadRequestException("Decision must be APPROVED or REJECTED");
        }

        approval.setStatus(normalizedDecision);
        approval.setDecidedByUserId(user.userId());
        approval.setDecisionComment(comment);
        approval.setDecidedAt(Instant.now());
        approvalRepository.save(approval);

        WorkflowExecutionEntity exec = executionRepository.findById(approval.getExecutionId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Execution not found"));
        if ("APPROVED".equals(normalizedDecision)) {
            exec.setStatus(ExecutionStatus.RUNNING);
        } else {
            exec.setStatus(ExecutionStatus.FAILED);
            exec.setErrorCode("APPROVAL_REJECTED");
            exec.setErrorMessage("Rejected by " + user.email() + ": " + (comment == null ? "" : comment));
            exec.setCompletedAt(Instant.now());
        }
        exec.setUpdatedAt(Instant.now());
        executionRepository.save(exec);

        auditService.record(
            user.organizationId(), "USER", user.userId().toString(),
            "APPROVAL_" + normalizedDecision, "APPROVAL", approval.getId().toString(),
            "SUCCESS", Map.of("actionType", approval.getActionType(), "executionId", exec.getId().toString()),
            exec.getTraceId()
        );

        Map<String, Object> resumePayload = Map.of(
            "execution_id", exec.getId().toString(),
            "thread_id", exec.getLanggraphThreadId(),
            "approval_id", approval.getId().toString(),
            "action_type", approval.getActionType(),
            "decision", normalizedDecision,
            "decided_by", user.email(),
            "comment", comment == null ? "" : comment
        );
        aiEngineClient.postSignedAsync("/api/v1/workflows/" + exec.getId() + "/resume", resumePayload, null);
        streamService.publish(exec.getId(), "approval_decided", resumePayload);
        return approval;
    }

    @Transactional
    public WorkflowExecutionEntity cancelExecution(CurrentUser user, UUID executionId) {
        jwtService.requireRole(user, OrgRole.ENGINEER);
        WorkflowExecutionEntity exec = executionRepository.findByIdAndOrganizationId(executionId, user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Execution not found"));
        exec.setStatus(ExecutionStatus.CANCELLED);
        exec.setCompletedAt(Instant.now());
        exec.setUpdatedAt(Instant.now());
        executionRepository.save(exec);
        auditService.record(
            user.organizationId(), "USER", user.userId().toString(),
            "WORKFLOW_EXECUTION_CANCEL", "WORKFLOW_EXECUTION", exec.getId().toString(),
            "SUCCESS", Map.of(), exec.getTraceId()
        );
        streamService.publish(exec.getId(), "cancelled", Map.of("executionId", exec.getId().toString()));
        return exec;
    }

    private String writeJson(Object obj) {
        if (obj == null) return null;
        if (obj instanceof String s) return s;
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception e) {
            return "{}";
        }
    }

    private String asString(Object o) { return o == null ? null : String.valueOf(o); }
    private int asInt(Object o, int fallback) { return o == null ? fallback : Integer.parseInt(String.valueOf(o)); }
    private long asLong(Object o, long fallback) { return o == null ? fallback : Long.parseLong(String.valueOf(o)); }
    private Double asDouble(Object o) { return o == null ? null : Double.parseDouble(String.valueOf(o)); }
    private double asDoubleOrDefault(Object o, double d) { return o == null ? d : Double.parseDouble(String.valueOf(o)); }
}
