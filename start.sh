#!/bin/sh
# Starts claude-mates. "./start.sh hooks" prints the hooks block to paste into ~/.claude/settings.json.
cd "$(dirname "$0")"

if [ "$1" = "hooks" ]; then
  HOOK="$(pwd)/hook.sh"
  node -e '
    const hook = { type: "command", command: process.argv[1], timeout: 2 };
    const events = ["SessionStart","SessionEnd","UserPromptSubmit","PreToolUse","PostToolUse","PermissionRequest","Notification","Stop","SubagentStart","SubagentStop","PreCompact"];
    const tool = ["PreToolUse","PostToolUse","PermissionRequest"];
    const hooks = Object.fromEntries(events.map(e => [e, [tool.includes(e) ? { matcher: "*", hooks: [hook] } : { hooks: [hook] }]]));
    console.log(JSON.stringify({ hooks }, null, 2));
  ' "$HOOK"
  exit 0
fi

if ! command -v node >/dev/null 2>&1; then echo "Node.js 20 or newer is required: https://nodejs.org"; exit 1; fi
MAJOR=$(node -p 'process.versions.node.split(".")[0]')
if [ "$MAJOR" -lt 20 ]; then echo "Node.js 20 or newer is required (found $(node -v))"; exit 1; fi

exec node server.js
