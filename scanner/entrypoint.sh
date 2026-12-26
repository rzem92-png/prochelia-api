#!/bin/bash
set -euo pipefail
mkdir -p /run/clamav /var/log/clamav
chown -R clamav:clamav /run/clamav /var/log/clamav /var/lib/clamav
su -s /bin/sh clamav -c 'exec clamd --foreground --config-file=/etc/clamav/clamd.conf' &
CLAMD_PID=$!
su -s /bin/sh clamav -c 'exec python3 /app/server.py' &
SERVER_PID=$!
terminate() {
  kill "$SERVER_PID" "$CLAMD_PID" 2>/dev/null || true
  wait "$SERVER_PID" "$CLAMD_PID" 2>/dev/null || true
}
trap terminate TERM INT
wait -n "$SERVER_PID" "$CLAMD_PID"
terminate
