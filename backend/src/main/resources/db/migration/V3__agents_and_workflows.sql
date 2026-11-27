-- V3: Agents, Prompt-Versioned Agent Configurations, Workflows, Executions, Tasks, Messages, Tool Calls & Outbox
CREATE TABLE agents (
    id                  UUID PRIMARY KEY,
    organization_id     UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    code                VARCHAR(64) NOT NULL,
    name                VARCHAR(160) NOT NULL,
    department          VARCHAR(64) NOT NULL,
    description         TEXT,
    status              VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organization_id, code)
);

CREATE TABLE agent_configurations (
    id                  UUID PRIMARY KEY,
    agent_id            UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
    version             INTEGER NOT NULL,
    model_provider      VARCHAR(64) NOT NULL DEFAULT 'openai',
    model_name          VARCHAR(128) NOT NULL DEFAULT 'gpt-4.1',
    temperature         DOUBLE PRECISION NOT NULL DEFAULT 0.1,
    max_tokens          INTEGER NOT NULL DEFAULT 4096,
    max_tool_calls      INTEGER NOT NULL DEFAULT 25,
    max_iterations      INTEGER NOT NULL DEFAULT 12,
    timeout_seconds     INTEGER NOT NULL DEFAULT 180,
    system_prompt       TEXT NOT NULL,
    prompt_hash         VARCHAR(64) NOT NULL,
    allowed_tools_json  TEXT NOT NULL DEFAULT '[]',
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_by          UUID REFERENCES users(id),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (agent_id, version)
);
CREATE INDEX idx_agent_configs_active ON agent_configurations(agent_id, is_active);

CREATE TABLE workflows (
    id                      UUID PRIMARY KEY,
    project_id              UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    organization_id         UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name                    VARCHAR(160) NOT NULL,
    description             TEXT,
    version                 INTEGER NOT NULL DEFAULT 1,
    definition_graph_json   TEXT NOT NULL,
    trigger_type            VARCHAR(32) NOT NULL DEFAULT 'MANUAL',
    is_active               BOOLEAN NOT NULL DEFAULT TRUE,
    created_by              UUID REFERENCES users(id),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_workflows_project ON workflows(organization_id, project_id);

CREATE TABLE workflow_executions (
    id                  UUID PRIMARY KEY,
    workflow_id         UUID NOT NULL REFERENCES workflows(id),
    project_id          UUID NOT NULL REFERENCES projects(id),
    organization_id     UUID NOT NULL REFERENCES organizations(id),
    repository_id       UUID REFERENCES repositories(id),
    triggered_by        UUID REFERENCES users(id),
    idempotency_key     VARCHAR(128) NOT NULL,
    user_request        TEXT NOT NULL,
    current_stage       VARCHAR(64) NOT NULL,
    status              VARCHAR(32) NOT NULL,
    langgraph_thread_id VARCHAR(128) NOT NULL,
    checkpoint_id       VARCHAR(128),
    budget_usd          NUMERIC(12,4) NOT NULL DEFAULT 2.5000,
    spent_usd           NUMERIC(12,6) NOT NULL DEFAULT 0.000000,
    token_budget        INTEGER NOT NULL DEFAULT 150000,
    tokens_used         INTEGER NOT NULL DEFAULT 0,
    retry_count         INTEGER NOT NULL DEFAULT 0,
    trace_id            VARCHAR(64),
    generated_diff_json TEXT,
    started_at          TIMESTAMPTZ,
    completed_at        TIMESTAMPTZ,
    error_code          VARCHAR(64),
    error_message       TEXT,
    version             BIGINT NOT NULL DEFAULT 0,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organization_id, idempotency_key)
);
CREATE INDEX idx_executions_org_status ON workflow_executions(organization_id, status, created_at DESC);

CREATE TABLE workflow_tasks (
    id                  UUID PRIMARY KEY,
    execution_id        UUID NOT NULL REFERENCES workflow_executions(id) ON DELETE CASCADE,
    parent_task_id      UUID REFERENCES workflow_tasks(id),
    stage               VARCHAR(64) NOT NULL,
    agent_id            UUID REFERENCES agents(id),
    agent_config_id     UUID REFERENCES agent_configurations(id),
    title               VARCHAR(255) NOT NULL,
    description         TEXT,
    status              VARCHAR(32) NOT NULL,
    attempt_number      INTEGER NOT NULL DEFAULT 1,
    max_attempts        INTEGER NOT NULL DEFAULT 3,
    idempotency_key     VARCHAR(160) NOT NULL,
    input_payload_json  TEXT,
    output_payload_json TEXT,
    started_at          TIMESTAMPTZ,
    completed_at        TIMESTAMPTZ,
    latency_ms          BIGINT,
    error_message       TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (execution_id, idempotency_key)
);
CREATE INDEX idx_tasks_execution ON workflow_tasks(execution_id, created_at);

CREATE TABLE agent_messages (
    id                      UUID PRIMARY KEY,
    execution_id            UUID NOT NULL REFERENCES workflow_executions(id) ON DELETE CASCADE,
    task_id                 UUID REFERENCES workflow_tasks(id),
    agent_id                UUID REFERENCES agents(id),
    agent_code              VARCHAR(64),
    role                    VARCHAR(32) NOT NULL,
    content_redacted        TEXT NOT NULL,
    structured_output_json  TEXT,
    token_count             INTEGER NOT NULL DEFAULT 0,
    span_id                 VARCHAR(64),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_agent_messages_execution ON agent_messages(execution_id, created_at);

CREATE TABLE tool_calls (
    id                      UUID PRIMARY KEY,
    execution_id            UUID NOT NULL REFERENCES workflow_executions(id) ON DELETE CASCADE,
    task_id                 UUID REFERENCES workflow_tasks(id),
    agent_id                UUID REFERENCES agents(id),
    agent_code              VARCHAR(64),
    tool_name               VARCHAR(128) NOT NULL,
    mcp_server              VARCHAR(128),
    arguments_redacted_json TEXT,
    result_redacted_json    TEXT,
    status                  VARCHAR(32) NOT NULL,
    is_idempotent           BOOLEAN NOT NULL DEFAULT TRUE,
    idempotency_key         VARCHAR(160),
    duration_ms             BIGINT,
    error_message           TEXT,
    span_id                 VARCHAR(64),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_tool_calls_execution ON tool_calls(execution_id, created_at);

CREATE TABLE outbox_events (
    id                  UUID PRIMARY KEY,
    topic               VARCHAR(128) NOT NULL,
    aggregate_key       VARCHAR(128) NOT NULL,
    payload_json        TEXT NOT NULL,
    status              VARCHAR(32) NOT NULL DEFAULT 'PENDING',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    published_at        TIMESTAMPTZ
);
CREATE INDEX idx_outbox_pending ON outbox_events(status, created_at);
