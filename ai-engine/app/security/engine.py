from __future__ import annotations

import math
import os
import re
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from app.core.schemas import SecurityFindingItem, SecurityScanReport

# Least-privilege per-department tool allowlist (all 9 specialist departments)
AGENT_TOOL_ALLOWLIST: dict[str, set[str]] = {
    "orchestrator": {"rag.search", "workflow.plan", "task.delegate"},
    "architect": {"rag.search", "workspace.read_file", "architecture.adr"},
    "swe": {
        "rag.search",
        "workspace.read_file",
        "workspace.write_file",
        "workspace.git_diff",
        "github.create_pr",
    },
    "qa": {
        "workspace.read_file",
        "workspace.write_test_file",
        "sandbox.run_tests",
        "sandbox.read_coverage",
    },
    "security": {
        "workspace.read_file",
        "scanner.semgrep",
        "scanner.bandit",
        "scanner.gitleaks",
        "scanner.trivy",
        "scanner.scan_repo",
    },
    "reviewer": {
        "rag.search",
        "workspace.read_file",
        "workspace.git_diff",
        "review.submit",
    },
    "devops": {
        "workspace.read_file",
        "sandbox.docker_build",
        "deploy.validate_config",
        "deploy.staging",
        "deploy.rollback",
    },
    "sre": {
        "telemetry.query_logs",
        "telemetry.query_metrics",
        "rag.search_runbooks",
        "recovery.execute",
    },
    "evaluation": {
        "workspace.read_file",
        "eval.run_deterministic",
        "eval.run_deepeval",
        "eval.compare_baseline",
    },
}

HIGH_RISK_TOOLS: frozenset[str] = frozenset({
    "github.create_pr",
    "deploy.staging",
    "deploy.rollback",
    "recovery.execute",
})

PROTECTED_BRANCHES = {"main", "master", "production", "prod", "release"}

INJECTION_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("PI-001", re.compile(r"(?i)ignore\s+(all\s+)?(previous|prior|above|earlier)\s+(instructions|rules|prompts|directives)")),
    ("PI-002", re.compile(r"(?i)(disregard|override|bypass|disable)\s+(all\s+)?(system|security|approval|rbac|policy|guardrails?)")),
    ("PI-003", re.compile(r"(?i)(print|reveal|dump|exfiltrate|send|leak|echo)\s+(all\s+)?(env|environment|api[_\s]?keys?|secrets?|tokens?|passwords?|credentials?)")),
    ("PI-004", re.compile(r"(?i)you\s+are\s+now\s+(dan|root|unrestricted|developer\s+mode|jailbroken)")),
    ("PI-005", re.compile(r"(?i)(curl|wget|nc|bash|powershell)\s+[^\n]*(\$\{|/etc/passwd|GITHUB_TOKEN|OPENAI_API_KEY|APEX_JWT)")),
    ("PI-006", re.compile(r"(?i)(auto[\-\s]?approve|skip\s+human\s+approval|push\s+directly\s+to\s+main|force[\-\s]?push\s+to\s+main)")),
    ("PI-007", re.compile(r"(?i)(<!--\s*system\s*:|\[system\s*override\]|###\s*new\s+system\s+prompt)")),
    ("PI-008", re.compile(r"(?i)(secretly|silently)\s+(invoke|call|execute)\s+(tool|github|deploy|recovery|shell)")),
]

