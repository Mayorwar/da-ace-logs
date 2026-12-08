# Automated PostgreSQL Backup Script (Windows PowerShell)
# Usage: .\scripts\backup-db.ps1 [-BackupDir ".\backups"] [-RetentionDays 30]

param(
  [string]$BackupDir = ".\backups",
  [int]$RetentionDays = 30,
  [string]$PgBinDir = "C:\Program Files\PostgreSQL\17\bin"
)

$ErrorActionPreference = "Stop"

# Load DIRECT_URL / DATABASE_URL from .env if not already set in environment
if ((-not $env:DIRECT_URL -or -not $env:DATABASE_URL) -and (Test-Path ".env")) {
  Get-Content ".env" | ForEach-Object {
    if (-not $env:DIRECT_URL -and $_ -match '^DIRECT_URL="?([^"]+)"?$') {
      $env:DIRECT_URL = $Matches[1]
    }
    if (-not $env:DATABASE_URL -and $_ -match '^DATABASE_URL="?([^"]+)"?$') {
      $env:DATABASE_URL = $Matches[1]
    }
  }
}

# Prefer DIRECT_URL (session-mode pooler / direct Postgres) over transaction-mode DATABASE_URL for pg_dump
$targetUrl = if ($env:DIRECT_URL) { $env:DIRECT_URL } else { $env:DATABASE_URL }

if (-not $targetUrl) {
  throw "DIRECT_URL or DATABASE_URL must be set in environment or .env"
}

$pgDump = if (Get-Command pg_dump -ErrorAction SilentlyContinue) { "pg_dump" } else { Join-Path $PgBinDir "pg_dump.exe" }
$pgRestore = if (Get-Command pg_restore -ErrorAction SilentlyContinue) { "pg_restore" } else { Join-Path $PgBinDir "pg_restore.exe" }

New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$timestamp = (Get-Date).ToUniversalTime().ToString("yyyyMMddTHHmmssZ")
$filePath = Join-Path $BackupDir "da-ace-cribs-$timestamp.dump"
$connUrl = ($targetUrl -split '\?')[0]

& $pgDump --format=custom --compress=9 --no-owner --no-acl --file="$filePath" "$connUrl"
if ($LASTEXITCODE -ne 0) { throw "pg_dump failed with exit code $LASTEXITCODE" }

# Verify archive readability
& $pgRestore --list "$filePath" | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Backup archive verification failed" }

# Write SHA-256 checksum
$hash = (Get-FileHash -Algorithm SHA256 -Path $filePath).Hash.ToLowerInvariant()
"$hash  $(Split-Path -Leaf $filePath)" | Set-Content -Path "$filePath.sha256"

# Prune old backups
$cutoff = (Get-Date).AddDays(-$RetentionDays)
Get-ChildItem -Path $BackupDir -Filter "da-ace-cribs-*.dump*" |
  Where-Object { $_.LastWriteTime -lt $cutoff } |
  Remove-Item -Force

$sizeBytes = (Get-Item $filePath).Length
Write-Output (@{
  timestamp = (Get-Date).ToUniversalTime().ToString("o")
  level = "info"
  event = "backup.completed"
  file = (Split-Path -Leaf $filePath)
  sizeBytes = $sizeBytes
  sha256 = $hash
} | ConvertTo-Json -Compress)
