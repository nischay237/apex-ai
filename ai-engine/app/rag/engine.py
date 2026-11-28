from __future__ import annotations

import hashlib
import json
import math
import re
import sqlite3
import time
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

from app.core.schemas import RepoCitation

TOKEN_RE = re.compile(r"[A-Za-z_][A-Za-z0-9_]{1,}")
CAMEL_SPLIT_RE = re.compile(r"([a-z0-9])([A-Z])")
SYMBOL_RE = re.compile(
    r"^\s*(?:public\s+|private\s+|protected\s+)?(?:class|interface|record|enum|def|async\s+def|function|export\s+function)\s+([A-Za-z_][A-Za-z0-9_]*)"
)

EMBEDDING_VERSION = "apex-hybrid-v2-bm25-rerank"


def tokenize_code(text: str) -> list[str]:
    """Code-aware tokenizer splitting camelCase and snake_case identifiers."""
    spaced = CAMEL_SPLIT_RE.sub(r"\1 \2", text).replace("_", " ").replace("/", " ").replace(".", " ")
    return [tok.lower() for tok in TOKEN_RE.findall(spaced)]


@dataclass
class IndexedChunk:
    chunk_id: str
    organization_id: str
    repository_id: str
    file_path: str
    commit_sha: str
    line_start: int
    line_end: int
    language: str
    symbol_name: str
    content: str
    content_hash: str
    embedding_version: str
    embedding: list[float]
    token_counts: Counter[str]
    is_stale: bool = False

    @property
    def tokens(self) -> set[str]:
        return set(self.token_counts.keys())


def deterministic_embed(text: str, dims: int = 128) -> list[float]:
    """
    Deterministic code-aware hashed semantic vector (unigrams + bigrams) for reproducible local execution.
    When an external embedding provider + pgvector is configured, 1536-dim embeddings are stored.
    """
    vec = [0.0] * dims
    tokens = tokenize_code(text)
    if not tokens:
        return vec
    features = list(tokens) + [f"{tokens[i]}_{tokens[i + 1]}" for i in range(len(tokens) - 1)]
    for feat in features:
        digest = hashlib.sha256(feat.encode("utf-8")).digest()
        idx = int.from_bytes(digest[:2], "big") % dims
        sign = 1.0 if (digest[2] & 1) == 0 else -1.0
        vec[idx] += sign
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [v / norm for v in vec]


def cosine_similarity(a: list[float], b: list[float]) -> float:
    return sum(x * y for x, y in zip(a, b, strict=False))


def detect_language(file_path: str) -> str:
    ext = file_path.rsplit(".", 1)[-1].lower() if "." in file_path else ""
    return {
        "java": "java",
        "py": "python",
        "ts": "typescript",
        "tsx": "typescript",
        "js": "javascript",
        "sql": "sql",
        "yml": "yaml",
        "yaml": "yaml",
        "md": "markdown",
        "xml": "xml",
        "json": "json",
    }.get(ext, "text")


