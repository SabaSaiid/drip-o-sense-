#!/usr/bin/env bash
set -euo pipefail
DB_PATH="${1:-/var/lib/drip-sense/drip-sense.db}"
BACKUP_DIR="${2:-/mnt/backup/drip-sense}"
mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="$BACKUP_DIR/drip-sense-$STAMP.db"
node -e "
  import('node:sqlite').then(({ DatabaseSync }) => {
    const db = new DatabaseSync('$DB_PATH');
    db.exec(\"VACUUM INTO '$OUT'\");
    db.close();
    console.log('Backup written:', '$OUT');
  });
"
find "$BACKUP_DIR" -name 'drip-sense-*.db' -mtime +14 -delete
