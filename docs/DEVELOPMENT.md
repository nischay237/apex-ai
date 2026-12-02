# Development Guide

## Prerequisites
Java 21, Maven 3.9+, Python 3.11+ (3.13 used in CI), Node 22, Docker (optional, for Testcontainers and live sandbox).

## Run each service
```bash
# Control Plane (local H2 without Docker/Postgres; use spring-boot:run for PostgreSQL)
mvn -f backend/pom.xml spring-boot:test-run -Dspring-boot.run.profiles=test

# AI Engine
cd ai-engine && python -m venv .venv && . .venv/bin/activate
pip install -e ".[dev]" && uvicorn app.main:app --port 8000

# Sandbox Orchestrator
cd sandbox-orchestrator && pip install -r requirements.txt && uvicorn app.main:app --port 8001

# Frontend (proxies /api to :8080)
cd frontend && npm ci && npm run dev
```

## Verify (each suite is independent)
```bash
mvn -f backend/pom.xml test
cd ai-engine && ruff check app tests && pytest
cd sandbox-orchestrator && pytest
cd frontend && npm run typecheck && npm test && npm run build
```

## Conventions
- Commits: Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `perf:`). See `CONTRIBUTING.md`.
- Frontend design tokens live in `frontend/src/styles/tokens.css`; shared primitives in `frontend/src/components/ui/`. Do not add page-local copies of table, dialog, or badge components.
- Server state goes through TanStack Query; UI-only state (sidebar, theme, toasts) in `uiStore`.
- Any new relationship shown in the Repository Graph must come from `ai-engine/app/intelligence/repo_graph.py`, never from client-side guesses.
