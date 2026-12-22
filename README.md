# tinyfolk

Little live mates for your Claude Code agents and subagents, in a web page and, through a browser extension, on the websites you pick. This is an early version, with two themes: Fantasy, a small pixel world where workers walk between rooms and show what they do in speech bubbles (hover to pause one and read its card), and Space, a fleet of small ships whose crew flies from one to the next. Both also come in 3D. Projects get their own colour, and the page can show them together, side by side (each in its own theme) or one at a time.

## Install

Needs Node.js 20 or newer. No `npm install`.

### As a Claude Code plugin (easiest)

Works the same in the Claude Code desktop app and the CLI, on Windows, macOS and Linux.

1. Add the marketplace once. In the CLI, inside Claude Code: `/plugin marketplace add Crecket/tinyfolk`. The desktop app has no button for this, so run it once in any terminal: `claude plugin marketplace add Crecket/tinyfolk`.
2. Install the plugin. In the desktop app: the **+** next to the message box > Add plugins > Tinyfolk. In the CLI: `/plugin install tinyfolk@tinyfolk`.

That is all. The next session starts the server in the background and shows the page link, http://localhost:4747. When a session starts and the server is not running, the plugin starts it again; after a plugin update it replaces the old server with the new one. A server that is already running is reused, so sessions on Windows and in WSL can share one page. Your theme and project settings are kept in Claude Code's plugin data folder, so updates keep them. The plugin also adds the naming skill, `tinyfolk:mates-naming`, and the two skills for making your own theme.

Plugins from this marketplace do not update by themselves: turn on auto-update for it under `/plugin` > Marketplaces, or run `claude plugin update tinyfolk@tinyfolk`.

Every hook runs `node` directly, with no shell, so Node.js 20 or newer must be on your PATH. Without it, Claude Code shows a hook error and nothing else breaks.

### In WSL

Claude Code does not load plugins in WSL sessions, also not when the desktop app opens a WSL folder. Use the setup below there: it adds the same hooks to your WSL Claude settings.

### From a copy of the repo

```bash
node setup.js
```

It asks up to three things, and Enter accepts each default:

1. Add the hooks to `~/.claude/settings.json`, so every Claude Code session shows up. Your other settings and hooks are kept, and the original file is backed up once as `settings.json.mates-backup`.
2. Pick a theme, when there is more than one.
3. Link the naming skill into your Claude skills.

`node setup.js --yes` accepts every default. `node setup.js --uninstall` removes the hooks. Use the plugin or these hooks, not both: with both, every event arrives twice. Setup skips the hooks when it finds the plugin installed.

Then start the server yourself:

```bash
npm start
```

Open http://localhost:4747. Set `MATES_PORT` to use another port (the plugin hooks read it too). If the server is already running, `npm start` says so and exits.

When you work on Tinyfolk itself, use `npm run dev` instead: the server restarts by itself when its code changes. Themes, `meta.json`, the page and the art never need a restart.

Either way, each event is posted to the server with a 1 second timeout and the hook always exits cleanly, so Claude is never slowed or blocked when the server is off.

## Browser extension

Shows the mates on the websites you pick, for Chrome and Firefox. Nothing shows on a site until you turn it on there: open the toolbar popup and flip the switch next to the site name, or press Alt+Shift+M on the page (change the key at `chrome://extensions/shortcuts`). The popup also lists who is working right now, and sets the theme and size. **Behaviour** there lets them jump around the page, walk along the bottom of the window, or show as a plain list; **Where** keeps them on the left, on the right, over the full width, or the list in a corner. Choose **Only when needed** to have them come in and wave only when they need you. Everything hides itself when the server is off or no agents are running.

- **Chrome:** open `chrome://extensions`, turn on Developer mode, choose "Load unpacked" and pick the `extension` folder in this project (from Windows on WSL: `\\wsl.localhost\Ubuntu\home\<you>\...\tinyfolk\extension`; setup prints the exact path). After changing the code, press the reload icon on the extension.
- **Firefox:** open `about:debugging#/runtime/this-firefox`, choose "Load Temporary Add-on" and pick `extension/manifest.json`. Firefox removes temporary add-ons when it restarts.

Chrome will warn that the extension can "read and change all your data on all websites". It needs that to draw on the sites you turn on; it never reads the pages.

