-- Phase 20: Engineering Evidence Center table with 6 explicit honesty states + PostgreSQL RLS

CREATE TABLE IF NOT EXISTS evidence_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    execution_id UUID REFERENCES workflow_executions(id) ON DELETE SET NULL,
    category VARCHAR(64) NOT NULL,
    title VARCHAR(200) NOT NULL,
    status VARCHAR(32) NOT NULL CHECK (status IN ('PASSED', 'FAILED', 'NOT_EXECUTED', 'NOT_CONFIGURED', 'UNAVAILABLE', 'NEEDS_REVIEW')),
    summary TEXT NOT NULL,
    metrics_json TEXT NOT NULL DEFAULT '{}',
    artifact_ref VARCHAR(512),
    verified_by VARCHAR(160) NOT NULL DEFAULT 'system',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_evidence_org_created ON evidence_records(organization_id, created_at DESC);

ALTER TABLE evidence_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_evidence_records ON evidence_records;
CREATE POLICY tenant_isolation_evidence_records ON evidence_records USING (
    NULLIF(current_setting('apex.current_org_id', true), '') IS NULL
    OR organization_id = NULLIF(current_setting('apex.current_org_id', true), '')::uuid
);
