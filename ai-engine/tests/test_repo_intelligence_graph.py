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
