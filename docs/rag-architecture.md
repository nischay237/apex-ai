# APEX AI — Hybrid RAG Engine Architecture

## 1. Retrieval Pipeline

```mermaid
flowchart LR
    Q[User / Agent Query] --> ACL[Mandatory Tenant & Repo ACL Filter<br/>org_id + repo_id + is_stale=false]
    ACL --> VEC[Code-Aware Vector Cosine<br/>camelCase + snake_case + bigrams]
    ACL --> BM25[IDF-Weighted BM25<br/>k1=1.5, b=0.75]
    VEC --> RRF[Reciprocal Rank Fusion k=60]
    BM25 --> RRF
    RRF --> RERANK[Cross-Signal Reranker<br/>Symbol Match + Path Affinity + BM25]
    RERANK --> CITE[Ranked Citations<br/>file_path:line_start-line_end@commit_sha]
```

## 2. Enterprise Guarantees
- **Strict Tenant ACL Isolation**: Every retrieval filters on `(organization_id, repository_id, is_stale = FALSE)` prior to scoring (`0 / 100` cross-tenant leaks verified).
- **Commit-SHA Staleness & Incremental Indexing**: `index_incremental()` marks only modified/deleted file chunks stale while preserving unchanged files; content-hash deduplication avoids redundant embedding computation.
- **Persistence & Caching**: Optional SQLite chunk persistence for single-node durability, canonical PostgreSQL 17 + `pgvector` HNSW + `tsvector` SQL (`build_pgvector_hybrid_sql()`), and TTL query cache invalidated immediately on re-index.
- **Measured 100-Question Benchmark**: `Recall@1 = 94.0%`, `Recall@3 = 100.0%`, `Recall@5 = 100.0%`, `MRR = 0.9700`, `nDCG@5 = 0.9779`, `p95 = 0.682 ms` ([rag-benchmark-report.md](evaluation/rag-benchmark-report.md)).
