#!/bin/sh
# Forwards a Claude Code hook event (JSON on stdin) to the tinyfolk server. Never blocks or fails.
curl -s -m 1 -X POST -H 'Content-Type: application/json' --data-binary @- "http://127.0.0.1:${MATES_PORT:-4747}/event" >/dev/null 2>&1
exit 0
