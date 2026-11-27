package com.apexai.platform.domain.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "agent_messages")
public class AgentMessageEntity {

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

    @Column(nullable = false, length = 32)
    private String role;

    @Column(name = "content_redacted", nullable = false, columnDefinition = "TEXT")
    private String contentRedacted;

    @Column(name = "structured_output_json", columnDefinition = "TEXT")
    private String structuredOutputJson;

    @Column(name = "token_count", nullable = false)
    private int tokenCount = 0;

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
    public String getRole() { return role; }
    public void setRole(String role) { this.role = role; }
    public String getContentRedacted() { return contentRedacted; }
    public void setContentRedacted(String contentRedacted) { this.contentRedacted = contentRedacted; }
    public String getStructuredOutputJson() { return structuredOutputJson; }
    public void setStructuredOutputJson(String structuredOutputJson) { this.structuredOutputJson = structuredOutputJson; }
    public int getTokenCount() { return tokenCount; }
    public void setTokenCount(int tokenCount) { this.tokenCount = tokenCount; }
    public String getSpanId() { return spanId; }
    public void setSpanId(String spanId) { this.spanId = spanId; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
