-- V1: Extensions, Organizations, Users, RBAC Memberships, Refresh Tokens & Immutable Audit Log
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE organizations (
    id                  UUID PRIMARY KEY,
    name                VARCHAR(160) NOT NULL,
    slug                VARCHAR(120) NOT NULL UNIQUE,
    plan_tier           VARCHAR(40)  NOT NULL DEFAULT 'ENTERPRISE',
    monthly_budget_usd  NUMERIC(12,4) NOT NULL DEFAULT 250.0000,
    settings_json       TEXT NOT NULL DEFAULT '{}',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE users (
    id                  UUID PRIMARY KEY,
    email               VARCHAR(255) NOT NULL UNIQUE,
    password_hash       VARCHAR(255) NOT NULL,
    full_name           VARCHAR(160) NOT NULL,
    avatar_url          VARCHAR(512),
    status              VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
    last_login_at       TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE organization_members (
    id                  UUID PRIMARY KEY,
    organization_id     UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role                VARCHAR(32) NOT NULL CHECK (role IN ('OWNER','ADMIN','ENGINEER','REVIEWER','VIEWER')),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organization_id, user_id)
);

CREATE TABLE refresh_tokens (
    id                  UUID PRIMARY KEY,
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash          VARCHAR(128) NOT NULL UNIQUE,
    expires_at          TIMESTAMPTZ NOT NULL,
    revoked_at          TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_refresh_tokens_user_exp ON refresh_tokens(user_id, expires_at);

CREATE TABLE audit_events (
    id                      UUID PRIMARY KEY,
    organization_id         UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    actor_type              VARCHAR(32) NOT NULL CHECK (actor_type IN ('USER','AGENT','SYSTEM')),
    actor_id                VARCHAR(128) NOT NULL,
    action                  VARCHAR(128) NOT NULL,
    resource_type           VARCHAR(64) NOT NULL,
    resource_id             VARCHAR(128) NOT NULL,
    ip_address              VARCHAR(64),
    trace_id                VARCHAR(64),
    metadata_redacted_json  TEXT NOT NULL DEFAULT '{}',
    outcome                 VARCHAR(32) NOT NULL CHECK (outcome IN ('SUCCESS','DENIED','FAILURE')),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_audit_org_created ON audit_events(organization_id, created_at DESC);
CREATE INDEX idx_audit_resource ON audit_events(resource_type, resource_id);
