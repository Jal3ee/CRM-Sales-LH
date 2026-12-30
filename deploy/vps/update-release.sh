#!/usr/bin/env bash
# Atomic release update for CRM Sales LH on Ubuntu 24.04 VPS (43.157.224.125)
# Triggered automatically by GitHub Actions on push to main, or manually via tools/package_handoff.py.
set -euo pipefail

ARCHIVE="${1:-/home/ubuntu/crm-release-source.zip}"
if [[ ! -f "$ARCHIVE" ]]; then
  echo "Source archive not found at $ARCHIVE" >&2
  exit 1
fi

RELEASE="/opt/crm-sales-lh/releases/v0.6-health-20261019"
install -d -o crm-sales-lh -g crm-sales-lh -m 755 "$RELEASE"

python3 - "$ARCHIVE" "$RELEASE" <<'PY'
import shutil, sys
from pathlib import Path
from zipfile import ZipFile

archive_path = Path(sys.argv[1])
root = Path(sys.argv[2]).resolve()
with ZipFile(archive_path) as z:
    for name in z.namelist():
        if not (root / name).resolve().is_relative_to(root):
            raise RuntimeError(f"Unsafe path in archive: {name}")
    # Remove stale source directories so deleted files don't break TypeScript builds
    for stale_dir in ("src", "db", "tests", "tools", "public"):
        target = root / stale_dir
        if target.exists():
            shutil.rmtree(target)
    z.extractall(root)
PY

chown -R crm-sales-lh:crm-sales-lh "$RELEASE"
cd "$RELEASE"

# Apply any new SQL migrations in db/*.sql atomically before preflight
python3 - "$RELEASE" <<'PY'
import sys, subprocess
from pathlib import Path

root = Path(sys.argv[1])
psql = ['runuser', '-u', 'postgres', '--', 'psql', '-X', '-p', '55432', '-d', 'crm_sales_lh', '-v', 'ON_ERROR_STOP=1']
applied_out = subprocess.run(
    psql + ['-Atc', 'SELECT name FROM crm_lh.migrations'],
    text=True, capture_output=True, check=True
).stdout.splitlines()
applied = {line.strip() for line in applied_out if line.strip()}

for sql_file in sorted((root / 'db').glob('[0-9][0-9][0-9]_*.sql')):
    mig_name = sql_file.stem
    if mig_name in applied:
        continue
    sql_body = sql_file.read_text(encoding='utf-8')
    tx_sql = (
        "BEGIN; LOCK TABLE crm_lh.migrations IN EXCLUSIVE MODE;\n"
        + sql_body
        + f"\nINSERT INTO crm_lh.migrations(name) VALUES('{mig_name}');\n"
        + "GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA crm_lh TO crm_sales_lh_app;\n"
        + "GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA crm_lh TO crm_sales_lh_app;\n"
        + "COMMIT;\n"
    )
    subprocess.run(psql, input=tx_sql, text=True, check=True)
    print(f"Applied new database migration: {mig_name}")
PY

# Install dependencies if node_modules is missing, then build & run unit tests
if [[ ! -d "$RELEASE/node_modules" ]]; then
  runuser -u crm-sales-lh -- env PATH=/opt/crm-sales-lh/runtime/node/bin:/usr/bin:/bin npm ci --no-audit --no-fund
fi
runuser -u crm-sales-lh -- env PATH=/opt/crm-sales-lh/runtime/node/bin:/usr/bin:/bin npm run build
runuser -u crm-sales-lh -- env PATH=/opt/crm-sales-lh/runtime/node/bin:/usr/bin:/bin APP_ENCRYPTION_KEY="$(openssl rand -hex 32)" npm test

# Run production preflight (verifies PG 16, TLS, migrations, and Google Drive/MFA encryption keys)
runuser -u crm-sales-lh -- env CRM_ENV_FILE=/etc/crm-sales-lh/production.env /opt/crm-sales-lh/runtime/node/bin/node dist/server/production-preflight.js

# Point current symlink and restart service
ln -sfn "$RELEASE" /opt/crm-sales-lh/current
systemctl restart crm-sales-lh
curl --fail --silent --retry 8 --retry-connrefused --retry-delay 1 http://127.0.0.1:3001/api/health/live
rm -f -- "$ARCHIVE"
echo "VPS deployment succeeded and live health check passed."
