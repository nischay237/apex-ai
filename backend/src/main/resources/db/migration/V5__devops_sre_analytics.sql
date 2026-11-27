-- V5: Deployments, SRE Incidents, Token Usage & Cost Ledger
CREATE TABLE deployment_records (
    id                          UUID PRIMARY KEY,
    organization_id             UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    project_id                  UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    execution_id                UUID REFERENCES workflow_executions(id),
    approval_id                 UUID REFERENCES approvals(id),
    environment                 VARCHAR(32) NOT NULL,
    image_tag                   VARCHAR(255) NOT NULL,
    commit_sha                  VARCHAR(64),
    pr_number                   INTEGER,
    pr_url                      VARCHAR(512),
    status                      VARCHAR(32) NOT NULL,
    rollback_of_deployment_id   UUID REFERENCES deployment_records(id),
    health_check_url            VARCHAR(512),
    health_summary_json         TEXT,
    deployed_by                 VARCHAR(128),
    started_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at                TIMESTAMPTZ,
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_deployments_project_env ON deployment_records(project_id, environment, created_at DESC);

CREATE TABLE incidents (
    id                          UUID PRIMARY KEY,
    organization_id             UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    project_id                  UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    deployment_id               UUID REFERENCES deployment_records(id),
    severity                    VARCHAR(16) NOT NULL,
    status                      VARCHAR(32) NOT NULL DEFAULT 'OPEN',
    title                       VARCHAR(255) NOT NULL,
    description                 TEXT,
    correlated_commit_sha       VARCHAR(64),
    root_cause_hypothesis       TEXT,
    matched_runbook_refs_json   TEXT,
    recommended_actions_json    TEXT,
    recovery_approval_id        UUID REFERENCES approvals(id),
    detected_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at                 TIMESTAMPTZ,
    version                     BIGINT NOT NULL DEFAULT 0,
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_incidents_org_status ON incidents(organization_id, status, severity, detected_at DESC);

CREATE TABLE token_usage (
    id                  UUID PRIMARY KEY,
    organization_id     UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    project_id          UUID REFERENCES projects(id),
    execution_id        UUID REFERENCES workflow_executions(id) ON DELETE CASCADE,
    task_id             UUID REFERENCES workflow_tasks(id),
    agent_code          VARCHAR(64),
    model_provider      VARCHAR(64) NOT NULL,
    model_name          VARCHAR(128) NOT NULL,
    prompt_tokens       INTEGER NOT NULL DEFAULT 0,
    completion_tokens   INTEGER NOT NULL DEFAULT 0,
    cached_tokens       INTEGER NOT NULL DEFAULT 0,
    total_tokens        INTEGER NOT NULL DEFAULT 0,
    latency_ms          BIGINT,
    recorded_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_token_usage_org ON token_usage(organization_id, recorded_at DESC);
CREATE INDEX idx_token_usage_exec ON token_usage(execution_id);

CREATE TABLE cost_records (
    id                  UUID PRIMARY KEY,
    organization_id     UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    project_id          UUID REFERENCES projects(id),
    execution_id        UUID REFERENCES workflow_executions(id) ON DELETE CASCADE,
    token_usage_id      UUID REFERENCES token_usage(id),
    cost_category       VARCHAR(40) NOT NULL DEFAULT 'LLM_INFERENCE',
    amount_usd          NUMERIC(12,6) NOT NULL,
    currency            VARCHAR(8) NOT NULL DEFAULT 'USD',
    pricing_version     VARCHAR(32) NOT NULL DEFAULT '2026-11',
    recorded_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_cost_records_org ON cost_records(organization_id, recorded_at DESC);
CREATE INDEX idx_cost_records_exec ON cost_records(execution_id);
