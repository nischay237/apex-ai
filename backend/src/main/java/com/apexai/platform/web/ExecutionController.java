package com.apexai.platform.web;

import com.apexai.platform.common.ApiExceptions;
import com.apexai.platform.common.HmacSigner;
import com.apexai.platform.config.CurrentUser;
import com.apexai.platform.config.JwtService;
import com.apexai.platform.domain.entity.WorkflowExecutionEntity;
import com.apexai.platform.domain.repo.*;
import com.apexai.platform.service.ExecutionStreamService;
import com.apexai.platform.service.PlatformWorkflowService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.util.*;

@RestController
@RequestMapping("/api/v1")
public class ExecutionController {

    private final PlatformWorkflowService workflowService;
    private final WorkflowExecutionRepository executionRepository;
    private final WorkflowTaskRepository taskRepository;
    private final AgentMessageRepository messageRepository;
    private final ToolCallRepository toolCallRepository;
    private final TestExecutionRepository testRepository;
    private final SecurityFindingRepository securityRepository;
    private final EvaluationResultRepository evaluationRepository;
    private final ApprovalRepository approvalRepository;
    private final DeploymentRecordRepository deploymentRepository;
    private final TokenUsageRepository tokenUsageRepository;
    private final ExecutionStreamService streamService;
    private final JwtService jwtService;
    private final HmacSigner hmacSigner;
    private final ObjectMapper objectMapper;

    public ExecutionController(
        PlatformWorkflowService workflowService,
        WorkflowExecutionRepository executionRepository,
        WorkflowTaskRepository taskRepository,
        AgentMessageRepository messageRepository,
        ToolCallRepository toolCallRepository,
        TestExecutionRepository testRepository,
        SecurityFindingRepository securityRepository,
        EvaluationResultRepository evaluationRepository,
        ApprovalRepository approvalRepository,
        DeploymentRecordRepository deploymentRepository,
        TokenUsageRepository tokenUsageRepository,
        ExecutionStreamService streamService,
        JwtService jwtService,
        HmacSigner hmacSigner,
        ObjectMapper objectMapper
    ) {
        this.workflowService = workflowService;
        this.executionRepository = executionRepository;
        this.taskRepository = taskRepository;
        this.messageRepository = messageRepository;
        this.toolCallRepository = toolCallRepository;
        this.testRepository = testRepository;
        this.securityRepository = securityRepository;
        this.evaluationRepository = evaluationRepository;
        this.approvalRepository = approvalRepository;
        this.deploymentRepository = deploymentRepository;
        this.tokenUsageRepository = tokenUsageRepository;
        this.streamService = streamService;
        this.jwtService = jwtService;
        this.hmacSigner = hmacSigner;
        this.objectMapper = objectMapper;
    }

    public record StartExecutionRequest(
        @NotNull UUID workflowId,
        UUID repositoryId,
        @NotBlank String userRequest,
        String idempotencyKey,
        BigDecimal budgetUsd,
        Integer tokenBudget
    ) {}

    @GetMapping("/executions")
    public List<WorkflowExecutionEntity> list(Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        return executionRepository.findTop100ByOrganizationIdOrderByCreatedAtDesc(user.organizationId());
    }

    @PostMapping("/executions")
    @ResponseStatus(HttpStatus.CREATED)
    public WorkflowExecutionEntity start(
        @Valid @RequestBody StartExecutionRequest req,
        @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyHeader,
        Authentication auth
    ) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        String key = (req.idempotencyKey() != null && !req.idempotencyKey().isBlank())
            ? req.idempotencyKey() : idempotencyHeader;
        return workflowService.startExecution(
            user, req.workflowId(), req.repositoryId(), req.userRequest(),
            key, req.budgetUsd(), req.tokenBudget()
        );
    }

    @GetMapping("/executions/{id}")
    public Map<String, Object> detail(@PathVariable UUID id, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        WorkflowExecutionEntity exec = executionRepository.findByIdAndOrganizationId(id, user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Execution not found"));

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("execution", exec);
        result.put("tasks", taskRepository.findByExecutionIdOrderByCreatedAtAsc(id));
        result.put("messages", messageRepository.findByExecutionIdOrderByCreatedAtAsc(id));
        result.put("toolCalls", toolCallRepository.findByExecutionIdOrderByCreatedAtAsc(id));
        result.put("testExecutions", testRepository.findByExecutionIdOrderByCreatedAtDesc(id));
        result.put("securityFindings", securityRepository.findByExecutionIdOrderByCreatedAtDesc(id));
        result.put("evaluations", evaluationRepository.findByExecutionIdOrderByCreatedAtDesc(id));
        result.put("approvals", approvalRepository.findByExecutionIdOrderByCreatedAtDesc(id));
        result.put("deployments", deploymentRepository.findByExecutionIdOrderByCreatedAtDesc(id));
        result.put("tokenUsage", tokenUsageRepository.findByExecutionIdOrderByRecordedAtAsc(id));
        return result;
    }

    @GetMapping(value = "/executions/{id}/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter stream(@PathVariable UUID id, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        executionRepository.findByIdAndOrganizationId(id, user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Execution not found"));
        return streamService.subscribe(id);
    }

    @PostMapping("/executions/{id}/cancel")
    public WorkflowExecutionEntity cancel(@PathVariable UUID id, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        return workflowService.cancelExecution(user, id);
    }

    @PostMapping("/internal/events")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public Map<String, String> receiveInternalEvent(
        @RequestHeader(value = "X-Apex-Timestamp", required = false) String timestamp,
        @RequestHeader(value = "X-Apex-Signature", required = false) String signature,
        @RequestBody String rawBody
    ) {
        if (!hmacSigner.verify(timestamp, signature, rawBody)) {
            throw new ApiExceptions.UnauthorizedException("Invalid or expired internal HMAC signature");
        }
        try {
            Map<String, Object> payload = objectMapper.readValue(rawBody, new TypeReference<>() {});
            workflowService.ingestInternalEvent(payload);
            return Map.of("status", "accepted");
        } catch (ApiExceptions.ApiException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new ApiExceptions.BadRequestException("Malformed internal event payload: " + ex.getMessage());
        }
    }
}
