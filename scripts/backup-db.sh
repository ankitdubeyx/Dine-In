#!/usr/bin/env bash
set -euo pipefail

# Daily PostgreSQL backup script for dine-in-qr-backend.
# Usage: DATABASE_URL="postgresql://..." ./scripts/backup-db.sh

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "ERROR: DATABASE_URL must be set" >&2
  exit 1
fi

BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/dine_in_qr_${TIMESTAMP}.dump"

mkdir -p "${BACKUP_DIR}"

echo "[backup] Dumping PostgreSQL database to ${OUT_FILE}..."
pg_dump "${DATABASE_URL}" \
  --format=custom \
  --no-owner \
  --no-acl \
  --compress=6 \
  --file="${OUT_FILE}"

echo "[backup] Pruning backups older than ${RETENTION_DAYS} days in ${BACKUP_DIR}..."
find "${BACKUP_DIR}" -type f -name "dine_in_qr_*.dump" -mtime "+${RETENTION_DAYS}" -delete || true

echo "[backup] Completed: ${OUT_FILE}"
