#!/usr/bin/env bash
set -euo pipefail

# Restore verification script: restores a .dump backup into a temporary scratch database,
# validates schema & row counts, and drops the scratch database afterwards.
# Usage: ADMIN_DATABASE_URL="postgresql://postgres:postgres@localhost:5432/postgres" ./scripts/restore-test.sh ./backups/dine_in_qr_xxx.dump

DUMP_FILE="${1:-}"
if [[ -z "${DUMP_FILE}" || ! -f "${DUMP_FILE}" ]]; then
  echo "Usage: $0 <path-to-backup.dump>" >&2
  exit 1
fi

if [[ -z "${ADMIN_DATABASE_URL:-}" ]]; then
  echo "ERROR: ADMIN_DATABASE_URL (pointing to maintenance 'postgres' DB) must be set" >&2
  exit 1
fi

SCRATCH_DB="dine_in_qr_restore_test_$(date +%s)"
SCRATCH_URL="${ADMIN_DATABASE_URL%/*}/${SCRATCH_DB}"

cleanup() {
  echo "[restore-test] Dropping scratch database ${SCRATCH_DB}..."
  psql "${ADMIN_DATABASE_URL}" -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"${SCRATCH_DB}\";" >/dev/null || true
}
trap cleanup EXIT

echo "[restore-test] Creating scratch database ${SCRATCH_DB}..."
psql "${ADMIN_DATABASE_URL}" -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"${SCRATCH_DB}\";" >/dev/null

echo "[restore-test] Restoring ${DUMP_FILE} into ${SCRATCH_DB}..."
pg_restore --dbname="${SCRATCH_URL}" --no-owner --no-acl --exit-on-error "${DUMP_FILE}"

echo "[restore-test] Running sanity checks..."
psql "${SCRATCH_URL}" -v ON_ERROR_STOP=1 -c "
  SELECT 'restaurants' AS table_name, COUNT(*) FROM restaurants
  UNION ALL SELECT 'tables', COUNT(*) FROM tables
  UNION ALL SELECT 'orders', COUNT(*) FROM orders
  UNION ALL SELECT 'bills', COUNT(*) FROM bills
  UNION ALL SELECT 'payments', COUNT(*) FROM payments;
"

echo "[restore-test] Restore verification PASSED."
