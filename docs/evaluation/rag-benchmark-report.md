# APEX AI — 100-Question Hybrid RAG Evaluation Report

- **Dataset**: `apex-rag-100q-v1` (100 natural-language & symbol queries across 20 multi-module repository/runbook files)
- **Engine**: `HybridRagEngine` (`apex-hybrid-v2-bm25-rerank` — code-aware camelCase/snake_case tokenizer + 128-dim unigram/bigram vector cosine + IDF-weighted BM25 + RRF `k=60` + cross-signal symbol/path reranker)
- **Execution Command**:
  ```bash
  python -c "from app.evaluation.rag_benchmark import run_100q_rag_benchmark; import json; print(json.dumps(run_100q_rag_benchmark(), indent=2))"
  ```

## Measured Benchmark Results (Actual Execution)

| Metric | Measured Value | Target / Ceiling | Status |
|---|---|---|---|
| Total Questions | `100` | `>= 100` | **PASSED** |
| Recall@1 | **`94.0%` (`0.9400`)** | `>= 90.0%` | **PASSED** |
| Recall@3 | **`100.0%` (`1.0000`)** | `>= 95.0%` | **PASSED** |
| Recall@5 | **`100.0%` (`1.0000`)** | `>= 98.0%` | **PASSED** |
| Precision@5 (1 relevant doc/query) | **`0.2000`** | `0.2000` (1/5 ceiling) | **PASSED** |
| MRR (Mean Reciprocal Rank) | **`0.9700`** | `>= 0.9400` | **PASSED** |
| nDCG@5 | **`0.9779`** | `>= 0.9500` | **PASSED** |
| Retrieval Latency p50 | **`0.463 ms`** | `< 50 ms` | **PASSED** |
| Retrieval Latency p95 | **`0.718 ms`** | `< 100 ms` | **PASSED** |
| Cross-Tenant ACL Leakage | **`0 / 100` (`0.0%`)** | `0` | **PASSED** |
| Stale-Commit Leakage | **`0 / 100` (`0.0%`)** | `0` | **PASSED** |

## Scope & Caveats
- Benchmark executed locally with `cache_ttl_seconds=0.0` (uncached cold retrieval) over deterministic hashed embeddings + BM25 + cross-signal reranker.
- When `DATABASE_URL` with PostgreSQL 17 + `pgvector` HNSW + external embedding provider is enabled in staging/production, the same ACL-enforced `build_pgvector_hybrid_sql()` hybrid query applies; production latency should be re-measured under target corpus scale.
