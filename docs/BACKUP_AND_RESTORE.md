# Da Ace Cribs Logs — Backup & Disaster Recovery Runbook

## Recovery Targets

- **RPO (Recovery Point Objective):** ≤ 24 hours (automated nightly compressed `pg_dump` backups at `01:00 UTC` / `02:00 Africa/Lagos` + off-site object storage copy).
- **RTO (Recovery Time Objective):** ≤ 4 hours (verified single-command restore via `scripts/restore-db.sh` + Prisma migration/health verification).
- **Retention:** 30 days local + configurable object storage lifecycle (S3 / Cloudflare R2 / Backblaze B2).

---

## 1. Automated Nightly Backups

### Option A — Docker Compose Backup Sidecar (Single VPS)

Enable the built-in nightly backup container in [docker-compose.yml](../docker-compose.yml):

```bash
docker compose --profile backups up -d
```

This schedules `/usr/local/bin/backup-db.sh` daily at `01:00 UTC` (`02:00 WAT`), writes compressed custom-format dumps to `./backups/`, verifies each archive with `pg_restore --list`, generates a `.sha256` checksum, and prunes archives older than `BACKUP_RETENTION_DAYS` (default 30).

### Option B — Linux Host `cron` (Single VPS with Off-Site S3/R2 Copy)

1. Make scripts executable:
   ```bash
   chmod +x scripts/backup-db.sh scripts/restore-db.sh
   ```
2. Add a root/app crontab entry (`crontab -e`):
   ```cron
   # Nightly PostgreSQL backup at 02:00 Africa/Lagos (01:00 UTC)
   0 1 * * * cd /opt/da-ace-cribs-logs && set -a && . ./.env && set +a && BACKUP_S3_URI="s3://da-ace-cribs-backups/postgres/" ./scripts/backup-db.sh >> /var/log/da-ace-backup.log 2>&1

   # Nightly expired session & token cleanup at 02:30 Africa/Lagos (01:30 UTC)
   30 1 * * * cd /opt/da-ace-cribs-logs && npm run maintenance:cleanup >> /var/log/da-ace-cleanup.log 2>&1
   ```

### Option C — Windows Server Task Scheduler

Schedule `scripts/backup-db.ps1` daily at `02:00`:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "C:\path\to\da-ace-cribs-logs\scripts\backup-db.ps1"
```

### Option D — Managed PostgreSQL (Neon / Supabase / RDS)

Enable built-in daily automated snapshots + Point-in-Time Recovery (PITR) on the managed database provider, and optionally mirror weekly `pg_dump` exports via `scripts/backup-db.sh` to an independent S3/R2 bucket.

---

## 2. Step-by-Step Restore Procedure

Perform a full restore drill at least once per quarter on a staging database to guarantee RTO ≤ 4 hours.

1. **Locate the target backup archive** (local `./backups/` or download from off-site S3/R2):
   ```bash
   aws s3 cp s3://da-ace-cribs-backups/postgres/da-ace-cribs-YYYYMMDDTHHMMSSZ.dump ./backups/
   aws s3 cp s3://da-ace-cribs-backups/postgres/da-ace-cribs-YYYYMMDDTHHMMSSZ.dump.sha256 ./backups/
   ```

2. **Put the application in maintenance mode** (stop app container / pause writes) so no new logs or fuel entries are lost during restore:
   ```bash
   docker compose stop app
   ```

3. **Run the verified restore script**:
   ```bash
   set -a && . ./.env && set +a
   ./scripts/restore-db.sh ./backups/da-ace-cribs-YYYYMMDDTHHMMSSZ.dump
   ```
   The script automatically:
   - Verifies the `.sha256` checksum
   - Validates archive integrity via `pg_restore --list`
   - Restores cleanly inside a single transaction (`--single-transaction`)
   - Outputs row counts for `User`, `DailyLog`, `LogVersion`, `FuelEntry`, and `AuditEvent`

4. **Confirm schema migrations and restart the application**:
   ```bash
   npm run prisma:deploy
   docker compose start app
   ```

5. **Verify production health & auth**:
   - Check `GET https://your-domain/api/v1/health` returns `200` with `"database": "connected"`.
   - Log in as Super Admin and spot-check recent logs, fuel totals, and PDF generation.
