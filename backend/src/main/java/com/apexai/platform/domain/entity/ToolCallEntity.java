package com.apexai.platform.domain.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "tool_calls")
public class ToolCallEntity {

    @Id
    private UUID id = UUID.randomUUID();

    @Column(name = "execution_id", nullable = false)
    private UUID executionId;

    @Column(name = "task_id")
    private UUID taskId;

    @Column(name = "agent_id")
    private UUID agentId;

    @Column(name = "agent_code", length = 64)
    private String agentCode;

    @Column(name = "tool_name", nullable = false, length = 128)
    private String toolName;

    @Column(name = "mcp_server", length = 128)
    private String mcpServer;

    @Column(name = "arguments_redacted_json", columnDefinition = "TEXT")
    private String argumentsRedactedJson;

    @Column(name = "result_redacted_json", columnDefinition = "TEXT")
    private String resultRedactedJson;

    @Column(nullable = false, length = 32)
    private String status;

    @Column(name = "is_idempotent", nullable = false)
    private boolean idempotent = true;

    @Column(name = "idempotency_key", length = 160)
    private String idempotencyKey;

    @Column(name = "duration_ms")
    private Long durationMs;

    @Column(name = "error_message", columnDefinition = "TEXT")
    private String errorMessage;

    @Column(name = "span_id", length = 64)
    private String spanId;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getExecutionId() { return executionId; }
    public void setExecutionId(UUID executionId) { this.executionId = executionId; }
    public UUID getTaskId() { return taskId; }
    public void setTaskId(UUID taskId) { this.taskId = taskId; }
    public UUID getAgentId() { return agentId; }
    public void setAgentId(UUID agentId) { this.agentId = agentId; }
    public String getAgentCode() { return agentCode; }
    public void setAgentCode(String agentCode) { this.agentCode = agentCode; }
    public String getToolName() { return toolName; }
    public void setToolName(String toolName) { this.toolName = toolName; }
    public String getMcpServer() { return mcpServer; }
    public void setMcpServer(String mcpServer) { this.mcpServer = mcpServer; }
    public String getArgumentsRedactedJson() { return argumentsRedactedJson; }
    public void setArgumentsRedactedJson(String argumentsRedactedJson) { this.argumentsRedactedJson = argumentsRedactedJson; }
    public String getResultRedactedJson() { return resultRedactedJson; }
    public void setResultRedactedJson(String resultRedactedJson) { this.resultRedactedJson = resultRedactedJson; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public boolean isIdempotent() { return idempotent; }
    public void setIdempotent(boolean idempotent) { this.idempotent = idempotent; }
    public String getIdempotencyKey() { return idempotencyKey; }
    public void setIdempotencyKey(String idempotencyKey) { this.idempotencyKey = idempotencyKey; }
    public Long getDurationMs() { return durationMs; }
    public void setDurationMs(Long durationMs) { this.durationMs = durationMs; }
    public String getErrorMessage() { return errorMessage; }
    public void setErrorMessage(String errorMessage) { this.errorMessage = errorMessage; }
    public String getSpanId() { return spanId; }
    public void setSpanId(String spanId) { this.spanId = spanId; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