## How it fits together

Three layers, each one plain data you can edit while the server runs (changes apply live):

1. **Hook events** come from Claude Code.
2. **`meta.json`** turns each event into neutral worker metadata: what the worker is doing and on what. It knows nothing about looks.
3. **A theme** (`themes/*.json`) decides how that metadata looks: names, classes, emoji, verbs, stations and colours.

### Worker metadata

Every worker the server sends looks like this:

```json
{
  "id": "a1b2c3", "parent": "session-id", "role": "sub", "type": "Explore",
  "name": "Wren", "project": "my-app", "state": "working",
  "activity": "editing", "tool": "Edit",
  "target": { "file": "server.js", "ext": "js", "dir": "src", "kind": "code" },
  "detail": null
}
```

- `role`: `main` for a session's own agent, `sub` for a subagent. `type` is the subagent type (`Explore`, `Plan`, …).
- `state`: `working`, `sleepy` (waiting for your next prompt), `alert` (waiting for a permission answer) or `done`.
- `activity`: one word from the list in `meta.json` (`reading`, `searching`, `editing`, `running`, `testing`, `git`, `web`, `delegating`, …).
- `target`: the file being worked on, when there is one. `kind` comes from `meta.json` (`code`, `test`, `docs`, `config`, `style`, …).
- `detail`: a short hint when there is no file: a command's first words (`npm test`), a web host, a search pattern or a subagent's name.

Only names leave the hook data this way: file names, the first words of a command, a host name. File contents and full commands are never sent to the page. Notes, below, is the one exception for prompts and replies, and it is off until you turn it on.

### meta.json

Rules are tried top to bottom and the first match wins:

- `tools`: tool name to activity (`"Edit": "editing"`).
- `toolPatterns`: regexes on the tool name, for tools not listed (MCP tools).
- `commands`: regexes on a Bash command, which override `running` (`npm test` becomes `testing`, `git commit` becomes `git`).
- `kinds`: regexes on a file's path within the project, giving its kind.

To add an activity, add it to the `activities` list, point a tool or command rule at it, and give it a look in your theme. Anything a theme doesn't define falls back to its `default` entry.

### Themes

A theme file in `themes/` sets, all optional:

- `names`: the name list for workers without a `[Name]` tag.
- `classes`: title and icon per role, keyed `main`, then by subagent type, then `default` (Fantasy: knight, ranger, wizard, squire).
- `states`: emoji for `sleepy`, `alert` and `done`. A working worker shows its class icon.
- `layout` and `stations`: a grid of places, each with a label, emoji and `x`/`y` position. `rest` is where sleepy workers go.
- `activities`: per activity, a verb, an emoji and the station it sends the worker to. `default` covers the rest.
- `kinds`: an emoji per file kind, shown next to the file name.
- `colors`: `bg`, `card`, `station`, `text`, `muted`, `accent`.

Tinyfolk comes with two themes, Fantasy and Space.

### Your own theme

Click **Make or add a theme** under the theme list in the settings. It gives you a prompt to paste into Claude Code on your computer (in a terminal, or in the Code tab of the Claude desktop app). Claude tells you what it costs, asks what you want in it, and then makes it.

Your themes are kept in `my-themes/`, in the plugin data folder or in this folder when you run Tinyfolk from it. Each theme is one folder with its `theme.json` and its own art, and updates never touch it. For a backup, copy the folder. That same dialog shows where it is; set `MATES_THEMES` to keep it elsewhere.

