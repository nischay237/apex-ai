# ADR-0006: Hybrid RAG with BM25, Vector Cosine, Cross-Signal Reranker & Incremental Indexing

- **Status**: Accepted & Implemented (Phase 7)
- **Context**: Pure cosine retrieval misses exact class/method symbols, while full repository re-indexing wastes embedding compute.
- **Decision**: Combine code-aware camelCase/snake_case tokenization, 128-dim unigram/bigram vectors, IDF-weighted BM25, Reciprocal Rank Fusion (`k=60`), and a cross-signal symbol/path reranker, backed by content-hash embedding deduplication, incremental commit indexing, and mandatory `(organization_id, repository_id, is_stale=false)` ACL filtering.
- **Consequences**: Verified on 100-question benchmark achieving `Recall@1=94.0%`, `Recall@5=100.0%`, `MRR=0.97`, `nDCG@5=0.9779`, `0` cross-tenant leaks, and `0` stale-commit leaks.
