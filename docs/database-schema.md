# APEX AI — Database Architecture & Schema Specification

## 1. Database Engine & Schema Separation

- **Engine**: PostgreSQL 17 with `pgvector` (`pgvector/pgvector:pg17`) and `pg_trgm` extensions.
- **Schemas**:
  - `apex` — Primary transactional & analytical domain schema, exclusively managed by **Flyway migrations** in `backend/src/main/resources/db/migration/` (`spring.jpa.hibernate.ddl-auto=validate`).
  - `langgraph` — Checkpointing persistence schema managed by `langgraph-checkpoint-postgres` for resumable agent workflows and human-in-the-loop `interrupt()` states.
- **Primary Keys**: UUID (`UUIDv7` generated at application boundary for B-tree locality and monotonic ordering).
- **Multi-Tenancy**: Every tenant-owned entity carries `organization_id` indexed as the leading column in composite query indexes.
- **Audit Integrity**: `audit_events` is append-only (no `UPDATE`/`DELETE` granted to application runtime role in production).

---

## 2. Entity-Relationship Diagram

```mermaid
erDiagram
    organizations ||--o{ organization_members : has
    users ||--o{ organization_members : belongs_to
    users ||--o{ refresh_tokens : holds
    organizations ||--o{ projects : owns
    organizations ||--o{ agents : defines
    organizations ||--o{ audit_events : logs

    projects ||--o{ repositories : connects
    projects ||--o{ workflows : contains
    projects ||--o{ workflow_executions : runs
    projects ||--o{ deployment_records : deploys
    projects ||--o{ incidents : tracks

    repositories ||--o{ repository_chunks : indexed_as
    agents ||--o{ agent_configurations : versioned_by

    workflows ||--o{ workflow_executions : instantiates
    workflow_executions ||--o{ workflow_tasks : executes
    workflow_executions ||--o{ agent_messages : records
    workflow_executions ||--o{ tool_calls : invokes
    workflow_executions ||--o{ approvals : requires
    workflow_executions ||--o{ test_executions : verifies
    workflow_executions ||--o{ security_findings : flags
    workflow_executions ||--o{ evaluation_results : scores
    workflow_executions ||--o{ deployment_records : produces
    workflow_executions ||--o{ token_usage : consumes
    workflow_executions ||--o{ cost_records : bills

    workflow_tasks ||--o{ agent_messages : emits
    workflow_tasks ||--o{ tool_calls : calls
    approvals ||--o| deployment_records : authorizes
    deployment_records ||--o{ incidents : correlates
    token_usage ||--o| cost_records : prices
```

---

## 3. Core Tables & Constraints (All 20 Required Entities + Supporting Tables)