class CodeChunker:
    """Line-range and symbol-aware repository chunker preserving verifiable source citations."""

    def __init__(self, max_lines: int = 45, overlap: int = 8) -> None:
        self.max_lines = max_lines
        self.overlap = overlap

    def chunk_file(
        self,
        organization_id: str,
        repository_id: str,
        file_path: str,
        content: str,
        commit_sha: str,
        existing_embeddings: dict[str, list[float]] | None = None,
    ) -> list[IndexedChunk]:
        lines = content.splitlines()
        if not lines:
            return []
        chunks: list[IndexedChunk] = []
        lang = detect_language(file_path)
        step = max(1, self.max_lines - self.overlap)
        chunk_idx = 0
        for start in range(0, len(lines), step):
            end = min(len(lines), start + self.max_lines)
            slice_lines = lines[start:end]
            text = "\n".join(slice_lines)
            symbol = ""
            for line in slice_lines:
                m = SYMBOL_RE.match(line)
                if m:
                    symbol = m.group(1)
                    break
            full_text = f"{file_path} {symbol} {text}"
            content_hash = hashlib.sha256(full_text.encode("utf-8")).hexdigest()
            chunk_id = hashlib.sha256(
                f"{organization_id}:{repository_id}:{file_path}:{commit_sha}:{chunk_idx}".encode("utf-8")
            ).hexdigest()[:24]

            # Content-hash deduplication: reuse cached embedding if identical content was already embedded
            embedding = (
                existing_embeddings[content_hash]
                if existing_embeddings and content_hash in existing_embeddings
                else deterministic_embed(full_text)
            )
            chunks.append(
                IndexedChunk(
                    chunk_id=chunk_id,
                    organization_id=organization_id,
                    repository_id=repository_id,
                    file_path=file_path,
                    commit_sha=commit_sha,
                    line_start=start + 1,
                    line_end=end,
                    language=lang,
                    symbol_name=symbol,
                    content=text,
                    content_hash=content_hash,
                    embedding_version=EMBEDDING_VERSION,
                    embedding=embedding,
                    token_counts=Counter(tokenize_code(full_text)),
                    is_stale=False,
                )
            )
            chunk_idx += 1
            if end >= len(lines):
                break
        return chunks


