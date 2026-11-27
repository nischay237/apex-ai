-- Phase 2: Enterprise Authentication Hardening, Direct Multi-Tenant Columns, and PostgreSQL RLS

-- 1. Account lockout columns on users
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS failed_login_attempts INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ;

-- 2. Refresh token family tracking for replay / token theft detection
ALTER TABLE refresh_tokens
    ADD COLUMN IF NOT EXISTS token_family_id UUID NOT NULL DEFAULT gen_random_uuid();

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family ON refresh_tokens(token_family_id);

-- 3. Direct organization_id columns on verification & execution child tables (defense-in-depth multi-tenancy)
ALTER TABLE test_executions ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE security_findings ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE evaluation_results ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE workflow_tasks ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE agent_messages ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE tool_calls ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE;

-- Backfill existing rows from parent workflow_executions
UPDATE test_executions t SET organization_id = e.organization_id FROM workflow_executions e WHERE t.execution_id = e.id AND t.organization_id IS NULL;
UPDATE security_findings s SET organization_id = e.organization_id FROM workflow_executions e WHERE s.execution_id = e.id AND s.organization_id IS NULL;
UPDATE evaluation_results r SET organization_id = e.organization_id FROM workflow_executions e WHERE r.execution_id = e.id AND r.organization_id IS NULL;
UPDATE workflow_tasks w SET organization_id = e.organization_id FROM workflow_executions e WHERE w.execution_id = e.id AND w.organization_id IS NULL;
UPDATE agent_messages m SET organization_id = e.organization_id FROM workflow_executions e WHERE m.execution_id = e.id AND m.organization_id IS NULL;
UPDATE tool_calls c SET organization_id = e.organization_id FROM workflow_executions e WHERE c.execution_id = e.id AND c.organization_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_test_executions_org ON test_executions(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_findings_org ON security_findings(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_evaluation_results_org ON evaluation_results(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_workflow_tasks_org ON workflow_tasks(organization_id, created_at DESC);

-- 4. PostgreSQL Row-Level Security (RLS) defense-in-depth policies
-- Activated automatically when non-superuser app role sets `SET LOCAL apex.current_org_id = '<uuid>';`
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'projects',
        'repositories',
        'agents',
        'workflows',
        'workflow_executions',
        'approvals',
        'test_executions',
        'security_findings',
        'evaluation_results',
        'deployments',
        'incidents',
        'audit_events',
        'token_usage_records',
        'cost_records'
    ]
    LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
        EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_%I ON %I', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY tenant_isolation_%I ON %I USING (
                NULLIF(current_setting(''apex.current_org_id'', true), '''') IS NULL
                OR organization_id = NULLIF(current_setting(''apex.current_org_id'', true), '''')::uuid
            )',
            tbl, tbl
        );
    END LOOP;
END $$;
