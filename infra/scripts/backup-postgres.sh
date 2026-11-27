#!/usr/bin/env bash
set -euo pipefail

# APEX AI — PostgreSQL 17 Automated Logical Backup Script (RPO <= 15 min when scheduled via CronJob)
: "${PGHOST:=localhost}"
: "${PGPORT:=5432}"
: "${PGDATABASE:=apex_ai}"
: "${PGUSER:=apex}"
: "${BACKUP_DIR:=./backups}"

mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/apex_ai_${STAMP}.dump"

echo "[backup] Starting pg_dump (custom compressed format) -> ${OUT_FILE}"
pg_dump --format=custom --compress=9 --no-owner --no-privileges \
  --host="$PGHOST" --port="$PGPORT" --username="$PGUSER" "$PGDATABASE" \
  --file="$OUT_FILE"

sha256sum "$OUT_FILE" > "${OUT_FILE}.sha256"
echo "[backup] Completed and checksummed: ${OUT_FILE} ($(du -h "$OUT_FILE" | cut -f1))"
