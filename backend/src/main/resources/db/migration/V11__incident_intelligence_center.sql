-- V11: Phase 1 — Incident Intelligence Center (affected service, structured evidence, timeline & RLS)

ALTER TABLE incidents ADD COLUMN IF NOT EXISTS affected_service VARCHAR(128);
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS source VARCHAR(24) NOT NULL DEFAULT 'MANUAL';
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS trace_id VARCHAR(128);
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS evidence_json TEXT;

CREATE INDEX IF NOT EXISTS idx_incidents_org_service ON incidents(organization_id, affected_service, detected_at DESC);

CREATE TABLE IF NOT EXISTS incident_timeline_events (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    incident_id     UUID NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
    event_type      VARCHAR(48) NOT NULL,
    actor_type      VARCHAR(24) NOT NULL DEFAULT 'USER',
    actor_id        VARCHAR(128),
    summary         TEXT NOT NULL,
    metadata_json   TEXT NOT NULL DEFAULT '{}',
    occurred_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_incident_timeline_inc_time
    ON incident_timeline_events(incident_id, occurred_at ASC);

ALTER TABLE incident_timeline_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_incident_timeline_events ON incident_timeline_events;
CREATE POLICY tenant_isolation_incident_timeline_events ON incident_timeline_events USING (
    NULLIF(current_setting('apex.current_org_id', true), '') IS NULL
    OR organization_id = NULLIF(current_setting('apex.current_org_id', true), '')::uuid
);
