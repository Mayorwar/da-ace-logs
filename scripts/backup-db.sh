#!/usr/bin/env bash
# Automated PostgreSQL Nightly Backup Script for Da Ace Cribs Logs
# Target RPO: <= 24 hours | Target RTO: <= 4 hours
#
# Required env (prefers DIRECT_URL for Supabase/PgBouncer compatibility):
#   DIRECT_URL     (postgresql://user:pass@host:5432/postgres — session-mode/direct)
#   DATABASE_URL   (fallback if DIRECT_URL is unset)
# Optional env:
#   BACKUP_DIR              (default: ./backups)
#   BACKUP_RETENTION_DAYS   (default: 30)
#   BACKUP_S3_URI           (e.g. s3://da-ace-cribs-backups/postgres/ — requires aws cli)

set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILENAME="da-ace-cribs-${TIMESTAMP}.dump"
FILEPATH="${BACKUP_DIR}/${FILENAME}"
CHECKSUM_PATH="${FILEPATH}.sha256"

TARGET_URL="${DIRECT_URL:-${DATABASE_URL:-}}"
if [[ -z "${TARGET_URL}" ]]; then
  echo '{"level":"error","event":"backup.missing_database_url","message":"DIRECT_URL or DATABASE_URL is required"}' >&2
  exit 1
fi

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

# Strip query parameters (e.g. ?schema=public / ?pgbouncer=true) for libpq
PG_CONN_URL="${TARGET_URL%%\?*}"

START_EPOCH="$(date +%s)"

pg_dump \
  --format=custom \
  --compress=9 \
  --no-owner \
  --no-acl \
  --file="${FILEPATH}" \
  "${PG_CONN_URL}"

chmod 600 "${FILEPATH}"

# Integrity verification: ensure archive table of contents is readable
pg_restore --list "${FILEPATH}" > /dev/null

# Generate SHA-256 checksum
if command -v sha256sum >/dev/null 2>&1; then
  sha256sum "${FILEPATH}" > "${CHECKSUM_PATH}"
elif command -v shasum >/dev/null 2>&1; then
  shasum -a 256 "${FILEPATH}" > "${CHECKSUM_PATH}"
fi

# Optional off-site upload (S3 / Cloudflare R2 / Backblaze B2 via AWS CLI)
if [[ -n "${BACKUP_S3_URI:-}" ]]; then
  aws s3 cp "${FILEPATH}" "${BACKUP_S3_URI%/}/${FILENAME}" --only-show-errors
  if [[ -f "${CHECKSUM_PATH}" ]]; then
    aws s3 cp "${CHECKSUM_PATH}" "${BACKUP_S3_URI%/}/${FILENAME}.sha256" --only-show-errors
  fi
fi

# Prune local backups older than retention policy
find "${BACKUP_DIR}" -type f \( -name "da-ace-cribs-*.dump" -o -name "da-ace-cribs-*.dump.sha256" \) -mtime "+${RETENTION_DAYS}" -delete

END_EPOCH="$(date +%s)"
SIZE_BYTES="$(wc -c < "${FILEPATH}" | tr -d ' ')"

echo "{\"timestamp\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",\"level\":\"info\",\"event\":\"backup.completed\",\"file\":\"${FILENAME}\",\"sizeBytes\":${SIZE_BYTES},\"durationSec\":$((END_EPOCH - START_EPOCH)),\"retentionDays\":${RETENTION_DAYS}}"
