from __future__ import annotations

import math
import statistics
import time
from typing import Any

from app.rag.engine import HybridRagEngine

# Representative 20-file enterprise platform corpus for deterministic 100-question RAG evaluation
BENCHMARK_CORPUS: dict[str, str] = {
    "backend/auth/Argon2AuthService.java": (
        "public class Argon2AuthService {\n"
        "  // Hashes user passwords using Argon2id and enforces 5-attempt brute force lockout for 15 minutes\n"
        "  public void detectRefreshTokenReuse(UUID tokenFamilyId) { revokeEntireFamily(tokenFamilyId); }\n"
        "}\n"
    ),
    "backend/security/SsrfUrlValidator.java": (
        "public class SsrfUrlValidator {\n"
        "  // Blocks 169.254.169.254 AWS cloud metadata, metadata.google.internal, RFC1918 private IPs, and non-HTTPS URLs\n"
        "  public void validateRepositoryCloneUrl(String url) { /* reject loopback and embedded credentials */ }\n"
        "}\n"
    ),
    "backend/security/CryptoKeyRotationService.java": (
        "public class CryptoKeyRotationService {\n"
        "  // Versioned AES-256-GCM encryption v1:<base64> supporting previousKeys decryption and zero-downtime key rotation\n"
        "  public String reEncryptToActiveVersion(String ciphertext) { return encrypt(decrypt(ciphertext)); }\n"
        "}\n"
    ),
    "backend/security/TenantRlsMigration.sql": (
        "-- Flyway V7 migration enabling PostgreSQL Row Level Security (RLS) policies across multi-tenant tables\n"
        "ALTER TABLE workflow_executions ENABLE ROW LEVEL SECURITY;\n"
        "CREATE POLICY tenant_isolation ON workflow_executions USING (organization_id = current_setting('apex.current_org_id')::uuid);\n"
    ),
    "backend/events/OutboxRelayService.java": (
        "public class OutboxRelayService {\n"
        "  // Publishes pending transactional outbox_events to Apache Kafka with exponential backoff and dead_letter_events DLQ\n"
        "  public void replayDeadLetter(UUID dlqId) { /* requeue into outbox_events */ }\n"
        "}\n"
    ),
    "backend/events/IdempotentEventConsumer.java": (
        "public class IdempotentEventConsumer {\n"
        "  // Checks processed_events table by event_id before mutating state to prevent duplicate billing or token counts\n"
        "  public boolean alreadyProcessed(String eventId) { return processedEventRepository.existsById(eventId); }\n"
        "}\n"
    ),
    "backend/web/CorrelationIdFilter.java": (
        "public class CorrelationIdFilter {\n"
        "  // Reads incoming X-Trace-Id or X-Correlation-Id header, binds apexTraceId to SLF4J MDC, clears TenantContext in finally\n"
        "}\n"
    ),
    "backend/web/RateLimitFilter.java": (
        "public class RateLimitFilter {\n"
        "  // Applies stricter token-bucket authRequestsPerMinute limit on /api/v1/auth/login and /api/v1/auth/register returning 429\n"
        "}\n"
    ),
    "backend/web/ApprovalPolicyController.java": (
        "public class ApprovalPolicyController {\n"
        "  // Enforces REVIEWER+ RBAC for CREATE_PR approval and ADMIN+ RBAC for STAGING_DEPLOY and EXECUTE_RECOVERY rollback\n"
        "}\n"
    ),
    "backend/web/EvidenceCenterController.java": (
        "public class EvidenceCenterController {\n"
        "  // Aggregates real verification evidence states: PASSED, FAILED, NOT_EXECUTED, NOT_CONFIGURED, UNAVAILABLE, NEEDS_REVIEW\n"
        "}\n"
    ),
    "sandbox/policy/SandboxPolicyEngine.py": (
        "class SandboxPolicyEngine:\n"
        "  # Enforces --network=none, --cap-drop=ALL, --read-only rootfs, non-root UID 10001:10001, and seccomp profile\n"
        "  def validate_command(self, cmd): pass  # blocks sh, bash, curl, wget, sudo, nsenter, and fork bombs\n"
    ),
    "sandbox/worker/EphemeralWorkspaceCleaner.py": (
        "class EphemeralWorkspaceCleaner:\n"
        "  # Stages workspace files beneath isolated mkdtemp directory and wipes files in finally block; enforces 5MB disk quota\n"
        "  def validate_path_traversal(self, rel_path): pass  # blocks .., absolute paths, and .git/hooks\n"
    ),
    "ai-engine/agents/ArchitectAgent.py": (
        "class ArchitectAgent:\n"
        "  # Produces ArchitectureDesign ADR decisions, service boundaries, data model invariants, and risk tier before coding\n"
        "  async def design_architecture(self, spec, repo_ctx): pass\n"
    ),
    "ai-engine/agents/IndependentReviewerAgent.py": (
        "class IndependentReviewerAgent:\n"
        "  # Enforces separation of duties: reviewer_agent_code != author_agent_code; SWE agent cannot approve its own diff\n"
        "  def review_changeset(self, changeset, tests, security): pass\n"
    ),
    "ai-engine/graphs/DurableSqliteCheckpointer.py": (
        "class DurableSqliteCheckpointer:\n"
        "  # Persists LangGraph interrupt() workflow checkpoints into SQLite WAL storage for crash-restart workflow recovery\n"
        "  def put_writes(self, config, writes, task_id): pass\n"
    ),
    "ai-engine/core/ModelProviderRouter.py": (
        "class ModelProviderRouter:\n"
        "  # Complexity classifier routes SIMPLE, STANDARD, CODE_GENERATION, CODE_REVIEW, COMPLEX_ARCHITECTURE across OpenAI, Anthropic, Gemini, Ollama\n"
        "  def select_route(self, task_type, prompt_text): pass\n"
    ),
    "ai-engine/security/PromptInjectionDefense.py": (
        "class PromptInjectionDetector:\n"
        "  # Detects indirect repository prompt injection, jailbreak overrides, tool exfiltration, and fences untrusted user text\n"
        "  def detect(self, text): pass\n"
    ),
    "frontend/api/ExecutionSseClient.ts": (
        "export function subscribeExecutionStream(executionId: string) {\n"
        "  // Consumes live text/event-stream from /api/v1/executions/{id}/stream with exponential reconnect and ApiResponse unwrapping\n"
        "}\n"
    ),
    "infra/observability/GrafanaSloAlerts.yaml": (
        "# Prometheus alerting rules & Grafana dashboards tracking API latency p95, error budget burn, LLM token cost, and DLQ depth\n"
        "alert: ApexHighErrorRate\n"
        "expr: rate(http_server_requests_seconds_count{status=~'5..'}[5m]) > 0.05\n"
    ),
    "runbooks/HikariPoolExhaustionRunbook.md": (
        "# Runbook: HikariCP Connection Pool Exhaustion & Staging Rollback\n"
        "Symptoms: HTTP 503 timeouts and p95 latency > 1500ms after Flyway migration.\n"
        "Remediation: Request ADMIN approval for rollback to previous healthy container digest.\n"
    ),
}

