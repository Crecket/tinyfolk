# claude-mates

Little live mates for your Claude Code agents and subagents. This is the MVP: plain boxes in a web page, to test the data flow before any art.

## Run

Needs Node.js 20 or newer. No `npm install`.

```bash
./start.sh
```

Open http://localhost:4747. Set `MATES_PORT` to use another port.

## Connect Claude Code

Print the hooks block, with the right path to `hook.sh` filled in:

```bash
./start.sh hooks
```

Merge its `hooks` entries into `~/.claude/settings.json` (keep any hooks you already have), then start a new Claude Code session. The hook posts each event to the server with a 1 second timeout and always exits cleanly, so Claude is never slowed or blocked when the server is off.

To try it without touching your settings, save the block to a file and pass it to one session:

```bash
./start.sh hooks > /tmp/mates-hooks.json && claude --settings /tmp/mates-hooks.json
```

## Naming subagents

A subagent is named from a `[Name]` tag at the start of its Agent call's description, for example `[Pip] review auth`. Without a tag it gets a name from a word list. To have your agents name their subagents, add this line to your CLAUDE.md or AGENTS.md:

> When spawning a subagent, start its description with a short name in brackets, e.g. `[Pip] review auth`.

## States

| | |
|---|---|
| 🔨 working | running a turn or a tool (the tool name is shown) |
| 💤 sleepy | waiting for your next prompt |
| ❗ needs you | waiting for a permission answer |
| 👋 done | finished, leaves after a few seconds |

## Files

- `server.js`: receives hook events, keeps state, pushes it to the page over WebSocket. No dependencies.
- `hook.sh`: the hook command, a single `curl`.
- `index.html`: the page.
- `events.log`: every raw event received, shortened, for checking what Claude sends. It contains prompt text and tool inputs, stays local and is ignored by git. Delete it whenever you like.

## Browser extension

Shows the mates in the bottom-right corner of every page, for Chrome and Firefox. The toolbar popup has an on/off switch and a "Hide on this site" toggle. The strip hides itself when the server is off or no agents are running.

Chrome on Windows may refuse to load an unpacked extension from a WSL path, so copy it to a Windows folder first:

```bash
mkdir -p /mnt/d/Claude/claude-mates && rm -rf /mnt/d/Claude/claude-mates/extension && cp -r extension /mnt/d/Claude/claude-mates/
```

- **Chrome:** open `chrome://extensions`, turn on Developer mode, choose "Load unpacked" and pick the copied `extension` folder. After changing the code, copy again and press the reload icon on the extension.
- **Firefox:** open `about:debugging#/runtime/this-firefox`, choose "Load Temporary Add-on" and pick `manifest.json` in that folder. Firefox removes temporary add-ons when it restarts.

Chrome will warn that the extension can "read and change all your data on all websites". It needs that to draw on every page; it never reads the pages.
