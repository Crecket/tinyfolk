# claude-mates

Little live mates for your Claude Code agents and subagents, in a web page and on every website through a browser extension. This is an early version: plain boxes and emoji, to test the idea before any art.

## Setup

Needs Node.js 20 or newer. No `npm install`.

```bash
node setup.js
```

It asks three things, and Enter accepts each default:

1. Add the hooks to `~/.claude/settings.json`, so every Claude Code session shows up. Your other settings and hooks are kept, and the original file is backed up once as `settings.json.mates-backup`.
2. Pick a theme.
3. On WSL, copy the browser extension to a Windows folder (`D:\Claude\claude-mates\extension`), because Windows browsers load unpacked extensions more reliably from there.

`node setup.js --yes` accepts every default. `node setup.js --uninstall` removes the hooks.

## Run

```bash
npm start
```

Open http://localhost:4747. Set `MATES_PORT` to use another port. If the server is already running, `npm start` says so and exits.

The hook posts each event to the server with a 1 second timeout and always exits cleanly, so Claude is never slowed or blocked when the server is off.

## Browser extension

Shows the mates in the bottom-right corner of every page, for Chrome and Firefox. The toolbar popup has an on/off switch, the theme picker and a "Hide on this site" toggle. The strip hides itself when the server is off or no agents are running.

- **Chrome:** open `chrome://extensions`, turn on Developer mode, choose "Load unpacked" and pick the extension folder setup printed. After changing the code, run setup again and press the reload icon on the extension.
- **Firefox:** open `about:debugging#/runtime/this-firefox`, choose "Load Temporary Add-on" and pick `manifest.json` in that folder. Firefox removes temporary add-ons when it restarts.

Chrome will warn that the extension can "read and change all your data on all websites". It needs that to draw on every page; it never reads the pages.

## Themes

A theme sets the mates' names, the emoji for working and done, what each tool looks like ("🔥 forging" for Bash in Medieval), role titles for main agents and subagents, and colours. Switch themes on the page or in the extension popup; every open page and browser follows, and mates are renamed on the spot.

Built in: Office, Medieval, Factory, Space station, Garden. To add one, copy a file in `themes/` and edit it; it shows up after a server restart. Sleepy (💤) and needs-you (❗) stay the same in every theme so they are always recognisable.

## Naming subagents

A subagent is named from a `[Name]` tag at the start of its Agent call's description, for example `[Pip] review auth`. Without a tag it gets a name from the theme's list, picked by its id, so it keeps the same name. To have your agents name their subagents, add this line to your CLAUDE.md or AGENTS.md:

> When spawning a subagent, start its description with a short name in brackets, e.g. `[Pip] review auth`.

## States

| | |
|---|---|
| working | running a turn or a tool (the theme decides the emoji) |
| 💤 sleepy | waiting for your next prompt |
| ❗ needs you | waiting for a permission answer |
| done | finished, leaves after a few seconds |

## Files

- `setup.js`: the one setup script.
- `server.js`: receives hook events, keeps state, pushes it to pages over WebSocket. No dependencies.
- `hook.sh`: the hook command, a single `curl`. It stays a shell script because Claude runs it on every tool call, and starting Node each time would add about 50 ms.
- `index.html`: the page.
- `extension/`: the Chrome/Firefox extension.
- `themes/`: one JSON file per theme.
- `events.log`: every raw event received, shortened, for checking what Claude sends. It contains prompt text and tool inputs, stays local and is ignored by git. Delete it whenever you like.
