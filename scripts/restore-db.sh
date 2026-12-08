#!/usr/bin/env bash
# Verified PostgreSQL Restore Script for Da Ace Cribs Logs
# Usage:
#   DIRECT_URL="postgresql://..." ./scripts/restore-db.sh ./backups/da-ace-cribs-YYYYMMDDTHHMMSSZ.dump

set -euo pipefail

DUMP_FILE="${1:-}"
if [[ -z "${DUMP_FILE}" || ! -f "${DUMP_FILE}" ]]; then
  echo "Usage: DIRECT_URL=... $0 <path-to-backup.dump>" >&2
  exit 1
fi

TARGET_URL="${DIRECT_URL:-${DATABASE_URL:-}}"
if [[ -z "${TARGET_URL}" ]]; then
  echo "Error: DIRECT_URL or DATABASE_URL must be set." >&2
  exit 1
fi

CHECKSUM_FILE="${DUMP_FILE}.sha256"
if [[ -f "${CHECKSUM_FILE}" ]]; then
  echo "Verifying SHA-256 checksum..."
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum -c "${CHECKSUM_FILE}"
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 -c "${CHECKSUM_FILE}"
  fi
fi

echo "Validating dump archive structure..."
pg_restore --list "${DUMP_FILE}" > /dev/null

PG_CONN_URL="${TARGET_URL%%\?*}"

echo "Restoring database (clean + single transaction)..."
pg_restore \
  --clean \
  --if-exists \
  --no-owner \
  --no-acl \
  --single-transaction \
  --dbname="${PG_CONN_URL}" \
  "${DUMP_FILE}"

echo "Running post-restore sanity verification..."
psql "${PG_CONN_URL}" -v ON_ERROR_STOP=1 -c '
  SELECT
    (SELECT count(*) FROM "User")       AS users,
    (SELECT count(*) FROM "DailyLog")   AS daily_logs,
    (SELECT count(*) FROM "LogVersion") AS log_versions,
    (SELECT count(*) FROM "FuelEntry")  AS fuel_entries,
    (SELECT count(*) FROM "AuditEvent") AS audit_events;
'

echo "Restore completed successfully."