class HybridRagEngine:
    """
    Enterprise Hybrid RAG Engine combining:
      - Dense vector cosine similarity + BM25 IDF-weighted lexical scoring via Reciprocal Rank Fusion (RRF)
      - Cross-signal Reranker (exact symbol match + file path affinity + phrase overlap)
      - Mandatory organization_id + repository_id ACL isolation
      - Incremental commit indexing & content-hash embedding deduplication
      - Optional durable SQLite persistence (survives restarts) + TTL query cache
    """

    def __init__(self, db_path: str | Path | None = None, cache_ttl_seconds: float = 60.0) -> None:
        self.chunker = CodeChunker()
        self._chunks: list[IndexedChunk] = []
        self._embedding_cache: dict[str, list[float]] = {}
        self._query_cache: dict[tuple[str, str, str, int], tuple[float, list[RepoCitation]]] = {}
        self._cache_ttl = cache_ttl_seconds
        self.db_path = Path(db_path) if db_path else None
        if self.db_path:
            self._init_sqlite()
            self._load_sqlite()

    def _init_sqlite(self) -> None:
        assert self.db_path is not None
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        with sqlite3.connect(str(self.db_path)) as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS rag_chunks (
                    chunk_id TEXT PRIMARY KEY,
                    organization_id TEXT NOT NULL,
                    repository_id TEXT NOT NULL,
                    file_path TEXT NOT NULL,
                    commit_sha TEXT NOT NULL,
                    line_start INTEGER NOT NULL,
                    line_end INTEGER NOT NULL,
                    language TEXT NOT NULL,
                    symbol_name TEXT NOT NULL,
                    content TEXT NOT NULL,
                    content_hash TEXT NOT NULL,
                    embedding_version TEXT NOT NULL,
                    embedding_json TEXT NOT NULL,
                    is_stale INTEGER NOT NULL DEFAULT 0
                )
                """
            )

    def _load_sqlite(self) -> None:
        assert self.db_path is not None
        with sqlite3.connect(str(self.db_path)) as conn:
            rows = conn.execute(
                """
                SELECT chunk_id, organization_id, repository_id, file_path, commit_sha,
                       line_start, line_end, language, symbol_name, content, content_hash,
                       embedding_version, embedding_json, is_stale
                FROM rag_chunks
                """
            ).fetchall()
        for r in rows:
            emb = json.loads(r[12])
            full_text = f"{r[3]} {r[8]} {r[9]}"
            chunk = IndexedChunk(
                chunk_id=r[0],
                organization_id=r[1],
                repository_id=r[2],
                file_path=r[3],
                commit_sha=r[4],
                line_start=r[5],
                line_end=r[6],
                language=r[7],
                symbol_name=r[8],
                content=r[9],
                content_hash=r[10],
                embedding_version=r[11],
                embedding=emb,
                token_counts=Counter(tokenize_code(full_text)),
                is_stale=bool(r[13]),
            )
            self._chunks.append(chunk)
            self._embedding_cache[chunk.content_hash] = emb

    def _persist_chunks(self, org_id: str, repo_id: str, new_chunks: list[IndexedChunk], stale_paths: set[str] | None = None) -> None:
        if not self.db_path:
            return
        with sqlite3.connect(str(self.db_path)) as conn:
            if stale_paths is None:
                conn.execute(
                    "UPDATE rag_chunks SET is_stale = 1 WHERE organization_id = ? AND repository_id = ?",
                    (org_id, repo_id),
                )
            else:
                for p in stale_paths:
                    conn.execute(
                        "UPDATE rag_chunks SET is_stale = 1 WHERE organization_id = ? AND repository_id = ? AND file_path = ?",
                        (org_id, repo_id, p),
                    )
            for c in new_chunks:
                conn.execute(
                    """
                    INSERT OR REPLACE INTO rag_chunks
                    (chunk_id, organization_id, repository_id, file_path, commit_sha, line_start, line_end,
                     language, symbol_name, content, content_hash, embedding_version, embedding_json, is_stale)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
                    """,
                    (
                        c.chunk_id, c.organization_id, c.repository_id, c.file_path, c.commit_sha,
                        c.line_start, c.line_end, c.language, c.symbol_name, c.content, c.content_hash,
                        c.embedding_version, json.dumps(c.embedding),
                    ),
                )

    def _invalidate_cache(self, organization_id: str, repository_id: str) -> None:
        for k in [key for key in self._query_cache if key[0] == organization_id and key[1] == repository_id]:
            self._query_cache.pop(k, None)

    def index_repository(
        self,
        organization_id: str,
        repository_id: str,
        files: dict[str, str],
        commit_sha: str,
    ) -> dict[str, int | str]:
        stale_marked = 0
        for existing in self._chunks:
            if (
                existing.organization_id == organization_id
                and existing.repository_id == repository_id
                and not existing.is_stale
            ):
                existing.is_stale = True
                stale_marked += 1

        reused_embeddings = 0
        new_chunks: list[IndexedChunk] = []
        for path, content in files.items():
            file_chunks = self.chunker.chunk_file(
                organization_id, repository_id, path, content, commit_sha, self._embedding_cache
            )
            for fc in file_chunks:
                if fc.content_hash in self._embedding_cache:
                    reused_embeddings += 1
                else:
                    self._embedding_cache[fc.content_hash] = fc.embedding
            new_chunks.extend(file_chunks)

        self._chunks.extend(new_chunks)
        self._persist_chunks(organization_id, repository_id, new_chunks, stale_paths=None)
        self._invalidate_cache(organization_id, repository_id)
        return {
            "indexed_files": len(files),
            "indexed_chunks": len(new_chunks),
            "stale_chunks_invalidated": stale_marked,
            "dedup_embeddings_reused": reused_embeddings,
            "embedding_version": EMBEDDING_VERSION,
            "commit_sha": commit_sha,
        }

    def index_incremental(
        self,
        organization_id: str,
        repository_id: str,
        modified_files: dict[str, str],
        deleted_paths: list[str] | None,
        commit_sha: str,
    ) -> dict[str, int | str]:
        """Incrementally re-indexes only modified/deleted files without touching unchanged files."""
        affected = set(modified_files.keys()) | set(deleted_paths or [])
        stale_marked = 0
        for existing in self._chunks:
            if (
                existing.organization_id == organization_id
                and existing.repository_id == repository_id
                and not existing.is_stale
                and existing.file_path in affected
            ):
                existing.is_stale = True
                stale_marked += 1

        new_chunks: list[IndexedChunk] = []
        for path, content in modified_files.items():
            file_chunks = self.chunker.chunk_file(
                organization_id, repository_id, path, content, commit_sha, self._embedding_cache
            )
            for fc in file_chunks:
                self._embedding_cache.setdefault(fc.content_hash, fc.embedding)
            new_chunks.extend(file_chunks)

        self._chunks.extend(new_chunks)
        self._persist_chunks(organization_id, repository_id, new_chunks, stale_paths=affected)
        self._invalidate_cache(organization_id, repository_id)
        return {
            "modified_files": len(modified_files),
            "deleted_files": len(deleted_paths or []),
            "indexed_chunks": len(new_chunks),
            "stale_chunks_invalidated": stale_marked,
            "commit_sha": commit_sha,
        }

    def search(
        self,
        organization_id: str,
        repository_id: str,
        query: str,
        top_k: int = 6,
    ) -> list[RepoCitation]:
        cache_key = (organization_id, repository_id, query.strip().lower(), top_k)
        cached = self._query_cache.get(cache_key)
        if cached and (time.monotonic() - cached[0]) < self._cache_ttl:
            return list(cached[1])

        candidates = [
            c
            for c in self._chunks
            if c.organization_id == organization_id
            and c.repository_id == repository_id
            and not c.is_stale
        ]
        if not candidates:
            return []

        q_vec = deterministic_embed(query)
        q_tokens = tokenize_code(query)
        q_token_set = set(q_tokens)

        # Compute BM25 (k1=1.5, b=0.75) across active candidate corpus
        n_docs = len(candidates)
        avg_dl = sum(sum(c.token_counts.values()) for c in candidates) / max(1, n_docs)
        df: Counter[str] = Counter()
        for c in candidates:
            for tok in q_token_set:
                if tok in c.token_counts:
                    df[tok] += 1

        def bm25_score(chunk: IndexedChunk) -> float:
            dl = sum(chunk.token_counts.values())
            score = 0.0
            k1, b = 1.5, 0.75
            for tok in q_token_set:
                tf = chunk.token_counts.get(tok, 0)
                if tf == 0:
                    continue
                idf = math.log(1.0 + (n_docs - df[tok] + 0.5) / (df[tok] + 0.5))
                score += idf * ((tf * (k1 + 1.0)) / (tf + k1 * (1.0 - b + b * dl / max(1.0, avg_dl))))
            return score

        sem_scores = {c.chunk_id: cosine_similarity(q_vec, c.embedding) for c in candidates}
        bm25_scores = {c.chunk_id: bm25_score(c) for c in candidates}

        sem_ranked = sorted(candidates, key=lambda c: sem_scores[c.chunk_id], reverse=True)
        lex_ranked = sorted(candidates, key=lambda c: bm25_scores[c.chunk_id], reverse=True)

        # Stage 1: Reciprocal Rank Fusion (k=60)
        rrf_scores: dict[str, float] = {}
        chunk_by_id = {c.chunk_id: c for c in candidates}
        for rank, c in enumerate(sem_ranked, start=1):
            rrf_scores[c.chunk_id] = rrf_scores.get(c.chunk_id, 0.0) + 1.0 / (60.0 + rank)
        for rank, c in enumerate(lex_ranked, start=1):
            weight = 1.6 if bm25_scores[c.chunk_id] > 0 else 0.1
            rrf_scores[c.chunk_id] = rrf_scores.get(c.chunk_id, 0.0) + weight / (60.0 + rank)

        # Stage 2: Cross-Signal Reranker on top-20 fused candidates (symbol + path + BM25 density)
        shortlist = sorted(rrf_scores.keys(), key=lambda cid: rrf_scores[cid], reverse=True)[: max(20, top_k * 3)]
        reranked: dict[str, float] = {}
        q_lower = query.lower()
        for cid in shortlist:
            c = chunk_by_id[cid]
            base = rrf_scores[cid]
            sym_tokens = set(tokenize_code(c.symbol_name))
            path_tokens = set(tokenize_code(c.file_path))
            sym_bonus = 0.035 if (sym_tokens and sym_tokens & q_token_set) else 0.0
            path_bonus = 0.025 * (len(path_tokens & q_token_set) / max(1, len(q_token_set)))
            exact_phrase_bonus = 0.03 if (c.symbol_name and c.symbol_name.lower() in q_lower) else 0.0
            norm_bm25 = min(0.05, bm25_scores[cid] * 0.004)
            reranked[cid] = base + sym_bonus + path_bonus + exact_phrase_bonus + norm_bm25

        top_ids = sorted(reranked.keys(), key=lambda cid: reranked[cid], reverse=True)[:top_k]
        results: list[RepoCitation] = []
        for cid in top_ids:
            c = chunk_by_id[cid]
            results.append(
                RepoCitation(
                    file_path=c.file_path,
                    line_start=c.line_start,
                    line_end=c.line_end,
                    commit_sha=c.commit_sha,
                    score=round(reranked[cid], 4),
                    snippet=c.content[:400],
                    verified=False,
                )
            )
        self._query_cache[cache_key] = (time.monotonic(), results)
        return results

    def chunk_count(self, organization_id: str, repository_id: str) -> int:
        return sum(
            1
            for c in self._chunks
            if c.organization_id == organization_id and c.repository_id == repository_id and not c.is_stale
        )

    def seed_default_runbooks(self, organization_id: str) -> None:
        runbooks = {
            "runbooks/high-latency-db-pool.md": (
                "# Runbook: High API Latency & HikariCP Pool Exhaustion\n"
                "Symptoms: HTTP 503/504, p95 > 1500ms, HikariPool connection timeout after deployment.\n"
                "Checks: Correlate recent Flyway migration or missing index on employees table.\n"
                "Authorized Recovery: Roll back staging deployment to previous healthy digest and verify /actuator/health.\n"
            ),
            "runbooks/jwt-auth-500-spike.md": (
                "# Runbook: JWT Authentication 401/500 Spike\n"
                "Symptoms: Sudden spike in 401/500 on /api/v1/employees after config change.\n"
                "Checks: Verify APEX_JWT_SIGNING_SECRET length >= 32 bytes and issuer claim alignment.\n"
                "Authorized Recovery: Roll back deployment or restore secret mount after ADMIN approval.\n"
            ),
            "runbooks/oom-killed-container.md": (
                "# Runbook: Container OOMKilled (Exit Code 137)\n"
                "Symptoms: Pod/container restarts with exit code 137 under load.\n"
                "Checks: Inspect JVM -XX:MaxRAMPercentage and heap dumps.\n"
                "Authorized Recovery: Roll back release and increase container memory limit via approved manifest.\n"
            ),
        }
        self.index_repository(organization_id, "runbooks", runbooks, commit_sha="runbook-v1")


def build_pgvector_hybrid_sql() -> str:
    """Canonical PostgreSQL 17 + pgvector HNSW + tsvector RRF query with mandatory ACL filters."""
    return """
    WITH semantic AS (
        SELECT id, file_path, line_start, line_end, commit_sha, content,
               ROW_NUMBER() OVER (ORDER BY embedding <=> :query_embedding::vector) AS r_sem
        FROM apex.repository_chunks
        WHERE organization_id = :organization_id
          AND repository_id = :repository_id
          AND is_stale = FALSE
        LIMIT 25
    ),
    lexical AS (
        SELECT id, file_path, line_start, line_end, commit_sha, content,
               ROW_NUMBER() OVER (ORDER BY ts_rank_cd(search_tsv, plainto_tsquery('english', :query_text)) DESC) AS r_lex
        FROM apex.repository_chunks
        WHERE organization_id = :organization_id
          AND repository_id = :repository_id
          AND is_stale = FALSE
          AND search_tsv @@ plainto_tsquery('english', :query_text)
        LIMIT 25
    )
    SELECT COALESCE(s.file_path, l.file_path) AS file_path,
           COALESCE(s.line_start, l.line_start) AS line_start,
           COALESCE(s.line_end, l.line_end) AS line_end,
           COALESCE(s.commit_sha, l.commit_sha) AS commit_sha,
           COALESCE(s.content, l.content) AS content,
           (COALESCE(1.0 / (60 + s.r_sem), 0.0) + COALESCE(1.0 / (60 + l.r_lex), 0.0)) AS rrf_score
    FROM semantic s
    FULL OUTER JOIN lexical l ON s.id = l.id
    ORDER BY rrf_score DESC
    LIMIT :top_k;
    """