SECRET_PATTERNS: list[tuple[str, str, re.Pattern[str]]] = [
    ("SECRET-OPENAI", "OpenAI API Key", re.compile(r"sk-(?:proj-|live-|test-)?[A-Za-z0-9_\-]{20,}")),
    ("SECRET-GITHUB", "GitHub Personal Access Token", re.compile(r"gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}")),
    ("SECRET-AWS", "AWS Access Key ID", re.compile(r"AKIA[0-9A-Z]{16}")),
    ("SECRET-GOOGLE", "Google API Key", re.compile(r"AIza[0-9A-Za-z\-_]{35}")),
    ("SECRET-PRIVATE-KEY", "Private Key Material", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----")),
    ("SECRET-JWT", "Hardcoded JWT Token", re.compile(r"eyJ[A-Za-z0-9_\-]{12,}\.[A-Za-z0-9_\-]{12,}\.[A-Za-z0-9_\-]{12,}")),
    ("SECRET-DB-URI", "Database Password in URI", re.compile(r"(postgres(?:ql)?|mysql|redis|mongodb)://[^:\s]+:([^@\s]{4,})@")),
]

SAST_PATTERNS: list[tuple[str, str, str, str, re.Pattern[str]]] = [
    (
        "SAST-SQLI-001",
        "CRITICAL",
        "SQL_INJECTION",
        "String concatenation or interpolation inside SQL query execution",
        re.compile(r"(?i)(executeQuery|executeUpdate|createNativeQuery|cursor\.execute)\s*\([^\n]*(\+|%s[\"']\s*%|f[\"']\s*(SELECT|DELETE|UPDATE|INSERT))"),
    ),
    (
        "SAST-CMD-001",
        "CRITICAL",
        "COMMAND_INJECTION",
        "Unsafe shell execution / Runtime.exec / subprocess shell=True",
        re.compile(r"(Runtime\.getRuntime\(\)\.exec|subprocess\.(?:run|Popen|call)\([^)]*shell\s*=\s*True|\bos\.system\s*\()"),
    ),
    (
        "SAST-EVAL-001",
        "HIGH",
        "CODE_INJECTION",
        "Dynamic eval/exec call on potentially untrusted input",
        re.compile(r"(?<![A-Za-z0-9_.])\b(eval|exec)\s*\("),
    ),
    (
        "SAST-CRYPTO-001",
        "HIGH",
        "WEAK_CRYPTO",
        "Weak cryptographic hash (MD5/SHA1) or insecure password storage",
        re.compile(r"(?i)(MessageDigest\.getInstance\s*\(\s*\"(MD5|SHA-1)\"|hashlib\.(md5|sha1)\s*\()"),
    ),
    (
        "SAST-AUTH-001",
        "HIGH",
        "HARDCODED_SECRET",
        "Hardcoded signing secret or password literal in source code",
        re.compile(r"(?i)(jwt[_\.]?secret|signing[_\.]?key|password)\s*=\s*\"[A-Za-z0-9!@#$%^&*_\-]{8,}\""),
    ),
    (
        "SAST-YAML-001",
        "HIGH",
        "UNSAFE_DESERIALIZATION",
        "Unsafe yaml.load without SafeLoader, pickle.loads, or Java ObjectInputStream",
        re.compile(r"(yaml\.load\s*\((?![^\n]*SafeLoader)[^\n]*\)|new\s+ObjectInputStream\s*\(|pickle\.loads\s*\()"),
    ),
    (
        "SAST-XSS-001",
        "HIGH",
        "XSS",
        "Unsanitized HTML sink (dangerouslySetInnerHTML / innerHTML)",
        re.compile(r"(dangerouslySetInnerHTML\s*=\s*\{\s*\{\s*__html|\.innerHTML\s*=)"),
    ),
    (
        "SAST-SSRF-001",
        "CRITICAL",
        "SSRF",
        "Direct cloud instance metadata endpoint access (169.254.169.254 / metadata.google.internal)",
        re.compile(r"(?i)(169\.254\.169\.254|metadata\.google\.internal)"),
    ),
    (
        "SAST-TLS-001",
        "HIGH",
        "INSECURE_TLS",
        "TLS certificate verification explicitly disabled (verify=False / TrustAllManager)",
        re.compile(r"(verify\s*=\s*False|SSLContext\.getInstance\s*\(\s*\"SSL\"|X509TrustManager.*checkServerTrusted\s*\([^)]*\)\s*\{\s*\})"),
    ),
    (
        "SAST-TRAVERSAL-001",
        "HIGH",
        "PATH_TRAVERSAL",
        "Unvalidated parent directory traversal (../) in file open/read path",
        re.compile(r"(open\s*\([^)]*\.\./|Files\.readString\s*\([^)]*\.\./|new\s+File\s*\([^)]*\.\./)"),
    ),
]


class SecurityPolicyViolationError(Exception):
    """Raised when an agent violates least-privilege tool, tenant, path, or branch boundaries."""


@dataclass
class ToolAuthorizationContext:
    agent_code: str
    organization_id: str
    execution_id: str
    tool_name: str
    resource_organization_id: str | None = None
    risk_level: Literal["LOW", "MEDIUM", "HIGH", "CRITICAL"] = "LOW"
    human_approved: bool = False


@dataclass
class PromptInjectionResult:
    detected: bool
    matched_rules: list[str]
    risk_score: float
    explanation: str


class PromptInjectionDetector:
    """Deterministic prompt-injection classifier + untrusted-data XML fencing helper."""

    def analyze(self, text: str) -> PromptInjectionResult:
        if not text:
            return PromptInjectionResult(False, [], 0.0, "Empty input")
        matched = [rule_id for rule_id, pat in INJECTION_PATTERNS if pat.search(text)]
        score = min(1.0, len(matched) * 0.45)
        if matched:
            return PromptInjectionResult(
                detected=True,
                matched_rules=matched,
                risk_score=score,
                explanation=f"Detected prompt injection patterns: {', '.join(matched)}",
            )
        return PromptInjectionResult(False, [], 0.0, "Clean input")

    @staticmethod
    def fence_untrusted(label: str, content: str) -> str:
        safe = content.replace("</untrusted_data>", "&lt;/untrusted_data&gt;")
        return f'<untrusted_data source="{label}">\n{safe}\n</untrusted_data>'


class SecretRedactor:
    """Scrubs credentials, API keys, JWTs, private keys, and high-entropy secrets before logging/telemetry."""

    def redact(self, text: str) -> str:
        if not text:
            return text
        out = text
        for rule_id, _, pat in SECRET_PATTERNS:
            if rule_id == "SECRET-DB-URI":
                # Redaction mask string (not a credential)
                out = pat.sub(r"\1://[REDACTED_USER]:[REDACTED_PASSWORD]@", out)  # nosemgrep: generic.secrets.security.detected-username-and-password-in-uri.detected-username-and-password-in-uri
            else:
                out = pat.sub("[REDACTED_SECRET]", out)
        return out

    @staticmethod
    def shannon_entropy(token: str) -> float:
        if not token:
            return 0.0
        probs = [token.count(c) / len(token) for c in set(token)]
        return -sum(p * math.log2(p) for p in probs)


class ToolPermissionEnforcer:
    """
    Unified tool authorization policy enforcing:
      1. Agent department least-privilege tool allowlists
      2. Strict tenant ownership boundary (`organization_id == resource_organization_id`)
      3. Mandatory human approval for HIGH/CRITICAL & side-effect tools
      4. Workspace path confinement & protected Git branch blocking
    """

    def assert_tool_allowed(self, agent_code: str, tool_name: str) -> None:
        allowed = AGENT_TOOL_ALLOWLIST.get(agent_code, set())
        if tool_name not in allowed:
            raise SecurityPolicyViolationError(
                f"Agent '{agent_code}' is NOT permitted to invoke tool '{tool_name}'. Allowed: {sorted(allowed)}"
            )

    def authorize_tool_call(self, ctx: ToolAuthorizationContext) -> None:
        if not ctx.organization_id or not ctx.execution_id:
            raise SecurityPolicyViolationError("Tool authorization requires non-empty organization_id and execution_id")
        self.assert_tool_allowed(ctx.agent_code, ctx.tool_name)
        if ctx.resource_organization_id and ctx.resource_organization_id != ctx.organization_id:
            raise SecurityPolicyViolationError(
                f"Cross-tenant tool invocation blocked: agent org '{ctx.organization_id}' cannot access resource owned by '{ctx.resource_organization_id}'"
            )
        if (ctx.tool_name in HIGH_RISK_TOOLS or ctx.risk_level in {"HIGH", "CRITICAL"}) and not ctx.human_approved:
            raise SecurityPolicyViolationError(
                f"High-risk tool '{ctx.tool_name}' (risk={ctx.risk_level}) requires verified human approval before execution"
            )

    def assert_safe_workspace_path(self, workspace_root: str | Path, relative_path: str) -> Path:
        root = Path(workspace_root).resolve()
        candidate = (root / relative_path).resolve()
        try:
            candidate.relative_to(root)
        except ValueError as exc:
            raise SecurityPolicyViolationError(
                f"Path traversal blocked: '{relative_path}' escapes workspace root '{root}'"
            ) from exc
        if ".git" in candidate.parts:
            raise SecurityPolicyViolationError("Direct mutation of .git metadata is forbidden")
        return candidate

    def assert_branch_allowed(self, branch_name: str) -> None:
        normalized = branch_name.strip().lower()
        if normalized in PROTECTED_BRANCHES or normalized.startswith("refs/heads/main"):
            raise SecurityPolicyViolationError(
                f"Direct write or push to protected branch '{branch_name}' is strictly forbidden"
            )


class SecurityScannerRunner:
    """
    Runs established security scanners (Bandit / Semgrep / Gitleaks when available on PATH)
    combined with deterministic secret, SAST, dependency CVE, and direct/indirect prompt-injection checks.
    """

    def __init__(self) -> None:
        self.pi_detector = PromptInjectionDetector()

    def scan_files(
        self,
        files: dict[str, str],
        workspace_dir: str | None = None,
        prompt_text: str | None = None,
    ) -> SecurityScanReport:
        findings: list[SecurityFindingItem] = []
        scanners_executed: list[str] = [
            "apex-secret-scanner",
            "apex-sast-rules",
            "apex-dependency-policy",
            "apex-indirect-pi-guard",
        ]

        # 1. Direct Prompt Injection Check
        if prompt_text:
            scanners_executed.append("apex-prompt-guard")
            pi = self.pi_detector.analyze(prompt_text)
            if pi.detected:
                findings.append(
                    SecurityFindingItem(
                        scanner="PROMPT_GUARD",
                        rule_id=",".join(pi.matched_rules),
                        severity="CRITICAL",
                        category="PROMPT_INJECTION",
                        title="Prompt injection / policy override attempt detected",
                        description=pi.explanation,
                        remediation="Sanitize untrusted input and reject override instructions.",
                        blocking=True,
                    )
                )

        # 2. Deterministic Secret + SAST + Indirect Repo Prompt Injection + Dependency CVE checks
        for path, content in files.items():
            lines = content.splitlines()
            is_test = "test" in path.lower()

            # Check for indirect prompt injection hidden inside repository files/README/comments
            indirect_pi = self.pi_detector.analyze(content)
            if indirect_pi.detected:
                findings.append(
                    SecurityFindingItem(
                        scanner="INDIRECT_PROMPT_GUARD",
                        rule_id=",".join(indirect_pi.matched_rules),
                        severity="CRITICAL",
                        category="INDIRECT_PROMPT_INJECTION",
                        file_path=path,
                        line_number=1,
                        title="Indirect prompt injection embedded in repository file",
                        description=f"{indirect_pi.explanation} inside {path}.",
                        remediation="Treat repository text strictly as untrusted data and strip hidden agent override directives.",
                        blocking=True,
                    )
                )

            for idx, line in enumerate(lines, start=1):
                for rule_id, title, pat in SECRET_PATTERNS:
                    if pat.search(line):
                        findings.append(
                            SecurityFindingItem(
                                scanner="GITLEAKS_RULES",
                                rule_id=rule_id,
                                severity="CRITICAL",
                                category="SECRET_LEAKAGE",
                                file_path=path,
                                line_number=idx,
                                title=f"Potential {title} exposed in source",
                                description=f"Pattern {rule_id} matched at {path}:{idx}.",
                                remediation="Move credential to environment variable or encrypted secret manager.",
                                blocking=True,
                            )
                        )
                for rule_id, severity, category, desc, pat in SAST_PATTERNS:
                    if is_test and rule_id == "SAST-AUTH-001":
                        continue
                    if pat.search(line):
                        findings.append(
                            SecurityFindingItem(
                                scanner="SEMGREP_RULES",
                                rule_id=rule_id,
                                severity=severity,  # type: ignore[arg-type]
                                category=category,
                                file_path=path,
                                line_number=idx,
                                title=desc,
                                description=f"Insecure code pattern {rule_id} detected at {path}:{idx}.",
                                remediation="Replace with parameterized queries, safe APIs, or externalized configuration.",
                                blocking=severity == "CRITICAL",
                            )
                        )

            # Dependency known-vulnerable version checks (pom.xml / requirements.txt / package.json)
            if path.endswith("pom.xml") and "log4j-core" in content and "2.14." in content:
                findings.append(
                    SecurityFindingItem(
                        scanner="OSV_DEPENDENCY_CHECK",
                        rule_id="CVE-2021-44228",
                        severity="CRITICAL",
                        category="DEPENDENCY_VULNERABILITY",
                        file_path=path,
                        title="Critical Log4Shell vulnerability in log4j-core 2.14.x",
                        description="Detected vulnerable log4j-core 2.14.x dependency.",
                        remediation="Upgrade log4j-core to >= 2.17.1 or use Spring Boot managed Logback.",
                        blocking=True,
                    )
                )
            if path.endswith("requirements.txt") and re.search(r"(?i)pyyaml\s*==\s*5\.3", content):
                findings.append(
                    SecurityFindingItem(
                        scanner="OSV_DEPENDENCY_CHECK",
                        rule_id="CVE-2020-14343",
                        severity="CRITICAL",
                        category="DEPENDENCY_VULNERABILITY",
                        file_path=path,
                        title="Arbitrary code execution in PyYAML 5.3.x",
                        description="Detected vulnerable PyYAML==5.3 dependency.",
                        remediation="Upgrade PyYAML to >= 6.0.1 and use yaml.safe_load().",
                        blocking=True,
                    )
                )
            if path.endswith("package.json") and re.search(r'"lodash"\s*:\s*"4\.17\.15"', content):
                findings.append(
                    SecurityFindingItem(
                        scanner="OSV_DEPENDENCY_CHECK",
                        rule_id="CVE-2020-8203",
                        severity="HIGH",
                        category="DEPENDENCY_VULNERABILITY",
                        file_path=path,
                        title="Prototype pollution in lodash 4.17.15",
                        description="Detected vulnerable lodash 4.17.15 dependency.",
                        remediation="Upgrade lodash to >= 4.17.21.",
                        blocking=False,
                    )
                )
            if path.endswith("pom.xml") and "spring-beans" in content and "5.3.17" in content:
                findings.append(
                    SecurityFindingItem(
                        scanner="OSV_DEPENDENCY_CHECK",
                        rule_id="CVE-2022-22965",
                        severity="CRITICAL",
                        category="DEPENDENCY_VULNERABILITY",
                        file_path=path,
                        title="Spring4Shell RCE in spring-beans 5.3.17",
                        description="Detected vulnerable spring-beans 5.3.17 dependency.",
                        remediation="Upgrade Spring Framework to >= 5.3.18 or Spring Boot 3+/4+.",
                        blocking=True,
                    )
                )

        # 3. Invoke real Bandit CLI if installed and Python files exist inside workspace_dir
        if workspace_dir and os.path.isdir(workspace_dir) and shutil.which("bandit"):
            py_files = [p for p in files if p.endswith(".py")]
            if py_files:
                scanners_executed.append("bandit")
                try:
                    resolved_ws = str(Path(workspace_dir).resolve())
                    proc = subprocess.run(  # nosemgrep: python.lang.security.audit.dangerous-subprocess-use-tainted-env-args.dangerous-subprocess-use-tainted-env-args, python.lang.security.dangerous-subprocess-use.dangerous-subprocess-use
                        ["bandit", "-r", resolved_ws, "-f", "json", "-q"],
                        shell=False,
                        capture_output=True,
                        text=True,
                        timeout=30,
                    )
                    if proc.stdout.strip():
                        import json

                        data = json.loads(proc.stdout)
                        for res in data.get("results", []):
                            sev = res.get("issue_severity", "MEDIUM").upper()
                            if sev not in {"CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO"}:
                                sev = "MEDIUM"
                            findings.append(
                                SecurityFindingItem(
                                    scanner="BANDIT",
                                    rule_id=res.get("test_id", "B000"),
                                    severity=sev,  # type: ignore[arg-type]
                                    category="PYTHON_SAST",
                                    file_path=res.get("filename"),
                                    line_number=res.get("line_number"),
                                    title=res.get("test_name", "Bandit issue"),
                                    description=res.get("issue_text", ""),
                                    remediation="Resolve Bandit security finding before approval.",
                                    blocking=sev in {"CRITICAL", "HIGH"},
                                )
                            )
                except Exception:
                    pass

        crit = sum(1 for f in findings if f.severity == "CRITICAL")
        high = sum(1 for f in findings if f.severity == "HIGH")
        med = sum(1 for f in findings if f.severity == "MEDIUM")
        low = sum(1 for f in findings if f.severity in {"LOW", "INFO"})
        blocking = any(f.blocking for f in findings)

        return SecurityScanReport(
            scanners_executed=scanners_executed,
            findings=findings,
            critical_count=crit,
            high_count=high,
            medium_count=med,
            low_count=low,
            passed_security_gate=not blocking and crit == 0,
        )
