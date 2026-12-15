#!/usr/bin/env bash
# Nightly logical backup with 14-day retention. Run from cron:
#   0 2 * * * /path/to/infra/backup.sh >> /var/log/nutricloud-backup.log 2>&1
set -euo pipefail
STAMP=$(date +%F-%H%M)
DIR=${BACKUP_DIR:-/var/backups/nutricloud}
mkdir -p "$DIR"
pg_dump "${DATABASE_URL:?DATABASE_URL required}" --format=custom --file "$DIR/nutricloud-$STAMP.dump"
echo "backup written: $DIR/nutricloud-$STAMP.dump"
find "$DIR" -name 'nutricloud-*.dump' -mtime +14 -delete
echo "retention applied (14 days)"
