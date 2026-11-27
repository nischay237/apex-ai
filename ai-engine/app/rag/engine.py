from __future__ import annotations

import hashlib
import math
import re
from dataclasses import dataclass
from typing import Iterable

from app.core.schemas import RepoCitation

TOKEN_RE = re.compile(r"[A-Za-z_][A-Za-z0-9_]{1,}")
SYMBOL_RE = re.compile(r"^\s*(?:public\s+|private\s+|protected\s+)?(?:class|interface|record|enum|def|async\s+def|function|export\s+function)\s+([A-Za-z_][A-Za-z0-9_]*)")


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
    embedding: list[float]
    tokens: set[str]
    is_stale: bool = False


def deterministic_embed(text: str, dims: int = 64) -> list[float]:
    """
    Lightweight deterministic hashed semantic vector for offline/local execution.
    When an external embedding provider + pgvector is configured, real 1536-dim embeddings are stored.
    """
    vec = [0.0] * dims
    tokens = TOKEN_RE.findall(text.lower())
    if not tokens:
        return vec
    for tok in tokens:
        digest = hashlib.sha256(tok.encode("utf-8")).digest()
        idx = int.from_bytes(digest[:2], "big") % dims
        sign = 1.0 if (digest[2] & 1) == 0 else -1.0
        vec[idx] += sign
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [v / norm for v in vec]


def cosine_similarity(a: list[float], b: list[float]) -> float:
    return sum(x * y for x, y in zip(a, b))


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
            content_hash = hashlib.sha256(text.encode("utf-8")).hexdigest()
            chunk_id = hashlib.sha256(
                f"{organization_id}:{repository_id}:{file_path}:{commit_sha}:{chunk_idx}".encode("utf-8")
            ).hexdigest()[:24]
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
                    embedding=deterministic_embed(f"{file_path} {symbol} {text}"),
                    tokens=set(TOKEN_RE.findall(f"{file_path} {symbol} {text}".lower())),
                    is_stale=False,
                )
            )
            chunk_idx += 1
            if end >= len(lines):
                break
        return chunks


class HybridRagEngine:
    """
    Repository & Runbook Knowledge Engine combining semantic vector similarity
    and lexical keyword scoring via Reciprocal Rank Fusion (RRF), strictly enforcing:
    - Mandatory organization_id + repository_id ACL isolation
    - Commit-SHA staleness invalidation
    - Mandatory source citations (file_path:line_start-line_end@commit_sha)
    """

    def __init__(self) -> None:
        self.chunker = CodeChunker()
        self._chunks: list[IndexedChunk] = []

    def index_repository(
        self,
        organization_id: str,
        repository_id: str,
        files: dict[str, str],
        commit_sha: str,
    ) -> dict[str, int | str]:
        # Mark prior commit chunks for this org+repo as stale so outdated code is never retrieved
        stale_marked = 0
        for existing in self._chunks:
            if (
                existing.organization_id == organization_id
                and existing.repository_id == repository_id
                and not existing.is_stale
            ):
                existing.is_stale = True
                stale_marked += 1

        new_chunks: list[IndexedChunk] = []
        for path, content in files.items():
            new_chunks.extend(
                self.chunker.chunk_file(organization_id, repository_id, path, content, commit_sha)
            )
        self._chunks.extend(new_chunks)
        return {
            "indexed_files": len(files),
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
        # Strict ACL filtering at retrieval boundary — cross-tenant chunks are never visible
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
        q_tokens = set(TOKEN_RE.findall(query.lower()))

        sem_ranked = sorted(
            candidates, key=lambda c: cosine_similarity(q_vec, c.embedding), reverse=True
        )
        lex_ranked = sorted(
            candidates,
            key=lambda c: len(q_tokens & c.tokens) / max(1, len(q_tokens)),
            reverse=True,
        )

        # Reciprocal Rank Fusion (RRF, k=60)
        rrf_scores: dict[str, float] = {}
        chunk_by_id = {c.chunk_id: c for c in candidates}
        for rank, c in enumerate(sem_ranked, start=1):
            rrf_scores[c.chunk_id] = rrf_scores.get(c.chunk_id, 0.0) + 1.0 / (60.0 + rank)
        for rank, c in enumerate(lex_ranked, start=1):
            overlap = len(q_tokens & c.tokens)
            boost = 1.5 if overlap > 0 else 0.2
            rrf_scores[c.chunk_id] = rrf_scores.get(c.chunk_id, 0.0) + boost / (60.0 + rank)

        top_ids = sorted(rrf_scores.keys(), key=lambda cid: rrf_scores[cid], reverse=True)[:top_k]
        results: list[RepoCitation] = []
        for cid in top_ids:
            c = chunk_by_id[cid]
            results.append(
                RepoCitation(
                    file_path=c.file_path,
                    line_start=c.line_start,
                    line_end=c.line_end,
                    commit_sha=c.commit_sha,
                    score=round(rrf_scores[cid], 4),
                    snippet=c.content[:400],
                    verified=False,  # Must be verified against workspace file before claiming truth
                )
            )
        return results

    def chunk_count(self, organization_id: str, repository_id: str) -> int:
        return sum(
            1
            for c in self._chunks
            if c.organization_id == organization_id and c.repository_id == repository_id and not c.is_stale
        )

    def seed_default_runbooks(self, organization_id: str) -> None:
        """Seeds operational SRE runbooks under a dedicated runbooks repository scope."""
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
