from __future__ import annotations

import json
import time

from fastapi.testclient import TestClient

from app.core.auth import sign_payload
from app.core.config import get_settings
from app.intelligence.repo_graph import RepositoryGraphAnalyzer
from app.main import app

SAMPLE_REPO_FILES = {
    "backend/src/main/java/com/acme/auth/JwtService.java": """
package com.acme.auth;
import org.springframework.stereotype.Service;

@Service
public class JwtService {
    public boolean verifyToken(String token) { return token != null; }
}
""",
    "backend/src/main/java/com/acme/auth/AuthController.java": """
package com.acme.auth;
import com.acme.auth.JwtService;
import com.acme.auth.UserEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {
    @PostMapping("/login")
    public String login() { return "ok"; }
}
""",
    "backend/src/main/java/com/acme/auth/UserEntity.java": """
package com.acme.auth;
import jakarta.persistence.Entity;

@Entity
public class UserEntity {
    private String email;
}
""",
    "backend/src/test/java/com/acme/auth/AuthControllerTest.java": """
package com.acme.auth;
import com.acme.auth.AuthController;
import com.acme.auth.JwtService;

public class AuthControllerTest {}
""",
    "ai/auth_guard.py": """
import httpx
from fastapi import APIRouter

router = APIRouter()

class TokenValidator:
    pass

@router.post("/verify")
def verify_token():
    return {"ok": True}
""",
    "ai/tests/test_auth_guard.py": """
import auth_guard

def test_verify():
    assert auth_guard is not None
""",
    "docs/diagram.bin": "unsupported binary file",
}


def test_ast_repo_graph_extracts_real_nodes_edges_and_unsupported_files():
    analyzer = RepositoryGraphAnalyzer()
    graph = analyzer.analyze(
        organization_id="org-1",
        repository_id="repo-1",
        files=SAMPLE_REPO_FILES,
        focus_path="backend/src/main/java/com/acme/auth/JwtService.java",
    )

    assert graph.indexing_status == "PARTIAL"
    assert graph.analyzed_files == 6
    assert graph.unsupported_files == ["docs/diagram.bin"]

    kinds = {n.kind for n in graph.nodes}
    assert {"module", "class", "entity", "api", "test", "external_service"}.issubset(kinds)

    api_labels = {n.label for n in graph.nodes if n.kind == "api"}
    assert "POST /api/v1/auth/login" in api_labels
    assert "POST /verify" in api_labels

    # Impact analysis from JwtService.java must trace upstream to AuthController, its API, and AuthControllerTest
    assert graph.impact is not None
    assert "backend/src/main/java/com/acme/auth/AuthController.java" in graph.impact.impacted_files
    assert "AuthControllerTest.java" in graph.impact.related_tests


