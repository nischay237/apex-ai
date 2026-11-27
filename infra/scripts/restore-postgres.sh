#!/usr/bin/env bash
set -euo pipefail

# APEX AI — Verified PostgreSQL 17 Restore Script
if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <path-to-backup.dump>"
  exit 1
fi

DUMP_FILE="$1"
: "${PGHOST:=localhost}"
: "${PGPORT:=5432}"
: "${PGDATABASE:=apex_ai}"
: "${PGUSER:=apex}"

if [[ -f "${DUMP_FILE}.sha256" ]]; then
  echo "[restore] Verifying SHA-256 integrity checksum..."
  sha256sum -c "${DUMP_FILE}.sha256"
fi

echo "[restore] Restoring ${DUMP_FILE} into ${PGDATABASE} on ${PGHOST}:${PGPORT}..."
pg_restore --clean --if-exists --no-owner --no-privileges --single-transaction \
  --host="$PGHOST" --port="$PGPORT" --username="$PGUSER" --dbname="$PGDATABASE" \
  "$DUMP_FILE"

echo "[restore] Running post-restore sanity verification..."
psql --host="$PGHOST" --port="$PGPORT" --username="$PGUSER" --dbname="$PGDATABASE" \
  -c "SELECT count(*) AS organizations FROM apex.organizations; SELECT count(*) AS executions FROM apex.workflow_executions;"
echo "[restore] Restore verified successfully."
