-- V2: Projects, Repositories, and Hybrid pgvector + tsvector RAG Chunks
CREATE TABLE projects (
    id                      UUID PRIMARY KEY,
    organization_id         UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name                    VARCHAR(160) NOT NULL,
    slug                    VARCHAR(120) NOT NULL,
    description             TEXT,
    default_branch          VARCHAR(80) NOT NULL DEFAULT 'main',
    approval_policy_json    TEXT NOT NULL DEFAULT '{"requirePrApproval":true,"requireStagingApproval":true,"requireRecoveryApproval":true}',
    monthly_budget_usd      NUMERIC(12,4) NOT NULL DEFAULT 100.0000,
    created_by              UUID NOT NULL REFERENCES users(id),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organization_id, slug)
);
CREATE INDEX idx_projects_org ON projects(organization_id, created_at DESC);

CREATE TABLE repositories (
    id                        UUID PRIMARY KEY,
    project_id                UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    organization_id           UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    provider                  VARCHAR(32) NOT NULL DEFAULT 'GITHUB',
    external_repo_id          VARCHAR(128),
    owner                     VARCHAR(120) NOT NULL,
    name                      VARCHAR(160) NOT NULL,
    full_name                 VARCHAR(280) NOT NULL,
    clone_url                 VARCHAR(512) NOT NULL,
    default_branch            VARCHAR(80) NOT NULL DEFAULT 'main',
    access_scope              VARCHAR(32) NOT NULL DEFAULT 'PR_ONLY' CHECK (access_scope IN ('READ_ONLY','PR_ONLY','STAGING_DEPLOY')),
    encrypted_credential_ref  TEXT,
    last_indexed_at           TIMESTAMPTZ,
    last_indexed_commit_sha   VARCHAR(64),
    indexed_chunk_count       INTEGER NOT NULL DEFAULT 0,
    status                    VARCHAR(32) NOT NULL DEFAULT 'CONNECTED',
    created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (project_id, full_name)
);
CREATE INDEX idx_repositories_org_project ON repositories(organization_id, project_id);

CREATE TABLE repository_chunks (
    id                  UUID PRIMARY KEY,
    repository_id       UUID NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    organization_id     UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    file_path           VARCHAR(512) NOT NULL,
    commit_sha          VARCHAR(64) NOT NULL,
    chunk_index         INTEGER NOT NULL,
    line_start          INTEGER NOT NULL DEFAULT 1,
    line_end            INTEGER NOT NULL DEFAULT 1,
    language            VARCHAR(40),
    symbol_name         VARCHAR(256),
    content             TEXT NOT NULL,
    content_hash        VARCHAR(64) NOT NULL,
    embedding           vector(1536),
    search_tsv          tsvector GENERATED ALWAYS AS (to_tsvector('english', coalesce(file_path, '') || ' ' || coalesce(symbol_name, '') || ' ' || content)) STORED,
    is_stale            BOOLEAN NOT NULL DEFAULT FALSE,
    indexed_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_repo_chunks_acl ON repository_chunks(organization_id, repository_id, is_stale);
CREATE INDEX idx_repo_chunks_tsv ON repository_chunks USING GIN(search_tsv);
CREATE INDEX idx_repo_chunks_embedding ON repository_chunks USING hnsw(embedding vector_cosine_ops);