def test_repo_graph_endpoint_enforces_hmac_and_returns_impact():
    client = TestClient(app)
    payload = {
        "organization_id": "org-hmac",
        "repository_id": "repo-hmac",
        "files": SAMPLE_REPO_FILES,
        "focus_path": "ai/auth_guard.py",
    }
    raw = json.dumps(payload)

    # Unsigned request rejected
    unauth = client.post("/api/v1/rag/repo-graph", content=raw, headers={"Content-Type": "application/json"})
    assert unauth.status_code == 401

    # Signed request succeeds and returns Python AST impact including test_auth_guard.py
    ts = str(int(time.time()))
    sig = sign_payload(get_settings().effective_internal_secret(), ts, raw)
    res = client.post(
        "/api/v1/rag/repo-graph",
        content=raw,
        headers={
            "Content-Type": "application/json",
            "X-Apex-Timestamp": ts,
            "X-Apex-Signature": sig,
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["analyzed_files"] == 6
    assert "test_auth_guard.py" in body["impact"]["related_tests"]
    assert "POST /verify" in body["impact"]["affected_apis"]


def test_phase6_multi_language_symbols_circular_deps_breaking_api_incremental_and_tenant_acl():
    from app.agents.departments import IndependentReviewerAgent
    from app.core.schemas import CodeChangeSet, GeneratedFile, SecurityScanReport
    from app.core.schemas import TestRunReport as SandboxTestReport
    from app.intelligence.repo_graph import RepositoryGraphStore

    store = RepositoryGraphStore()
    v1_files = {
        "backend/src/main/java/com/acme/OrderService.java": (
            "package com.acme;\n"
            "public class OrderService {\n"
            "  public String createOrder(String tenantId, int qty) { return tenantId; }\n"
            "}\n"
        ),
        "ai/pricing.py": (
            "import billing\n"
            "class PricingEngine:\n"
            "  pass\n"
            "def compute_total(amount, currency):\n"
            "  return format_price(amount)\n"
            "def format_price(amount):\n"
            "  return str(amount)\n"
        ),
        "ai/billing.py": (
            "import pricing\n"
            "def charge_invoice(invoice_id):\n"
            "  return invoice_id\n"
        ),
        "web/client.ts": (
            "import { formatCurrency } from './fmt';\n"
            "export class ApiClient {}\n"
            "export const fetchOrders = async (orgId: string) => orgId;\n"
        ),
        "web/fmt.js": (
            "const express = require('express');\n"
            "export function formatCurrency(val, code) { return val + code; }\n"
            "router.get('/api/v1/orders', () => {});\n"
        ),
    }

    g1 = store.build_and_store("org-alpha", "repo-commerce", v1_files, commit_sha="sha-v1")
    assert g1.indexing_status == "COMPLETE"
    assert g1.analyzed_files == 5
    # Verify Java, Python, TypeScript, and JavaScript languages & symbols extracted
    langs = {n.language for n in g1.nodes if n.language}
    assert {"java", "python", "typescript", "javascript"}.issubset(langs)
    fn_labels = {n.label for n in g1.nodes if n.kind == "function"}
    assert {"createOrder", "compute_total", "format_price", "fetchOrders", "formatCurrency"}.issubset(fn_labels)
    assert any(e.relation == "CALLS" for e in g1.edges)
    # Circular dependency between ai/billing.py <-> ai/pricing.py MUST be detected
    assert any({"ai/billing.py", "ai/pricing.py"}.issubset(set(cycle)) for cycle in g1.circular_dependencies)

    # Tenant ACL: org-beta MUST NOT see org-alpha's graph
    beta_view = store.get_or_focus("org-beta", "repo-commerce")
    assert beta_view.indexing_status == "EMPTY"
    assert beta_view.nodes == []

    # Incremental update: modify ONLY ai/pricing.py signature + delete web/fmt.js (removing GET /api/v1/orders)
    g2 = store.incremental_index(
        "org-alpha",
        "repo-commerce",
        updated_files={
            "ai/pricing.py": (
                "def compute_total(amount, currency, tax_rate):\n"
                "  return amount\n"
            )
        },
        deleted_paths=["web/fmt.js"],
        commit_sha="sha-v2",
    )
    assert g2.commit_sha == "sha-v2"
    assert g2.reused_cached_files == 3  # OrderService.java, billing.py, client.ts unchanged
    assert g2.invalidated_files == 2  # pricing.py modified + fmt.js deleted
    assert g2.circular_dependencies == []  # cycle broken in v2

    breaking_kinds = {(b.kind, b.symbol) for b in g2.breaking_api_changes}
    assert ("ENDPOINT_REMOVED", "GET /api/v1/orders") in breaking_kinds
    assert ("SIGNATURE_CHANGED", "compute_total") in breaking_kinds
    assert ("SYMBOL_REMOVED", "formatCurrency") in breaking_kinds

    # Verify IndependentReviewerAgent blocks circular deps & breaking API changes
    reviewer = IndependentReviewerAgent()
    review = reviewer.review_changeset(
        author_agent_code="swe",
        changeset=CodeChangeSet(
            branch_name="apex/feat-breaking",
            commit_sha="sha-v2",
            workspace_dir="/tmp/ws",
            unified_diff="diff",
            files=[
                GeneratedFile(path="ai/pricing.py", language="python", content="def compute_total(a, b, c): return a\n"),
                GeneratedFile(path="ai/test_pricing.py", language="python", content="def test_ok(): assert True\n"),
            ],
        ),
        test_report=SandboxTestReport(
            suite_type="UNIT",
            sandbox_mode="STATIC_VERIFICATION_NO_DOCKER",
            command_executed="pytest -q",
            status="PASSED",
            total_tests=1,
            passed_tests=1,
            failed_tests=0,
            line_coverage_pct=90.0,
            branch_coverage_pct=85.0,
            duration_ms=20,
        ),
        security_report=SecurityScanReport(
            scanners_executed=["bandit"],
            findings=[],
            critical_count=0,
            high_count=0,
            medium_count=0,
            low_count=0,
            passed_security_gate=True,
        ),
        repo_graph_report={
            "circular_dependencies": g1.circular_dependencies,
            "breaking_api_changes": [b.model_dump() for b in g2.breaking_api_changes],
        },
    )
    assert review.verdict == "CHANGES_REQUESTED"
    rule_ids = {c.rule_id for c in review.line_comments}
    assert "REV-ARCH-CIRCULAR-DEP" in rule_ids
    assert "REV-ARCH-BREAKING-API" in rule_ids