Claude tells you what it will cost before it starts; the numbers are in [the theme guide](.claude/skills/new-theme/SKILL.md#what-it-costs-tell-the-user-first).

To use someone else's theme, put its folder in there. By hand, `node scripts/new-theme.js <id> "<Name>"` starts a theme, and with `--extends fantasy` one that only changes a few things.

The page has two views: **Scene** puts workers at their stations, **List** shows them as a tree under their main agent.

## Settings

Settings live in `mates.settings.json` in this folder, or in the plugin data folder when the plugin started the server (not committed; set `MATES_SETTINGS` to keep it elsewhere). The page changes it for you, and you can edit it by hand while the server runs. A broken file is ignored and the last good settings stay.

```json
{
  "theme": "fantasy",
  "layout": "together",
  "haiku": { "on": false, "dailyLimit": 2 },
  "projects": { "/home/me/Projects/gta7": { "name": "gta7", "color": "#d4a64a", "theme": "space", "hidden": false } }
}
```

Projects are keyed by their full folder path. Each can have its own name, colour, theme, and be hidden. An older `.theme` file is read once and moved into the settings.

## Demo

The **Demo** switch in the settings fills the page with about 20 made-up agents that work, call helpers and need you now and then. They exist only in that page: nothing is sent or saved about them, and your own agents are back as soon as you stop it. Adding `?demo` to the address starts it with the page.

## Notes and token counts

The top of the page shows how many tokens all your sessions and helpers used today, counted from the transcripts Claude Code writes. That is new input plus output; hover over it for the tokens read again from the cache. Every character has its own count under it, and a helper says what it used when it finishes. The settings (the button at the top left, or the `,` key) switch this number between tokens, dollars and off. Dollars are what the work would cost at API prices (`prices.json`), not something you are billed on a subscription.

Open the settings, click **Notes** and tick **Write notes** to let Claude Haiku write short texts on the characters:

- a session says what it is working on, refreshed at most once a minute and only when something happened;
- a helper without a `[Name]` tag gets a name that fits its task;
- a finished helper says its result before it leaves.

This runs the `claude` command you already have, with the login you already have, so it needs the Claude Code CLI installed and logged in. It counts toward your plan. A text costs around $0.0001 at API prices, the panel shows the total, and it stops for the day at the limit you set ($2 by default). Nothing is asked while no page is open. To make these texts, prompts, replies and helper reports are sent to Claude; the texts stay on the local page and never reach the extension.

A chat shows up when you send its first message, so new and cleared chats stay out of sight until then. A bubble gets a colour and a mark when the work is done, went wrong, was stopped or needs you. Someone who waits for you waves harder the longer it takes, and someone whose context is nearly full gets tired. Click a character to follow it: a box at the bottom left shows it up close and what it is doing. The / key shows how fast the page runs and what it draws.

The settings also switch everything that is drawn on the page: names, bubbles, signs, colours, light, weather and shadows, and how sharp and how often the 3D world is drawn. Hovering over a character always shows everything.

## Naming subagents

A subagent is named from a `[Name]` tag at the start of its Agent call's description, for example `[Pip] review auth`. Without a tag it gets a name from the theme's list, picked by its id, so it keeps the same name. To have your agents name their subagents, let `node setup.js` link the `mates-naming` skill into your Claude skills, or add this line to your CLAUDE.md or AGENTS.md:

> When spawning a subagent, start its description with a short name in brackets, e.g. `[Pip] review auth`.

## Files

- `setup.js`: the one setup script.
- `.claude/skills/`: `mates-naming` (for agents in any project), `pixel-art` and `new-theme` (for making themes).
- `AGENTS.md`: how we work on the project, for people and agents.
- `server.js`: receives hook events, keeps state, pushes it to pages over WebSocket. No dependencies.
- `hooks/`: `send.js` forwards each hook event to the server, `start.js` starts the server when a session starts, `hooks.json` lists them for the plugin. Every hook runs `node` directly, with no shell, so they work the same on Windows, macOS and Linux.
- `index.html`: the page.
- `extension/`: the Chrome/Firefox extension. `node scripts/icons.js` redraws its icons.
- `prices.json`: API prices per model, for the cost under each character.
- `meta.json`: how hook events become worker metadata.
- `themes/`: one JSON file per theme that comes with Tinyfolk. `themes.js` loads them, and people's own from `my-themes/`.
- `extension/look.js`: turns metadata and a theme into what to show; used by both the page and the extension.
- `haiku.js`, `notes.js` and `tokens.js`: the Haiku calls and their cost, the prompts, and the token counts.
- `haiku-spend.json`, `haiku-history.jsonl`, `haiku-cache.json` and `tokens.json`: what Notes cost and wrote, the texts to show again after a restart, and tokens per day. They stay local and are ignored by git.
- `events.log`: every raw event received, for checking what Claude sends, with prompts, commands and file contents replaced by their length. It stays local and is ignored by git. Delete it whenever you like.
