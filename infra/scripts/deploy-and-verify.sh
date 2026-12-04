#!/usr/bin/env bash
set -euo pipefail

# APEX AI Automated Kubernetes Rollout, Health Smoke Verification & Auto-Rollback
# Usage: ./infra/scripts/deploy-and-verify.sh <namespace> <image_owner> <image_tag> [smoke_base_url]

NAMESPACE="${1:?Namespace required (e.g. apex-ai-staging or apex-ai)}"
IMAGE_OWNER="${2:?GHCR repository owner required}"
IMAGE_TAG="${3:?Immutable image tag required (e.g. sha-abcdef1234)}"
SMOKE_BASE_URL="${4:-}"
ROLLOUT_TIMEOUT="${ROLLOUT_TIMEOUT:-180s}"

BACKEND_IMG="ghcr.io/${IMAGE_OWNER}/apex-ai-backend:${IMAGE_TAG}"
AI_ENGINE_IMG="ghcr.io/${IMAGE_OWNER}/apex-ai-engine:${IMAGE_TAG}"

echo "==> Deploying APEX AI (${IMAGE_TAG}) to namespace '${NAMESPACE}'"
kubectl get namespace "${NAMESPACE}" >/dev/null 2>&1 || kubectl create namespace "${NAMESPACE}"

# Update deployment images atomically to immutable commit-SHA tags
kubectl -n "${NAMESPACE}" set image deployment/apex-backend backend="${BACKEND_IMG}" --record=false
kubectl -n "${NAMESPACE}" set image deployment/apex-ai-engine ai-engine="${AI_ENGINE_IMG}" --record=false

rollback_all() {
  echo "::error::Deployment verification failed — initiating automatic health-based rollback!"
  kubectl -n "${NAMESPACE}" rollout undo deployment/apex-backend || true
  kubectl -n "${NAMESPACE}" rollout undo deployment/apex-ai-engine || true
  kubectl -n "${NAMESPACE}" rollout status deployment/apex-backend --timeout="${ROLLOUT_TIMEOUT}" || true
  kubectl -n "${NAMESPACE}" rollout status deployment/apex-ai-engine --timeout="${ROLLOUT_TIMEOUT}" || true
  exit 1
}

echo "==> Waiting for rollouts (timeout=${ROLLOUT_TIMEOUT})"
kubectl -n "${NAMESPACE}" rollout status deployment/apex-backend --timeout="${ROLLOUT_TIMEOUT}" || rollback_all
kubectl -n "${NAMESPACE}" rollout status deployment/apex-ai-engine --timeout="${ROLLOUT_TIMEOUT}" || rollback_all

echo "==> Verifying pod readiness probes"
kubectl -n "${NAMESPACE}" wait --for=condition=Ready pod -l app=apex-backend --timeout=90s || rollback_all
kubectl -n "${NAMESPACE}" wait --for=condition=Ready pod -l app=apex-ai-engine --timeout=90s || rollback_all

if [[ -n "${SMOKE_BASE_URL}" ]]; then
  echo "==> Running post-deployment HTTP smoke checks against ${SMOKE_BASE_URL}"
  for attempt in 1 2 3 4 5; do
    if curl -fsS --max-time 10 "${SMOKE_BASE_URL}/actuator/health/readiness" | grep -q '"status":"UP"'; then
      echo "Smoke check passed on attempt ${attempt}: /actuator/health/readiness is UP"
      exit 0
    fi
    echo "Attempt ${attempt}/5 failed, retrying in 5s..."
    sleep 5
  done
  rollback_all
fi

echo "==> Deployment '${IMAGE_TAG}' in namespace '${NAMESPACE}' verified healthy."
