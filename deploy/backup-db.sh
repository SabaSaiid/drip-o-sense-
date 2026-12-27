#!/usr/bin/env bash
set -euo pipefail
DB_PATH="${1:-/var/lib/drip-sense/drip-sense.db}"
BACKUP_DIR="${2:-/mnt/backup/drip-sense}"
if [[ ! -f "$DB_PATH" ]]; then
  echo "Error: database file not found: $DB_PATH" >&2
  exit 1
fi
mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="$BACKUP_DIR/drip-sense-$STAMP.db"
node -e '
  const [dbPath, outPath] = process.argv.slice(1);
  const sqlPath = outPath.replaceAll("\x27", "\x27\x27");
  import("node:sqlite").then(({ DatabaseSync }) => {
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      db.exec(`VACUUM INTO \x27${sqlPath}\x27`);
    } finally {
      db.close();
    }
    console.log("Backup written:", outPath);
  });
' "$DB_PATH" "$OUT"
find "$BACKUP_DIR" -name 'drip-sense-*.db' -mtime +14 -delete