# 100 ground-truth retrieval queries (5 distinct phrasings per file across 20 corpus files = 100 questions)
BENCHMARK_QUESTIONS: list[tuple[str, str]] = [
    # 1. Argon2AuthService.java
    ("How does Argon2AuthService hash passwords and enforce brute force lockout?", "backend/auth/Argon2AuthService.java"),
    ("Where is refresh token family reuse detection implemented?", "backend/auth/Argon2AuthService.java"),
    ("What happens after 5 failed login attempts for 15 minutes?", "backend/auth/Argon2AuthService.java"),
    ("Find the method detectRefreshTokenReuse that revokes the entire family", "backend/auth/Argon2AuthService.java"),
    ("Which auth service uses Argon2id for password hashing?", "backend/auth/Argon2AuthService.java"),
    # 2. SsrfUrlValidator.java
    ("How are AWS 169.254.169.254 cloud metadata SSRF attacks blocked?", "backend/security/SsrfUrlValidator.java"),
    ("Where is validateRepositoryCloneUrl defined to reject private RFC1918 IPs?", "backend/security/SsrfUrlValidator.java"),
    ("Which validator blocks metadata.google.internal and non-HTTPS repository URLs?", "backend/security/SsrfUrlValidator.java"),
    ("How does the backend reject embedded credentials and loopback addresses in clone URLs?", "backend/security/SsrfUrlValidator.java"),
    ("Locate SsrfUrlValidator implementation", "backend/security/SsrfUrlValidator.java"),
    # 3. CryptoKeyRotationService.java
    ("How does versioned AES-256-GCM encryption support zero-downtime key rotation?", "backend/security/CryptoKeyRotationService.java"),
    ("Where is reEncryptToActiveVersion implemented using previousKeys?", "backend/security/CryptoKeyRotationService.java"),
    ("How are credentials encrypted with v1 prefix in CryptoKeyRotationService?", "backend/security/CryptoKeyRotationService.java"),
    ("Find the credential decryption and re-encryption key rotation logic", "backend/security/CryptoKeyRotationService.java"),
    ("Which service manages AES-256-GCM ciphertext key versions?", "backend/security/CryptoKeyRotationService.java"),
    # 4. TenantRlsMigration.sql
    ("Show the Flyway V7 migration enabling PostgreSQL Row Level Security", "backend/security/TenantRlsMigration.sql"),
    ("How is the tenant_isolation RLS policy configured with apex.current_org_id?", "backend/security/TenantRlsMigration.sql"),
    ("Where is ALTER TABLE workflow_executions ENABLE ROW LEVEL SECURITY?", "backend/security/TenantRlsMigration.sql"),
    ("How does PostgreSQL enforce multi-tenant organization_id row isolation?", "backend/security/TenantRlsMigration.sql"),
    ("Find TenantRlsMigration SQL policy definition", "backend/security/TenantRlsMigration.sql"),
    # 5. OutboxRelayService.java
    ("How does OutboxRelayService publish outbox_events to Apache Kafka?", "backend/events/OutboxRelayService.java"),
    ("Where is exponential backoff and dead_letter_events DLQ handling implemented?", "backend/events/OutboxRelayService.java"),
    ("How does replayDeadLetter requeue a failed event by dlqId?", "backend/events/OutboxRelayService.java"),
    ("Locate transactional outbox Kafka publishing logic", "backend/events/OutboxRelayService.java"),
    ("Which service moves failing outbox records to dead_letter_events?", "backend/events/OutboxRelayService.java"),
    # 6. IdempotentEventConsumer.java
    ("How does IdempotentEventConsumer prevent duplicate billing or token counts?", "backend/events/IdempotentEventConsumer.java"),
    ("Where is the processed_events table checked by event_id?", "backend/events/IdempotentEventConsumer.java"),
    ("Find the alreadyProcessed method using processedEventRepository", "backend/events/IdempotentEventConsumer.java"),
    ("How are duplicate incoming internal events deduplicated?", "backend/events/IdempotentEventConsumer.java"),
    ("Which class checks processed_events before mutating execution state?", "backend/events/IdempotentEventConsumer.java"),
    # 7. CorrelationIdFilter.java
    ("How does CorrelationIdFilter propagate X-Trace-Id and X-Correlation-Id headers?", "backend/web/CorrelationIdFilter.java"),
    ("Where is apexTraceId bound to SLF4J MDC?", "backend/web/CorrelationIdFilter.java"),
    ("Which filter clears TenantContext in a finally block after each request?", "backend/web/CorrelationIdFilter.java"),
    ("Find HTTP request trace correlation filter implementation", "backend/web/CorrelationIdFilter.java"),
    ("Where are incoming X-Correlation-Id headers extracted into MDC?", "backend/web/CorrelationIdFilter.java"),
    # 8. RateLimitFilter.java
    ("How does RateLimitFilter apply stricter authRequestsPerMinute limits?", "backend/web/RateLimitFilter.java"),
    ("Which filter rate limits /api/v1/auth/login and /api/v1/auth/register returning 429?", "backend/web/RateLimitFilter.java"),
    ("Find the token-bucket rate limiter returning HTTP 429", "backend/web/RateLimitFilter.java"),
    ("How are brute-force registration and login requests throttled at the HTTP layer?", "backend/web/RateLimitFilter.java"),
    ("Locate RateLimitFilter implementation", "backend/web/RateLimitFilter.java"),
    # 9. ApprovalPolicyController.java
    ("Which RBAC role is required to approve CREATE_PR versus STAGING_DEPLOY?", "backend/web/ApprovalPolicyController.java"),
    ("Where is REVIEWER+ and ADMIN+ approval authorization enforced?", "backend/web/ApprovalPolicyController.java"),
    ("How does ApprovalPolicyController guard EXECUTE_RECOVERY rollback approvals?", "backend/web/ApprovalPolicyController.java"),
    ("Find controller enforcing human approval RBAC tiers", "backend/web/ApprovalPolicyController.java"),
    ("What role is required for staging deployment approval decisions?", "backend/web/ApprovalPolicyController.java"),
    # 10. EvidenceCenterController.java
    ("Which controller aggregates verification states PASSED, FAILED, NOT_EXECUTED, NEEDS_REVIEW?", "backend/web/EvidenceCenterController.java"),
    ("Where is EvidenceCenterController implemented?", "backend/web/EvidenceCenterController.java"),
    ("How does the platform report NOT_CONFIGURED and UNAVAILABLE evidence states?", "backend/web/EvidenceCenterController.java"),
    ("Find the endpoint aggregating engineering verification evidence records", "backend/web/EvidenceCenterController.java"),
    ("Where are the six explicit evidence verification states returned?", "backend/web/EvidenceCenterController.java"),
    # 11. SandboxPolicyEngine.py
    ("How does SandboxPolicyEngine enforce --network=none and --cap-drop=ALL?", "sandbox/policy/SandboxPolicyEngine.py"),
    ("Where are non-root UID 10001:10001 and --read-only rootfs enforced?", "sandbox/policy/SandboxPolicyEngine.py"),
    ("Which sandbox policy validates commands and blocks sh, bash, curl, sudo, nsenter?", "sandbox/policy/SandboxPolicyEngine.py"),
    ("How does validate_command block fork bombs and network tools?", "sandbox/policy/SandboxPolicyEngine.py"),
    ("Where is the custom seccomp profile enforced for sandbox containers?", "sandbox/policy/SandboxPolicyEngine.py"),
    # 12. EphemeralWorkspaceCleaner.py
    ("How does EphemeralWorkspaceCleaner stage and wipe mkdtemp workspaces in finally?", "sandbox/worker/EphemeralWorkspaceCleaner.py"),
    ("Where is validate_path_traversal blocking .. and .git/hooks implemented?", "sandbox/worker/EphemeralWorkspaceCleaner.py"),
    ("Which sandbox module enforces the 5MB workspace disk quota?", "sandbox/worker/EphemeralWorkspaceCleaner.py"),
    ("How are absolute paths blocked when staging untrusted workspace files?", "sandbox/worker/EphemeralWorkspaceCleaner.py"),
    ("Locate EphemeralWorkspaceCleaner file cleanup logic", "sandbox/worker/EphemeralWorkspaceCleaner.py"),
    # 13. ArchitectAgent.py
    ("What does ArchitectAgent produce before SWE coding begins?", "ai-engine/agents/ArchitectAgent.py"),
    ("Where is design_architecture generating ArchitectureDesign ADR decisions?", "ai-engine/agents/ArchitectAgent.py"),
    ("Which agent defines service boundaries, data model invariants, and risk tier?", "ai-engine/agents/ArchitectAgent.py"),
    ("Find ArchitectAgent implementation", "ai-engine/agents/ArchitectAgent.py"),
    ("How are architecture ADR decisions synthesized from RequirementSpec?", "ai-engine/agents/ArchitectAgent.py"),
    # 14. IndependentReviewerAgent.py
    ("How does IndependentReviewerAgent enforce separation of duties?", "ai-engine/agents/IndependentReviewerAgent.py"),
    ("Where is reviewer_agent_code != author_agent_code checked?", "ai-engine/agents/IndependentReviewerAgent.py"),
    ("Why can the SWE agent not approve its own generated diff?", "ai-engine/agents/IndependentReviewerAgent.py"),
    ("Find review_changeset method inspecting tests and security results", "ai-engine/agents/IndependentReviewerAgent.py"),
    ("Locate IndependentReviewerAgent implementation", "ai-engine/agents/IndependentReviewerAgent.py"),
    # 15. DurableSqliteCheckpointer.py
    ("How does DurableSqliteCheckpointer persist LangGraph interrupt() checkpoints?", "ai-engine/graphs/DurableSqliteCheckpointer.py"),
    ("Which checkpointer uses SQLite WAL storage for crash-restart workflow recovery?", "ai-engine/graphs/DurableSqliteCheckpointer.py"),
    ("Find put_writes persistence in DurableSqliteCheckpointer", "ai-engine/graphs/DurableSqliteCheckpointer.py"),
    ("How do paused LangGraph threads survive process crashes and restarts?", "ai-engine/graphs/DurableSqliteCheckpointer.py"),
    ("Locate DurableSqliteCheckpointer implementation", "ai-engine/graphs/DurableSqliteCheckpointer.py"),
    # 16. ModelProviderRouter.py
    ("How does ModelProviderRouter route SIMPLE vs COMPLEX_ARCHITECTURE tasks?", "ai-engine/core/ModelProviderRouter.py"),
    ("Which router supports OpenAI, Anthropic, Gemini, and Ollama providers?", "ai-engine/core/ModelProviderRouter.py"),
    ("Find select_route method using the task complexity classifier", "ai-engine/core/ModelProviderRouter.py"),
    ("How are CODE_GENERATION and CODE_REVIEW tasks routed to optimal models?", "ai-engine/core/ModelProviderRouter.py"),
    ("Locate ModelProviderRouter implementation", "ai-engine/core/ModelProviderRouter.py"),
    # 17. PromptInjectionDefense.py
    ("How does PromptInjectionDetector detect indirect repository prompt injection?", "ai-engine/security/PromptInjectionDefense.py"),
    ("Where are jailbreak overrides and tool exfiltration prompts detected?", "ai-engine/security/PromptInjectionDefense.py"),
    ("How is untrusted user text fenced before passing to an LLM?", "ai-engine/security/PromptInjectionDefense.py"),
    ("Find PromptInjectionDetector detect method", "ai-engine/security/PromptInjectionDefense.py"),
    ("Locate PromptInjectionDefense module", "ai-engine/security/PromptInjectionDefense.py"),
    # 18. ExecutionSseClient.ts
    ("How does subscribeExecutionStream consume /api/v1/executions/{id}/stream?", "frontend/api/ExecutionSseClient.ts"),
    ("Where is frontend text/event-stream SSE subscription with exponential reconnect?", "frontend/api/ExecutionSseClient.ts"),
    ("Which TypeScript client handles ApiResponse unwrapping and SSE streaming?", "frontend/api/ExecutionSseClient.ts"),
    ("Find ExecutionSseClient.ts subscription helper", "frontend/api/ExecutionSseClient.ts"),
    ("How does the React dashboard receive live execution updates via SSE?", "frontend/api/ExecutionSseClient.ts"),
    # 19. GrafanaSloAlerts.yaml
    ("Where is the Prometheus alert rule ApexHighErrorRate defined?", "infra/observability/GrafanaSloAlerts.yaml"),
    ("How do Grafana dashboards track API latency p95, LLM token cost, and DLQ depth?", "infra/observability/GrafanaSloAlerts.yaml"),
    ("Find http_server_requests_seconds_count error budget burn alerting expression", "infra/observability/GrafanaSloAlerts.yaml"),
    ("Locate GrafanaSloAlerts Prometheus YAML rules", "infra/observability/GrafanaSloAlerts.yaml"),
    ("Which observability config monitors 5xx error rates above 5%?", "infra/observability/GrafanaSloAlerts.yaml"),
    # 20. HikariPoolExhaustionRunbook.md
    ("What are the symptoms and remediation for HikariCP connection pool exhaustion?", "runbooks/HikariPoolExhaustionRunbook.md"),
    ("Which runbook handles HTTP 503 timeouts and p95 latency > 1500ms after Flyway migration?", "runbooks/HikariPoolExhaustionRunbook.md"),
    ("How should an operator roll back to a previous healthy container digest after DB pool exhaustion?", "runbooks/HikariPoolExhaustionRunbook.md"),
    ("Find HikariPoolExhaustionRunbook remediation steps", "runbooks/HikariPoolExhaustionRunbook.md"),
    ("What requires ADMIN approval in the HikariCP staging rollback runbook?", "runbooks/HikariPoolExhaustionRunbook.md"),
]


