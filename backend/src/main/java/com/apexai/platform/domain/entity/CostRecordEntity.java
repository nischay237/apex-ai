package com.apexai.platform.domain.entity;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "cost_records")
public class CostRecordEntity {

    @Id
    private UUID id = UUID.randomUUID();

    @Column(name = "organization_id", nullable = false)
    private UUID organizationId;

    @Column(name = "project_id")
    private UUID projectId;

    @Column(name = "execution_id")
    private UUID executionId;

    @Column(name = "token_usage_id")
    private UUID tokenUsageId;

    @Column(name = "cost_category", nullable = false, length = 40)
    private String costCategory = "LLM_INFERENCE";

    @Column(name = "amount_usd", nullable = false, precision = 12, scale = 6)
    private BigDecimal amountUsd;

    @Column(nullable = false, length = 8)
    private String currency = "USD";

    @Column(name = "pricing_version", nullable = false, length = 32)
    private String pricingVersion = "2026-11";

    @Column(name = "recorded_at", nullable = false)
    private Instant recordedAt = Instant.now();

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getOrganizationId() { return organizationId; }
    public void setOrganizationId(UUID organizationId) { this.organizationId = organizationId; }
    public UUID getProjectId() { return projectId; }
    public void setProjectId(UUID projectId) { this.projectId = projectId; }
    public UUID getExecutionId() { return executionId; }
    public void setExecutionId(UUID executionId) { this.executionId = executionId; }
    public UUID getTokenUsageId() { return tokenUsageId; }
    public void setTokenUsageId(UUID tokenUsageId) { this.tokenUsageId = tokenUsageId; }
    public String getCostCategory() { return costCategory; }
    public void setCostCategory(String costCategory) { this.costCategory = costCategory; }
    public BigDecimal getAmountUsd() { return amountUsd; }
    public void setAmountUsd(BigDecimal amountUsd) { this.amountUsd = amountUsd; }
    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }
    public String getPricingVersion() { return pricingVersion; }
    public void setPricingVersion(String pricingVersion) { this.pricingVersion = pricingVersion; }
    public Instant getRecordedAt() { return recordedAt; }
    public void setRecordedAt(Instant recordedAt) { this.recordedAt = recordedAt; }
}
