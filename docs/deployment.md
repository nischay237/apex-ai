# APEX AI — Deployment & Operations Guide

## 1. Local Development (Zero Docker Required)
1. **Control Plane**:
   ```bash
   cd backend
   mvn spring-boot:run -Dspring-boot.run.profiles=local
   ```
2. **AI Execution Plane**:
   ```bash
   cd ai-engine
   uvicorn app.main:app --host 127.0.0.1 --port 8000
   ```
3. **Sandbox Orchestrator**:
   ```bash
   cd sandbox-orchestrator
   uvicorn app.main:app --host 127.0.0.1 --port 8090
   ```
4. **Enterprise Frontend**:
   ```bash
   cd frontend && npm ci && npm run dev
   ```

## 2. Full Containerized Stack (Docker Compose)
```bash
cp .env.example .env
# Populate ALL required >=32-byte distinct secrets in .env (Compose fails fast on missing secrets)
docker compose up -d --build

# Optional: full observability (OTel Collector, Prometheus, Grafana, ClickHouse, MinIO, Langfuse v3)
docker compose --profile observability up -d
```

## 3. Production Kubernetes Deployment & CI/CD Gates
- Core workloads: [infra/k8s/apex-ai-stack.yaml](../infra/k8s/apex-ai-stack.yaml)
- Autoscaling & Zero-Trust NetworkPolicies: [infra/k8s/hpa-and-networkpolicies.yaml](../infra/k8s/hpa-and-networkpolicies.yaml)
- Automated rollout, HTTP health smoke checks, and automatic `kubectl rollout undo` rollback: [infra/scripts/deploy-and-verify.sh](../infra/scripts/deploy-and-verify.sh)
- Supply-chain security gates in [.github/workflows/ci.yml](../.github/workflows/ci.yml):
  - **Gitleaks v8.30.1** (secret scanning with `.gitleaks.toml`)
  - **Semgrep** (OWASP Top 10 blocking on `ERROR` findings)
  - **Trivy (`v0.36.0`)** (blocking `exit-code: 1` on fixable `CRITICAL` CVEs; tracked JSON audit for `HIGH` with `.trivyignore` policy)
  - **OSV-Scanner (`v2.7.1`) + [infra/scripts/osv-gate.py](../infra/scripts/osv-gate.py)** (blocking on `CRITICAL`/`HIGH` CVEs across Maven, Python, and npm lockfiles — no `continue-on-error`)
  - **CycloneDX SBOM (`anchore/sbom-action@v0.24.4`)** + **GHCR immutable `sha-<commit>` images** + **keyless Cosign OIDC signing & verification**
- **Required GitHub Environment Configuration (not auto-provisioned)**:
  - Create GitHub Environment `staging` with secret `STAGING_KUBECONFIG` (base64 kubeconfig) and optional variable `STAGING_SMOKE_URL`.
  - Create GitHub Environment `production` with required manual reviewers, secret `PROD_KUBECONFIG`, and optional variable `PROD_SMOKE_URL`.
  - Until those external cluster secrets are configured, CI explicitly reports the rollout step as skipped (never claiming a live deployment occurred).
- Never deploy `sandbox-orchestrator` onto nodes holding database or cloud IAM credentials; enforce `--runtime=runsc` (gVisor) or Kata Containers on dedicated worker pools.