| # | Table | Key Columns | Constraints & Indexes |
| :--- | :--- | :--- | :--- |
| 1 | `organizations` | `id`, `name`, `slug`, `plan_tier`, `monthly_budget_usd`, `settings_json`, `created_at`, `updated_at` | `UNIQUE(slug)` |
| 2 | `users` | `id`, `email`, `password_hash`, `full_name`, `status`, `last_login_at`, `created_at`, `updated_at` | `UNIQUE(LOWER(email))` |
| 2b | `organization_members` | `id`, `organization_id`, `user_id`, `role` (`OWNER\|ADMIN\|ENGINEER\|REVIEWER\|VIEWER`), `created_at` | `UNIQUE(organization_id, user_id)`, FK both |
| 2c | `refresh_tokens` | `id`, `user_id`, `token_hash`, `expires_at`, `revoked_at`, `created_at` | `UNIQUE(token_hash)`, IDX `(user_id, expires_at)` |
| 3 | `projects` | `id`, `organization_id`, `name`, `slug`, `description`, `default_branch`, `approval_policy_json`, `monthly_budget_usd`, `created_by`, `created_at`, `updated_at` | `UNIQUE(organization_id, slug)` |
| 4 | `repositories` | `id`, `project_id`, `organization_id`, `provider`, `external_repo_id`, `owner`, `name`, `full_name`, `clone_url`, `default_branch`, `access_scope`, `encrypted_credential_ref`, `last_indexed_at`, `last_indexed_commit_sha`, `status`, `created_at`, `updated_at` | `UNIQUE(project_id, full_name)`, IDX `(organization_id, project_id)` |
| 4b | `repository_chunks` | `id`, `repository_id`, `organization_id`, `file_path`, `commit_sha`, `chunk_index`, `language`, `symbol_name`, `content`, `content_hash`, `embedding vector(1536)`, `search_tsv tsvector`, `is_stale`, `indexed_at` | HNSW index on `embedding vector_cosine_ops`, GIN index on `search_tsv`, IDX `(organization_id, repository_id, is_stale)` |
| 5 | `agents` | `id`, `organization_id`, `code`, `name`, `department`, `description`, `status`, `created_at`, `updated_at` | `UNIQUE(organization_id, code)` |
| 6 | `agent_configurations` | `id`, `agent_id`, `version`, `model_provider`, `model_name`, `temperature`, `max_tokens`, `max_tool_calls`, `max_iterations`, `timeout_seconds`, `system_prompt`, `prompt_hash`, `allowed_tools_json`, `is_active`, `created_by`, `created_at` | `UNIQUE(agent_id, version)`, partial unique index `(agent_id) WHERE is_active = true` |
| 7 | `workflows` | `id`, `project_id`, `organization_id`, `name`, `description`, `version`, `definition_graph_json`, `trigger_type`, `is_active`, `created_by`, `created_at`, `updated_at` | `UNIQUE(project_id, name, version)` |
| 8 | `workflow_executions` | `id`, `workflow_id`, `project_id`, `organization_id`, `repository_id`, `triggered_by`, `idempotency_key`, `user_request`, `current_stage`, `status`, `langgraph_thread_id`, `checkpoint_id`, `budget_usd`, `spent_usd`, `token_budget`, `tokens_used`, `retry_count`, `trace_id`, `started_at`, `completed_at`, `error_code`, `error_message`, `created_at`, `updated_at` | `UNIQUE(organization_id, idempotency_key)`, IDX `(organization_id, status, created_at DESC)`, IDX `(project_id, created_at DESC)` |
| 9 | `workflow_tasks` | `id`, `execution_id`, `parent_task_id`, `stage`, `agent_id`, `agent_config_id`, `title`, `description`, `status`, `attempt_number`, `max_attempts`, `idempotency_key`, `input_payload_json`, `output_payload_json`, `started_at`, `completed_at`, `latency_ms`, `error_message`, `created_at` | IDX `(execution_id, created_at)`, `UNIQUE(execution_id, idempotency_key)` |
| 10 | `agent_messages` | `id`, `execution_id`, `task_id`, `agent_id`, `role`, `content_redacted`, `structured_output_json`, `token_count`, `span_id`, `created_at` | IDX `(execution_id, created_at)` |
| 11 | `tool_calls` | `id`, `execution_id`, `task_id`, `agent_id`, `tool_name`, `mcp_server`, `arguments_redacted_json`, `result_redacted_json`, `status`, `is_idempotent`, `idempotency_key`, `duration_ms`, `error_message`, `span_id`, `created_at` | IDX `(execution_id, created_at)`, partial `UNIQUE(execution_id, idempotency_key) WHERE idempotency_key IS NOT NULL` |
| 12 | `approvals` | `id`, `organization_id`, `execution_id`, `task_id`, `action_type`, `risk_level`, `status`, `summary`, `diff_or_plan_payload_json`, `requested_by_agent_id`, `decided_by_user_id`, `decision_comment`, `expires_at`, `decided_at`, `created_at` | IDX `(organization_id, status, created_at DESC)`, IDX `(execution_id)` |
| 13 | `test_executions` | `id`, `execution_id`, `task_id`, `repository_id`, `commit_sha`, `suite_type`, `sandbox_container_id`, `command_executed`, `status`, `total_tests`, `passed_tests`, `failed_tests`, `skipped_tests`, `line_coverage_pct`, `branch_coverage_pct`, `duration_ms`, `report_json`, `stdout_tail`, `created_at` | IDX `(execution_id, created_at DESC)` |
| 14 | `evaluation_results` | `id`, `execution_id`, `task_id`, `dataset_name`, `evaluator_type`, `metric_name`, `score`, `threshold`, `passed`, `reasoning`, `baseline_score`, `regression_detected`, `latency_ms`, `cost_usd`, `created_at` | IDX `(execution_id)`, IDX `(dataset_name, created_at DESC)` |
| 15 | `security_findings` | `id`, `execution_id`, `task_id`, `repository_id`, `scanner`, `rule_id`, `severity`, `category`, `file_path`, `line_number`, `title`, `description`, `remediation`, `status`, `created_at` | IDX `(execution_id, severity)`, IDX `(repository_id, status)` |
| 16 | `deployment_records` | `id`, `organization_id`, `project_id`, `execution_id`, `approval_id`, `environment`, `image_tag`, `commit_sha`, `pr_number`, `pr_url`, `status`, `rollback_of_deployment_id`, `health_check_url`, `deployed_by`, `started_at`, `completed_at`, `created_at` | IDX `(project_id, environment, created_at DESC)`, FK `approval_id` NOT NULL for staging/prod |
| 17 | `incidents` | `id`, `organization_id`, `project_id`, `deployment_id`, `severity`, `status`, `title`, `description`, `correlated_commit_sha`, `root_cause_hypothesis`, `matched_runbook_refs_json`, `recommended_actions_json`, `recovery_approval_id`, `detected_at`, `resolved_at`, `created_at`, `updated_at` | IDX `(organization_id, status, severity, detected_at DESC)` |
| 18 | `audit_events` | `id`, `organization_id`, `actor_type`, `actor_id`, `action`, `resource_type`, `resource_id`, `ip_address`, `trace_id`, `metadata_redacted_json`, `outcome`, `created_at` | IDX `(organization_id, created_at DESC)`, IDX `(resource_type, resource_id)` |
| 19 | `token_usage` | `id`, `organization_id`, `project_id`, `execution_id`, `task_id`, `agent_id`, `model_provider`, `model_name`, `prompt_tokens`, `completion_tokens`, `cached_tokens`, `total_tokens`, `latency_ms`, `recorded_at` | IDX `(organization_id, recorded_at DESC)`, IDX `(execution_id)` |
| 20 | `cost_records` | `id`, `organization_id`, `project_id`, `execution_id`, `token_usage_id`, `cost_category`, `amount_usd`, `currency`, `pricing_version`, `recorded_at` | IDX `(organization_id, recorded_at DESC)`, IDX `(project_id, recorded_at DESC)` |

