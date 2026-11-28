from __future__ import annotations

import ast
import re
from collections import deque
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

NodeKind = Literal[
    "module",
    "package",
    "class",
    "function",
    "api",
    "entity",
    "test",
    "external_service",
]

EdgeRelation = Literal[
    "IMPORTS",
    "DEFINES",
    "EXPOSES",
    "TESTS",
    "USES_SERVICE",
    "PERSISTS",
]

EXTERNAL_SERVICE_TOKENS: dict[str, str] = {
    "psycopg": "PostgreSQL",
    "sqlalchemy": "PostgreSQL / SQL",
    "postgresql": "PostgreSQL",
    "redis": "Redis",
    "kafka": "Apache Kafka",
    "openai": "OpenAI API",
    "anthropic": "Anthropic API",
    "langfuse": "Langfuse",
    "opentelemetry": "OpenTelemetry",
    "httpx": "HTTP External Client",
    "github": "GitHub API",
}

SUPPORTED_EXTENSIONS = {".py", ".java", ".ts", ".tsx", ".js", ".jsx"}


class RepoGraphNode(BaseModel):
    id: str
    label: str
    kind: NodeKind
    file_path: str | None = None
    language: str | None = None
    line: int | None = None
    metadata: dict[str, str] = Field(default_factory=dict)


class RepoGraphEdge(BaseModel):
    id: str
    source: str
    target: str
    relation: EdgeRelation


class RepoImpactAnalysis(BaseModel):
    target_id: str
    incoming_dependencies: list[str] = Field(default_factory=list)
    outgoing_dependencies: list[str] = Field(default_factory=list)
    impacted_files: list[str] = Field(default_factory=list)
    related_tests: list[str] = Field(default_factory=list)
    affected_apis: list[str] = Field(default_factory=list)


class RepoIntelligenceGraph(BaseModel):
    organization_id: str
    repository_id: str
    indexing_status: Literal["COMPLETE", "PARTIAL", "EMPTY"]
    supported_languages: list[str] = Field(default_factory=lambda: ["Python (AST)", "Java", "TypeScript/JS"])
    analyzed_files: int = 0
    unsupported_files: list[str] = Field(default_factory=list)
    nodes: list[RepoGraphNode] = Field(default_factory=list)
    edges: list[RepoGraphEdge] = Field(default_factory=list)
    impact: RepoImpactAnalysis | None = None


