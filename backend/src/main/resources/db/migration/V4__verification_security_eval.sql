-- V4: Test Executions, Security Findings, Evaluation Results & Human Approvals
CREATE TABLE test_executions (
    id                      UUID PRIMARY KEY,
    execution_id            UUID NOT NULL REFERENCES workflow_executions(id) ON DELETE CASCADE,
    task_id                 UUID REFERENCES workflow_tasks(id),
    repository_id           UUID REFERENCES repositories(id),
    commit_sha              VARCHAR(64),
    suite_type              VARCHAR(32) NOT NULL,
    sandbox_container_id    VARCHAR(128),
    command_executed        TEXT NOT NULL,
    status                  VARCHAR(32) NOT NULL,
    total_tests             INTEGER NOT NULL DEFAULT 0,
    passed_tests            INTEGER NOT NULL DEFAULT 0,
    failed_tests            INTEGER NOT NULL DEFAULT 0,
    skipped_tests           INTEGER NOT NULL DEFAULT 0,
    line_coverage_pct       DOUBLE PRECISION,
    branch_coverage_pct     DOUBLE PRECISION,
    duration_ms             BIGINT,
    report_json             TEXT,
    stdout_tail             TEXT,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_test_exec_workflow ON test_executions(execution_id, created_at DESC);

CREATE TABLE security_findings (
    id                  UUID PRIMARY KEY,
    execution_id        UUID NOT NULL REFERENCES workflow_executions(id) ON DELETE CASCADE,
    task_id             UUID REFERENCES workflow_tasks(id),
    repository_id       UUID REFERENCES repositories(id),
    scanner             VARCHAR(64) NOT NULL,
    rule_id             VARCHAR(128) NOT NULL,
    severity            VARCHAR(32) NOT NULL,
    category            VARCHAR(64) NOT NULL,
    file_path           VARCHAR(512),
    line_number         INTEGER,
    title               VARCHAR(255) NOT NULL,
    description         TEXT,
    remediation         TEXT,
    status              VARCHAR(32) NOT NULL DEFAULT 'OPEN',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_security_exec_sev ON security_findings(execution_id, severity);

CREATE TABLE evaluation_results (
    id                  UUID PRIMARY KEY,
    execution_id        UUID NOT NULL REFERENCES workflow_executions(id) ON DELETE CASCADE,
    task_id             UUID REFERENCES workflow_tasks(id),
    dataset_name        VARCHAR(128) NOT NULL,
    evaluator_type      VARCHAR(32) NOT NULL,
    metric_name         VARCHAR(128) NOT NULL,
    score               DOUBLE PRECISION NOT NULL,
    threshold           DOUBLE PRECISION NOT NULL,
    passed              BOOLEAN NOT NULL,
    reasoning           TEXT,
    baseline_score      DOUBLE PRECISION,
    regression_detected BOOLEAN NOT NULL DEFAULT FALSE,
    latency_ms          BIGINT,
    cost_usd            NUMERIC(12,6),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_eval_execution ON evaluation_results(execution_id, created_at DESC);

CREATE TABLE approvals (
    id                          UUID PRIMARY KEY,
    organization_id             UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    execution_id                UUID NOT NULL REFERENCES workflow_executions(id) ON DELETE CASCADE,
    task_id                     UUID REFERENCES workflow_tasks(id),
    action_type                 VARCHAR(64) NOT NULL,
    risk_level                  VARCHAR(32) NOT NULL,
    status                      VARCHAR(32) NOT NULL DEFAULT 'PENDING',
    summary                     TEXT NOT NULL,
    diff_or_plan_payload_json   TEXT,
    requested_by_agent_code     VARCHAR(64),
    decided_by_user_id          UUID REFERENCES users(id),
    decision_comment            TEXT,
    expires_at                  TIMESTAMPTZ NOT NULL,
    decided_at                  TIMESTAMPTZ,
    version                     BIGINT NOT NULL DEFAULT 0,
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_approvals_org_status ON approvals(organization_id, status, created_at DESC);
