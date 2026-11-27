-- Phase 1: Add optimistic locking columns matching JPA @Version fields

ALTER TABLE organizations
    ADD COLUMN IF NOT EXISTS lock_version BIGINT NOT NULL DEFAULT 0;

ALTER TABLE projects
    ADD COLUMN IF NOT EXISTS lock_version BIGINT NOT NULL DEFAULT 0;

ALTER TABLE workflows
    ADD COLUMN IF NOT EXISTS lock_version BIGINT NOT NULL DEFAULT 0;
