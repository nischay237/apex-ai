from __future__ import annotations

import ast
import hashlib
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
    "CALLS",
    "EXTENDS",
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


class BreakingApiChange(BaseModel):
    file_path: str
    line_number: int = 1
    symbol: str
    kind: Literal["ENDPOINT_REMOVED", "SYMBOL_REMOVED", "SIGNATURE_CHANGED"]
    reason: str
    previous_signature: str | None = None
    current_signature: str | None = None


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
    commit_sha: str = "HEAD"
    indexing_status: Literal["COMPLETE", "PARTIAL", "EMPTY"]
    supported_languages: list[str] = Field(default_factory=lambda: ["Python (AST)", "Java", "JavaScript", "TypeScript"])
    analyzed_files: int = 0
    reused_cached_files: int = 0
    invalidated_files: int = 0
    unsupported_files: list[str] = Field(default_factory=list)
    nodes: list[RepoGraphNode] = Field(default_factory=list)
    edges: list[RepoGraphEdge] = Field(default_factory=list)
    circular_dependencies: list[list[str]] = Field(default_factory=list)
    breaking_api_changes: list[BreakingApiChange] = Field(default_factory=list)
    impact: RepoImpactAnalysis | None = None


class RepositoryGraphAnalyzer:
    """
    Deterministic AST (Python) & structural (Java, JavaScript, TypeScript) repository
    dependency, symbol-relationship, circular-dependency, breaking-API-change, and
    change-impact analyzer. Never fabricates edges; explicitly marks unsupported files.
    """

    def analyze(
        self,
        organization_id: str,
        repository_id: str,
        files: dict[str, str],
        focus_path: str | None = None,
        *,
        commit_sha: str = "HEAD",
        previous_graph: RepoIntelligenceGraph | None = None,
    ) -> RepoIntelligenceGraph:
        if not files:
            return RepoIntelligenceGraph(
                organization_id=organization_id,
                repository_id=repository_id,
                commit_sha=commit_sha,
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
                self._analyze_js_ts(rel_path, content, known_modules, add_node, add_edge)

        status: Literal["COMPLETE", "PARTIAL", "EMPTY"] = (
            "EMPTY" if analyzed == 0 else "PARTIAL" if unsupported else "COMPLETE"
        )
        graph = RepoIntelligenceGraph(
            organization_id=organization_id,
            repository_id=repository_id,
            commit_sha=commit_sha,
            indexing_status=status,
            analyzed_files=analyzed,
            unsupported_files=unsupported,
            nodes=list(nodes_by_id.values()),
            edges=list(edges_by_key.values()),
        )

        graph.circular_dependencies = self.detect_circular_dependencies(graph)
        if previous_graph is not None:
            graph.breaking_api_changes = self.detect_breaking_api_changes(previous_graph, graph)
        if focus_path:
            graph.impact = self.compute_impact(graph, focus_path)
        return graph

    def detect_circular_dependencies(self, graph: RepoIntelligenceGraph) -> list[list[str]]:
        """Detects directed import cycles between repository modules."""
        nodes_by_id = {n.id: n for n in graph.nodes}
        adj: dict[str, list[str]] = {}
        for edge in graph.edges:
            if edge.relation == "IMPORTS" and edge.source.startswith("file:") and edge.target.startswith("file:"):
                adj.setdefault(edge.source, []).append(edge.target)

        seen_cycles: set[tuple[str, ...]] = set()
        cycles: list[list[str]] = []

        for start in sorted(adj.keys()):
            stack: list[tuple[str, list[str]]] = [(start, [start])]
            while stack:
                curr, path = stack.pop()
                for nxt in sorted(adj.get(curr, [])):
                    if nxt == start and len(path) >= 2:
                        file_cycle = [nodes_by_id[nid].file_path or nid for nid in path]
                        # Canonicalize rotation so A->B->A and B->A->B deduplicate cleanly
                        min_idx = min(range(len(file_cycle)), key=lambda i: file_cycle[i])
                        rotated = file_cycle[min_idx:] + file_cycle[:min_idx]
                        key = tuple(rotated)
                        if key not in seen_cycles:
                            seen_cycles.add(key)
                            cycles.append([*rotated, rotated[0]])
                    elif nxt not in path and len(path) < 12:
                        stack.append((nxt, [*path, nxt]))

        cycles.sort()
        return cycles

    def detect_breaking_api_changes(
        self,
        previous: RepoIntelligenceGraph,
        current: RepoIntelligenceGraph,
    ) -> list[BreakingApiChange]:
        """Detects removed HTTP endpoints, removed public symbols, and incompatible signature changes."""
        changes: list[BreakingApiChange] = []

        # 1. HTTP API endpoint removals
        prev_apis = {n.id: n for n in previous.nodes if n.kind == "api"}
        curr_apis = {n.id: n for n in current.nodes if n.kind == "api"}
        for api_id, prev_node in sorted(prev_apis.items()):
            if api_id not in curr_apis:
                changes.append(
                    BreakingApiChange(
                        file_path=prev_node.file_path or "repository",
                        line_number=prev_node.line or 1,
                        symbol=prev_node.label,
                        kind="ENDPOINT_REMOVED",
                        reason=f"Public HTTP endpoint '{prev_node.label}' was removed",
                    )
                )

        # 2. Public class & function removals or signature changes
        def _is_public_symbol(node: RepoGraphNode) -> bool:
            if node.kind not in {"class", "function"}:
                return False
            if node.metadata.get("visibility") == "private":
                return False
            if node.label.startswith("_"):
                return False
            if node.file_path and ("test" in node.file_path.lower()):
                return False
            return True

        prev_syms = {n.id: n for n in previous.nodes if _is_public_symbol(n)}
        curr_syms = {n.id: n for n in current.nodes if _is_public_symbol(n)}

        for sym_id, prev_node in sorted(prev_syms.items()):
            curr_node = curr_syms.get(sym_id)
            if curr_node is None:
                changes.append(
                    BreakingApiChange(
                        file_path=prev_node.file_path or "repository",
                        line_number=prev_node.line or 1,
                        symbol=prev_node.label,
                        kind="SYMBOL_REMOVED",
                        reason=f"Public {prev_node.kind} '{prev_node.label}' removed from {prev_node.file_path}",
                        previous_signature=prev_node.metadata.get("signature"),
                    )
                )
            elif prev_node.kind == "function":
                prev_sig = prev_node.metadata.get("signature")
                curr_sig = curr_node.metadata.get("signature")
                if prev_sig and curr_sig and prev_sig != curr_sig:
                    changes.append(
                        BreakingApiChange(
                            file_path=curr_node.file_path or prev_node.file_path or "repository",
                            line_number=curr_node.line or 1,
                            symbol=curr_node.label,
                            kind="SIGNATURE_CHANGED",
                            reason=f"Public function '{curr_node.label}' signature changed from {prev_sig} to {curr_sig}",
                            previous_signature=prev_sig,
                            current_signature=curr_sig,
                        )
                    )

        return changes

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

        defined_funcs: dict[str, str] = {}
        defined_classes: dict[str, str] = {}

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
                defined_classes[node.name] = cls_id
                add_node(
                    RepoGraphNode(
                        id=cls_id,
                        label=node.name,
                        kind="entity" if is_entity else "class",
                        file_path=rel_path,
                        language="python",
                        line=node.lineno,
                        metadata={"bases": ",".join(bases), "visibility": "private" if node.name.startswith("_") else "public"},
                    )
                )
                add_edge(mod_id, cls_id, "PERSISTS" if is_entity else "DEFINES")
            elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                params = [a.arg for a in node.args.args if a.arg != "self"]
                signature = f"({', '.join(params)})"
                fn_id = f"fn:{rel_path}:{node.name}"
                defined_funcs[node.name] = fn_id
                add_node(
                    RepoGraphNode(
                        id=fn_id,
                        label=node.name,
                        kind="function",
                        file_path=rel_path,
                        language="python",
                        line=node.lineno,
                        metadata={"signature": signature, "visibility": "private" if node.name.startswith("_") else "public"},
                    )
                )
                add_edge(mod_id, fn_id, "DEFINES")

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

        # Link class inheritance & intra-module function call edges
        for node in ast.walk(tree):
            if isinstance(node, ast.ClassDef):
                src_cls = defined_classes.get(node.name)
                for base in node.bases:
                    base_name = base.id if isinstance(base, ast.Name) else ""
                    if src_cls and base_name in defined_classes:
                        add_edge(src_cls, defined_classes[base_name], "EXTENDS")
            elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                src_fn = defined_funcs.get(node.name)
                if not src_fn:
                    continue
                for sub in ast.walk(node):
                    if isinstance(sub, ast.Call):
                        callee = sub.func.id if isinstance(sub.func, ast.Name) else (
                            sub.func.attr if isinstance(sub.func, ast.Attribute) else ""
                        )
                        if callee in defined_funcs and defined_funcs[callee] != src_fn:
                            add_edge(src_fn, defined_funcs[callee], "CALLS")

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

        # Entity / Class definitions + inheritance
        is_entity_file = "@Entity" in content or "@Table" in content
        for match in re.finditer(
            r"\b(?:class|interface|record)\s+([A-Z]\w*)(?:\s+extends\s+([A-Z]\w*))?(?:\s+implements\s+([A-Z][\w,\s]*))?",
            content,
        ):
            cls_name = match.group(1)
            parent_cls = match.group(2)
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
                    metadata={"visibility": "public"},
                )
            )
            add_edge(mod_id, cls_id, "PERSISTS" if is_entity_file else "DEFINES")
            if parent_cls and parent_cls in known_modules:
                add_edge(cls_id, known_modules[parent_cls], "EXTENDS")

        # Public/protected Java method definitions
        for match in re.finditer(
            r"\b(public|protected)\s+(?:static\s+)?(?:final\s+)?[\w<>\[\], ?]+\s+([a-z]\w*)\s*\(([^)]*)\)",
            content,
        ):
            visibility = match.group(1)
            method_name = match.group(2)
            raw_params = " ".join(match.group(3).split())
            line_no = content[: match.start()].count("\n") + 1
            fn_id = f"fn:{rel_path}:{method_name}"
            add_node(
                RepoGraphNode(
                    id=fn_id,
                    label=method_name,
                    kind="function",
                    file_path=rel_path,
                    language="java",
                    line=line_no,
                    metadata={"signature": f"({raw_params})", "visibility": visibility},
                )
            )
            add_edge(mod_id, fn_id, "DEFINES")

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

    def _analyze_js_ts(
        self,
        rel_path: str,
        content: str,
        known_modules: dict[str, str],
        add_node,
        add_edge,
    ) -> None:
        ext = Path(rel_path).suffix.lower()
        language = "javascript" if ext in {".js", ".jsx"} else "typescript"
        is_test = bool(re.search(r"\.(test|spec)\.[jt]sx?$", rel_path))
        mod_id = f"file:{rel_path}"
        add_node(
            RepoGraphNode(
                id=mod_id,
                label=Path(rel_path).name,
                kind="test" if is_test else "module",
                file_path=rel_path,
                language=language,
                line=1,
            )
        )

        # ES imports + CommonJS require()
        for match in re.finditer(r"""(?:from\s+|require\s*\(\s*)['"]([^'"]+)['"]""", content):
            spec = match.group(1)
            cleaned = spec.replace("@/", "src/").lstrip("./")
            self._link_import(mod_id, cleaned, is_test, known_modules, add_node, add_edge)

        # Exported & top-level classes
        for match in re.finditer(r"\b(?:export\s+(?:default\s+)?)?class\s+([A-Za-z_]\w*)(?:\s+extends\s+([A-Za-z_]\w*))?", content):
            cls_name = match.group(1)
            parent = match.group(2)
            line_no = content[: match.start()].count("\n") + 1
            cls_id = f"class:{rel_path}:{cls_name}"
            add_node(
                RepoGraphNode(
                    id=cls_id,
                    label=cls_name,
                    kind="class",
                    file_path=rel_path,
                    language=language,
                    line=line_no,
                    metadata={"visibility": "public"},
                )
            )
            add_edge(mod_id, cls_id, "DEFINES")
            if parent and parent in known_modules:
                add_edge(cls_id, known_modules[parent], "EXTENDS")

        # Exported functions and exported arrow functions with parameter signatures
        for match in re.finditer(
            r"\bexport\s+(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_]\w*)\s*\(([^)]*)\)",
            content,
        ):
            sym = match.group(1)
            params = " ".join(match.group(2).split())
            line_no = content[: match.start()].count("\n") + 1
            sym_id = f"fn:{rel_path}:{sym}"
            add_node(
                RepoGraphNode(
                    id=sym_id,
                    label=sym,
                    kind="function",
                    file_path=rel_path,
                    language=language,
                    line=line_no,
                    metadata={"signature": f"({params})", "visibility": "public"},
                )
            )
            add_edge(mod_id, sym_id, "DEFINES")

        for match in re.finditer(
            r"\bexport\s+const\s+([A-Za-z_]\w*)\s*=\s*(?:async\s*)?\(([^)]*)\)\s*(?::[^=]+)?=>",
            content,
        ):
            sym = match.group(1)
            params = " ".join(match.group(2).split())
            line_no = content[: match.start()].count("\n") + 1
            sym_id = f"fn:{rel_path}:{sym}"
            add_node(
                RepoGraphNode(
                    id=sym_id,
                    label=sym,
                    kind="function",
                    file_path=rel_path,
                    language=language,
                    line=line_no,
                    metadata={"signature": f"({params})", "visibility": "public"},
                )
            )
            add_edge(mod_id, sym_id, "DEFINES")

        # Express / Fastify HTTP route handlers
        for match in re.finditer(r"""\b(?:app|router)\.(get|post|put|patch|delete)\s*\(\s*['"]([^'"]+)['"]""", content):
            method = match.group(1).upper()
            route = match.group(2)
            line_no = content[: match.start()].count("\n") + 1
            api_id = f"api:{method}:{route}"
            add_node(
                RepoGraphNode(
                    id=api_id,
                    label=f"{method} {route}",
                    kind="api",
                    file_path=rel_path,
                    language=language,
                    line=line_no,
                )
            )
            add_edge(mod_id, api_id, "EXPOSES")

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
    """
    Tenant-isolated store holding analyzed repository intelligence graphs with
    SHA-256 content-hash incremental indexing and stale index invalidation.
    """

    def __init__(self) -> None:
        self._analyzer = RepositoryGraphAnalyzer()
        self._graphs: dict[tuple[str, str], RepoIntelligenceGraph] = {}
        self._files_by_repo: dict[tuple[str, str], dict[str, str]] = {}
        self._hashes_by_repo: dict[tuple[str, str], dict[str, str]] = {}

    @staticmethod
    def _hash_content(content: str) -> str:
        return hashlib.sha256(content.encode("utf-8", errors="ignore")).hexdigest()

    def build_and_store(
        self,
        organization_id: str,
        repository_id: str,
        files: dict[str, str],
        focus_path: str | None = None,
        *,
        commit_sha: str = "HEAD",
    ) -> RepoIntelligenceGraph:
        key = (organization_id, repository_id)
        previous_graph = self._graphs.get(key)
        prev_hashes = self._hashes_by_repo.get(key, {})
        norm_files = {p.replace("\\", "/"): c for p, c in files.items()}
        new_hashes = {p: self._hash_content(c) for p, c in norm_files.items()}

        reused = sum(1 for p, h in new_hashes.items() if prev_hashes.get(p) == h)
        invalidated = sum(1 for p in prev_hashes if p not in new_hashes or prev_hashes[p] != new_hashes[p])

        graph = self._analyzer.analyze(
            organization_id,
            repository_id,
            norm_files,
            focus_path=focus_path,
            commit_sha=commit_sha,
            previous_graph=previous_graph,
        )
        graph.reused_cached_files = reused
        graph.invalidated_files = invalidated

        self._graphs[key] = graph
        self._files_by_repo[key] = dict(norm_files)
        self._hashes_by_repo[key] = new_hashes
        return graph

    def incremental_index(
        self,
        organization_id: str,
        repository_id: str,
        updated_files: dict[str, str],
        deleted_paths: list[str] | None = None,
        *,
        commit_sha: str = "HEAD",
        focus_path: str | None = None,
    ) -> RepoIntelligenceGraph:
        """Applies delta updates & deletions on top of cached tenant snapshot."""
        key = (organization_id, repository_id)
        merged = dict(self._files_by_repo.get(key, {}))
        for dead in deleted_paths or []:
            merged.pop(dead.replace("\\", "/"), None)
        for path, content in updated_files.items():
            merged[path.replace("\\", "/")] = content
        return self.build_and_store(
            organization_id,
            repository_id,
            merged,
            focus_path=focus_path,
            commit_sha=commit_sha,
        )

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
