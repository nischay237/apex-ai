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

## 3. Production Kubernetes Deployment
- Core workloads: [infra/k8s/apex-ai-stack.yaml](../infra/k8s/apex-ai-stack.yaml)
- Autoscaling & Zero-Trust NetworkPolicies: [infra/k8s/hpa-and-networkpolicies.yaml](../infra/k8s/hpa-and-networkpolicies.yaml)
- CI/CD Promotion Policy: `.github/workflows/ci.yml` deploys `main` to protected `staging` environment and requires **manual human approval** on release tags (`v*`) for `production`.
- Never deploy `sandbox-orchestrator` onto nodes holding database or cloud IAM credentials; enforce `--runtime=runsc` (gVisor) or Kata Containers on dedicated worker pools.