---

## 4. Transaction Boundaries & Consistency Strategy

- **Transactional Outbox Pattern**: State changes in the Control Plane (e.g., creating a `workflow_execution` or recording an `approval` decision) commit both the domain row and an `outbox_events` row in the same PostgreSQL transaction; a lightweight relay publishes to Kafka to guarantee zero lost commands.
- **Optimistic Locking**: `workflow_executions`, `approvals`, and `incidents` carry a `@Version` column so concurrent approvals or duplicate resume callbacks cannot double-transition state.
- **Migration Sequence**:
  - `V1__init_extensions_and_auth.sql` — `pgvector`, `pg_trgm`, `organizations`, `users`, `organization_members`, `refresh_tokens`, `audit_events`
  - `V2__projects_and_repositories.sql` — `projects`, `repositories`, `repository_chunks` (with HNSW & GIN indexes)
  - `V3__agents_and_workflows.sql` — `agents`, `agent_configurations`, `workflows`, `workflow_executions`, `workflow_tasks`, `agent_messages`, `tool_calls`, `outbox_events`
  - `V4__verification_security_eval.sql` — `test_executions`, `security_findings`, `evaluation_results`, `approvals`
  - `V5__devops_sre_analytics.sql` — `deployment_records`, `incidents`, `token_usage`, `cost_records`