class RepositoryGraphAnalyzer:
    """
    Deterministic AST (Python) & structural (Java, TypeScript/JS) repository dependency
    and change-impact analyzer. Never fabricates edges; explicitly marks unsupported files.
    """

    def analyze(
        self,
        organization_id: str,
        repository_id: str,
        files: dict[str, str],
        focus_path: str | None = None,
    ) -> RepoIntelligenceGraph:
        if not files:
            return RepoIntelligenceGraph(
                organization_id=organization_id,
                repository_id=repository_id,
                indexing_status="EMPTY",
            )

        nodes_by_id: dict[str, RepoGraphNode] = {}
        edges_by_key: dict[tuple[str, str, str], RepoGraphEdge] = {}
        unsupported: list[str] = []
        analyzed = 0

        # Normalize paths with forward slashes
        norm_files = {p.replace("\\", "/"): content for p, content in files.items()}
        known_modules = self._build_module_lookup(norm_files)

        def add_node(node: RepoGraphNode) -> None:
            if node.id not in nodes_by_id:
                nodes_by_id[node.id] = node

        def add_edge(source: str, target: str, relation: EdgeRelation) -> None:
            if source == target:
                return
            key = (source, target, relation)
            if key not in edges_by_key:
                edges_by_key[key] = RepoGraphEdge(
                    id=f"e:{len(edges_by_key) + 1}",
                    source=source,
                    target=target,
                    relation=relation,
                )

        for rel_path, content in sorted(norm_files.items()):
            ext = Path(rel_path).suffix.lower()
            if ext not in SUPPORTED_EXTENSIONS:
                unsupported.append(rel_path)
                continue

            analyzed += 1
            if ext == ".py":
                self._analyze_python(rel_path, content, known_modules, add_node, add_edge)
            elif ext == ".java":
                self._analyze_java(rel_path, content, known_modules, add_node, add_edge)
            else:
                self._analyze_typescript(rel_path, content, known_modules, add_node, add_edge)

        status: Literal["COMPLETE", "PARTIAL", "EMPTY"] = (
            "EMPTY" if analyzed == 0 else "PARTIAL" if unsupported else "COMPLETE"
        )
        graph = RepoIntelligenceGraph(
            organization_id=organization_id,
            repository_id=repository_id,
            indexing_status=status,
            analyzed_files=analyzed,
            unsupported_files=unsupported,
            nodes=list(nodes_by_id.values()),
            edges=list(edges_by_key.values()),
        )

        if focus_path:
            graph.impact = self.compute_impact(graph, focus_path)
        return graph

    def compute_impact(self, graph: RepoIntelligenceGraph, target: str) -> RepoImpactAnalysis:
        norm_target = target.replace("\\", "/").strip()
        target_node = next(
            (
                n
                for n in graph.nodes
                if n.id == norm_target
                or n.file_path == norm_target
                or n.label == norm_target
                or (n.file_path and n.file_path.endswith(norm_target))
            ),
            None,
        )
        if not target_node:
            return RepoImpactAnalysis(target_id=norm_target)

        nodes_by_id = {n.id: n for n in graph.nodes}
        outgoing_adj: dict[str, list[str]] = {}
        incoming_adj: dict[str, list[str]] = {}
        for edge in graph.edges:
            outgoing_adj.setdefault(edge.source, []).append(edge.target)
            incoming_adj.setdefault(edge.target, []).append(edge.source)

        def bfs(adj: dict[str, list[str]], start: str) -> list[str]:
            visited: set[str] = {start}
            queue: deque[str] = deque([start])
            order: list[str] = []
            while queue:
                cur = queue.popleft()
                for nxt in adj.get(cur, []):
                    if nxt not in visited:
                        visited.add(nxt)
                        order.append(nxt)
                        queue.append(nxt)
            return order

        upstream = bfs(incoming_adj, target_node.id)
        downstream = bfs(outgoing_adj, target_node.id)
        touched_ids = [target_node.id, *upstream, *downstream]

        impacted_files = sorted(
            {
                nodes_by_id[nid].file_path
                for nid in touched_ids
                if nid in nodes_by_id and nodes_by_id[nid].file_path
            }
        )
        related_tests = sorted(
            {
                nodes_by_id[nid].label
                for nid in touched_ids
                if nid in nodes_by_id and nodes_by_id[nid].kind == "test"
            }
        )
        affected_apis = sorted(
            {
                nodes_by_id[nid].label
                for nid in touched_ids
                if nid in nodes_by_id and nodes_by_id[nid].kind == "api"
            }
        )

        return RepoImpactAnalysis(
            target_id=target_node.id,
            incoming_dependencies=upstream,
            outgoing_dependencies=downstream,
            impacted_files=impacted_files,
            related_tests=related_tests,
            affected_apis=affected_apis,
        )

    def _build_module_lookup(self, files: dict[str, str]) -> dict[str, str]:
        lookup: dict[str, str] = {}
        for path in files:
            no_ext = re.sub(r"\.[^.]+$", "", path)
            stem = Path(path).stem
            dotted = no_ext.replace("/", ".")
            lookup[dotted] = f"file:{path}"
            lookup[no_ext] = f"file:{path}"
            lookup[stem] = f"file:{path}"
            # Java package-relative class name
            if path.endswith(".java") and "java/" in path:
                java_fqn = no_ext.split("java/", 1)[1].replace("/", ".")
                lookup[java_fqn] = f"file:{path}"
        return lookup

    def _detect_external_service(self, token: str) -> str | None:
        low = token.lower()
        for key, label in EXTERNAL_SERVICE_TOKENS.items():
            if key in low:
                return label
        return None

    def _analyze_python(
        self,
        rel_path: str,
        content: str,
        known_modules: dict[str, str],
        add_node,
        add_edge,
    ) -> None:
        is_test = Path(rel_path).name.startswith("test_") or "/tests/" in f"/{rel_path}"
        mod_id = f"file:{rel_path}"
        add_node(
            RepoGraphNode(
                id=mod_id,
                label=Path(rel_path).name,
                kind="test" if is_test else "module",
                file_path=rel_path,
                language="python",
                line=1,
            )
        )

        try:
            tree = ast.parse(content, filename=rel_path)
        except SyntaxError:
            return

        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    self._link_import(mod_id, alias.name, is_test, known_modules, add_node, add_edge)
            elif isinstance(node, ast.ImportFrom) and node.module:
                self._link_import(mod_id, node.module, is_test, known_modules, add_node, add_edge)
            elif isinstance(node, ast.ClassDef):
                bases = [ast.unparse(b) if hasattr(ast, "unparse") else "" for b in node.bases]
                is_entity = any(b in {"Base", "SQLModel", "BaseModel", "DeclarativeBase"} for b in bases)
                cls_id = f"class:{rel_path}:{node.name}"
                add_node(
                    RepoGraphNode(
                        id=cls_id,
                        label=node.name,
                        kind="entity" if is_entity else "class",
                        file_path=rel_path,
                        language="python",
                        line=node.lineno,
                    )
                )
                add_edge(mod_id, cls_id, "PERSISTS" if is_entity else "DEFINES")
            elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                # Detect FastAPI / Flask route decorators
                for dec in node.decorator_list:
                    if isinstance(dec, ast.Call) and isinstance(dec.func, ast.Attribute):
                        method = dec.func.attr.upper()
                        if method in {"GET", "POST", "PUT", "PATCH", "DELETE"}:
                            route_path = "/"
                            if dec.args and isinstance(dec.args[0], ast.Constant) and isinstance(dec.args[0].value, str):
                                route_path = dec.args[0].value
                            api_id = f"api:{method}:{route_path}"
                            add_node(
                                RepoGraphNode(
                                    id=api_id,
                                    label=f"{method} {route_path}",
                                    kind="api",
                                    file_path=rel_path,
                                    language="python",
                                    line=node.lineno,
                                )
                            )
                            add_edge(mod_id, api_id, "EXPOSES")

    def _analyze_java(
        self,
        rel_path: str,
        content: str,
        known_modules: dict[str, str],
        add_node,
        add_edge,
    ) -> None:
        is_test = rel_path.endswith("Test.java") or rel_path.endswith("IT.java") or "/test/" in f"/{rel_path}"
        mod_id = f"file:{rel_path}"
        add_node(
            RepoGraphNode(
                id=mod_id,
                label=Path(rel_path).name,
                kind="test" if is_test else "module",
                file_path=rel_path,
                language="java",
                line=1,
            )
        )

        # Imports
        for match in re.finditer(r"^\s*import\s+(?:static\s+)?([\w.]+);", content, re.MULTILINE):
            self._link_import(mod_id, match.group(1), is_test, known_modules, add_node, add_edge)

        # Entity / Class definitions
        is_entity_file = "@Entity" in content or "@Table" in content
        for match in re.finditer(r"\b(?:class|interface|record)\s+([A-Z]\w*)", content):
            cls_name = match.group(1)
            line_no = content[: match.start()].count("\n") + 1
            cls_id = f"class:{rel_path}:{cls_name}"
            add_node(
                RepoGraphNode(
                    id=cls_id,
                    label=cls_name,
                    kind="entity" if is_entity_file else "class",
                    file_path=rel_path,
                    language="java",
                    line=line_no,
                )
            )
            add_edge(mod_id, cls_id, "PERSISTS" if is_entity_file else "DEFINES")

        # Spring MVC mappings
        base_match = re.search(r'@RequestMapping\(\s*(?:value\s*=\s*)?"([^"]+)"', content)
        base_path = base_match.group(1).rstrip("/") if base_match else ""
        for match in re.finditer(
            r'@(Get|Post|Put|Patch|Delete)Mapping(?:\(\s*(?:value\s*=\s*)?"([^"]*)")?',
            content,
        ):
            method = match.group(1).upper()
            sub = match.group(2) or ""
            full_path = f"{base_path}{sub}" or "/"
            line_no = content[: match.start()].count("\n") + 1
            api_id = f"api:{method}:{full_path}"
            add_node(
                RepoGraphNode(
                    id=api_id,
                    label=f"{method} {full_path}",
                    kind="api",
                    file_path=rel_path,
                    language="java",
                    line=line_no,
                )
            )
            add_edge(mod_id, api_id, "EXPOSES")

    def _analyze_typescript(
        self,
        rel_path: str,
        content: str,
        known_modules: dict[str, str],
        add_node,
        add_edge,
    ) -> None:
        is_test = bool(re.search(r"\.(test|spec)\.[jt]sx?$", rel_path))
        mod_id = f"file:{rel_path}"
        add_node(
            RepoGraphNode(
                id=mod_id,
                label=Path(rel_path).name,
                kind="test" if is_test else "module",
                file_path=rel_path,
                language="typescript",
                line=1,
            )
        )

        for match in re.finditer(r"""from\s+['"]([^'"]+)['"]""", content):
            spec = match.group(1)
            cleaned = spec.replace("@/", "src/").lstrip("./")
            self._link_import(mod_id, cleaned, is_test, known_modules, add_node, add_edge)

        for match in re.finditer(r"\bexport\s+(?:async\s+)?(?:function|class)\s+([A-Za-z_]\w*)", content):
            sym = match.group(1)
            line_no = content[: match.start()].count("\n") + 1
            sym_id = f"fn:{rel_path}:{sym}"
            add_node(
                RepoGraphNode(
                    id=sym_id,
                    label=sym,
                    kind="function",
                    file_path=rel_path,
                    language="typescript",
                    line=line_no,
                )
            )
            add_edge(mod_id, sym_id, "DEFINES")

    def _link_import(
        self,
        source_id: str,
        imported: str,
        is_test: bool,
        known_modules: dict[str, str],
        add_node,
        add_edge,
    ) -> None:
        stem = imported.split(".")[-1].split("/")[-1]
        target_id = known_modules.get(imported) or known_modules.get(stem)
        if target_id and target_id != source_id:
            add_edge(source_id, target_id, "TESTS" if is_test else "IMPORTS")
            return

        ext_label = self._detect_external_service(imported)
        if ext_label:
            svc_id = f"svc:{ext_label.lower().replace(' ', '_')}"
            add_node(
                RepoGraphNode(
                    id=svc_id,
                    label=ext_label,
                    kind="external_service",
                    metadata={"import": imported},
                )
            )
            add_edge(source_id, svc_id, "USES_SERVICE")


class RepositoryGraphStore:
    """Tenant-isolated store holding analyzed repository intelligence graphs."""

    def __init__(self) -> None:
        self._analyzer = RepositoryGraphAnalyzer()
        self._graphs: dict[tuple[str, str], RepoIntelligenceGraph] = {}

    def build_and_store(
        self,
        organization_id: str,
        repository_id: str,
        files: dict[str, str],
        focus_path: str | None = None,
    ) -> RepoIntelligenceGraph:
        graph = self._analyzer.analyze(organization_id, repository_id, files, focus_path=focus_path)
        self._graphs[(organization_id, repository_id)] = graph
        return graph

    def get_or_focus(
        self,
        organization_id: str,
        repository_id: str,
        focus_path: str | None = None,
    ) -> RepoIntelligenceGraph:
        existing = self._graphs.get((organization_id, repository_id))
        if not existing:
            return RepoIntelligenceGraph(
                organization_id=organization_id,
                repository_id=repository_id,
                indexing_status="EMPTY",
            )
        if focus_path:
            updated = existing.model_copy(deep=True)
            updated.impact = self._analyzer.compute_impact(updated, focus_path)
            return updated
        return existing
