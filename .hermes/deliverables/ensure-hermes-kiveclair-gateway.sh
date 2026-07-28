#!/bin/bash
set -euo pipefail
CONTAINER="hermes-agent-cbch-hermes-agent-1"
/usr/bin/docker inspect "$CONTAINER" >/dev/null 2>&1 || exit 0
if ! /usr/bin/docker exec "$CONTAINER" sh -lc 'hermes -p kiveclair gateway status 2>/dev/null | grep -q "Gateway is running"'; then
  /usr/bin/docker exec "$CONTAINER" sh -lc 'mkdir -p /opt/data/logs && chown hermes:hermes /opt/data/logs'
  /usr/bin/docker exec -d -u hermes "$CONTAINER" sh -lc 'nohup hermes -p kiveclair gateway run >>/opt/data/logs/gateway-kiveclair.log 2>&1 </dev/null'
fi
