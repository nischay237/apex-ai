#!/usr/bin/env python3
"""
APEX AI OSV-Scanner Severity Gate.
Parses OSV-Scanner JSON output and fails CI (exit 1) when any CRITICAL or HIGH
vulnerability (CVSS >= 7.0 or database_specific severity CRITICAL/HIGH) is found
across pinned repository lockfiles. Never swallows errors via continue-on-error.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

BLOCKING_SEVERITIES = {"CRITICAL", "HIGH"}


def _max_severity(vuln: dict) -> tuple[str, float]:
    db_sev = str((vuln.get("database_specific") or {}).get("severity", "")).upper()
    max_score = 0.0
    for sev in vuln.get("severity") or []:
        score_raw = str(sev.get("score", ""))
        try:
            max_score = max(max_score, float(score_raw))
        except ValueError:
            pass
    if max_score >= 9.0 or db_sev == "CRITICAL":
        return "CRITICAL", max_score
    if max_score >= 7.0 or db_sev in {"HIGH", "MODERATE_HIGH"}:
        return "HIGH", max_score
    if max_score >= 4.0 or db_sev in {"MODERATE", "MEDIUM"}:
        return "MEDIUM", max_score
    return db_sev or "LOW", max_score


def main(report_path: str) -> int:
    path = Path(report_path)
    if not path.exists():
        print(f"ERROR: OSV report file not found: {report_path}", file=sys.stderr)
        return 2

    raw = path.read_text(encoding="utf-8").strip()
    if not raw:
        print("OSV Gate PASSED: empty report (0 vulnerabilities detected).")
        return 0

    data = json.loads(raw)
    blocking: list[str] = []
    advisory: list[str] = []

    for result in data.get("results") or []:
        source = (result.get("source") or {}).get("path", "unknown")
        for pkg_entry in result.get("packages") or []:
            pkg = pkg_entry.get("package") or {}
            pkg_label = f"{pkg.get('ecosystem', '?')}:{pkg.get('name', '?')}@{pkg.get('version', '?')}"
            for vuln in pkg_entry.get("vulnerabilities") or []:
                vid = vuln.get("id", "UNKNOWN")
                sev_label, score = _max_severity(vuln)
                line = f"[{sev_label}] {vid} ({pkg_label} in {source}) score={score:.1f}"
                if sev_label in BLOCKING_SEVERITIES:
                    blocking.append(line)
                else:
                    advisory.append(line)

    print(f"OSV-Scanner Summary: blocking(CRITICAL/HIGH)={len(blocking)}, advisory(MEDIUM/LOW)={len(advisory)}")
    for item in advisory[:20]:
        print(f"  ADVISORY: {item}")
    for item in blocking:
        print(f"  BLOCKING: {item}", file=sys.stderr)

    if blocking:
        print(f"FAILED: {len(blocking)} CRITICAL/HIGH dependency vulnerabilities detected.", file=sys.stderr)
        return 1

    print("OSV Gate PASSED: 0 CRITICAL/HIGH vulnerabilities detected.")
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print("Usage: python3 infra/scripts/osv-gate.py <osv-report.json>", file=sys.stderr)
        sys.exit(2)
    sys.exit(main(sys.argv[1]))