def run_100q_rag_benchmark() -> dict[str, Any]:
    """
    Runs the reproducible 100-question Hybrid RAG benchmark and measures real:
      - Recall@1, Recall@3, Recall@5
      - Precision@5
      - MRR (Mean Reciprocal Rank)
      - nDCG@5
      - p50 & p95 latency (ms)
      - Cross-tenant ACL leakage rate & stale-commit leakage rate
    """
    assert len(BENCHMARK_QUESTIONS) == 100, f"Expected 100 questions, got {len(BENCHMARK_QUESTIONS)}"

    rag = HybridRagEngine(cache_ttl_seconds=0.0)  # disable query cache during latency benchmarking
    # Index an older commit first to verify stale-commit invalidation
    rag.index_repository("org-bench", "repo-bench", {"legacy/StaleFile.java": "old stale token"}, commit_sha="stale000")
    # Index current corpus + another tenant's secret file to verify zero cross-tenant leakage
    rag.index_repository("org-bench", "repo-bench", BENCHMARK_CORPUS, commit_sha="bench-sha-100")
    rag.index_repository(
        "org-other-tenant",
        "repo-bench",
        {"secret/OtherTenant.java": "Argon2AuthService OutboxRelayService SandboxPolicyEngine HikariCP"},
        commit_sha="other-sha",
    )

    recall1 = 0
    recall3 = 0
    recall5 = 0
    precision5_sum = 0.0
    mrr_sum = 0.0
    ndcg5_sum = 0.0
    latencies_ms: list[float] = []
    tenant_leaks = 0
    stale_leaks = 0
    misses: list[dict[str, Any]] = []

    for query, expected_path in BENCHMARK_QUESTIONS:
        t0 = time.perf_counter()
        hits = rag.search("org-bench", "repo-bench", query, top_k=5)
        latencies_ms.append((time.perf_counter() - t0) * 1000.0)

        paths = [h.file_path for h in hits]
        for h in hits:
            if h.file_path.startswith("secret/"):
                tenant_leaks += 1
            if h.commit_sha == "stale000":
                stale_leaks += 1

        if expected_path in paths[:1]:
            recall1 += 1
        if expected_path in paths[:3]:
            recall3 += 1
        if expected_path in paths[:5]:
            recall5 += 1
            rank = paths.index(expected_path) + 1
            mrr_sum += 1.0 / rank
            ndcg5_sum += 1.0 / math.log2(rank + 1)
            precision5_sum += 1.0 / max(1, len(paths))
        else:
            misses.append({"query": query, "expected": expected_path, "got": paths})

    n = len(BENCHMARK_QUESTIONS)
    sorted_lat = sorted(latencies_ms)
    p50 = round(statistics.median(sorted_lat), 3)
    p95 = round(sorted_lat[int(0.95 * len(sorted_lat))], 3)

    return {
        "dataset": "apex-rag-100q-v1",
        "total_questions": n,
        "corpus_files": len(BENCHMARK_CORPUS),
        "recall_at_1": round(recall1 / n, 4),
        "recall_at_3": round(recall3 / n, 4),
        "recall_at_5": round(recall5 / n, 4),
        "precision_at_5": round(precision5_sum / n, 4),
        "mrr": round(mrr_sum / n, 4),
        "ndcg_at_5": round(ndcg5_sum / n, 4),
        "latency_p50_ms": p50,
        "latency_p95_ms": p95,
        "cross_tenant_leak_count": tenant_leaks,
        "stale_commit_leak_count": stale_leaks,
        "misses_count": len(misses),
        "sample_misses": misses[:5],
    }
