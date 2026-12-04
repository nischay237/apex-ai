-- V10: Production composite indexes for high-frequency multi-tenant & DLQ queries
CREATE INDEX IF NOT EXISTS idx_executions_org_project_created
    ON workflow_executions(organization_id, project_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_security_findings_status_sev
    ON security_findings(status, severity, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_deployments_org_env_created
    ON deployment_records(organization_id, environment, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_dlq_unreplayed
    ON dead_letter_events(created_at DESC)
    WHERE replayed_at IS NULL;
