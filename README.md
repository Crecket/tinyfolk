# tinyfolk

Little live mates for your Claude Code agents and subagents, in a web page and, through a browser extension, on the websites you pick. This is an early version, with three themes: Fantasy, a small pixel world where workers walk between rooms and show what they do in speech bubbles (hover to pause one and read its card), Space, a fleet of small ships whose crew flies from one to the next, and Islands, a lagoon where villagers fish, swim and row between small islands. All three also come in 3D. Projects get their own colour, and the page can show them together, side by side (each in its own theme) or one at a time.

## Getting started

1. **Install [Node.js](https://nodejs.org)**, version 20 or newer. Skip this if you have it.
2. **Add Tinyfolk to Claude.** In the Code tab of the Claude app: **+** next to the message box > **Plugins** > **Add marketplace**, type `Crecket/tinyfolk`, and add the plugin.
3. **Start a new session.** Tinyfolk opens in your browser and your first character walks in.

That is all, on Windows, Mac and Linux. The page is at http://localhost:4747; it opens by itself only the first time. If Node.js is missing or too old, Claude tells you.

In a terminal, step 2 is `/plugin marketplace add Crecket/tinyfolk` and then `/plugin install tinyfolk@tinyfolk`, inside Claude Code.

### Good to know

- **Starting and stopping:** the first Claude Code session starts Tinyfolk in the background. If it stopped, the next session or the next thing Claude does starts it again. It never slows Claude down.
- **Updates:** turn on auto-update for this marketplace under `/plugin` > Marketplaces, or run `claude plugin update tinyfolk@tinyfolk`. Your settings and themes stay.
- **WSL:** Claude Code does not load plugins there. Use a copy of the repo, below.

### From a copy of the repo

For WSL, or to work on Tinyfolk itself:

```bash
node setup.js
```

It adds the hooks to `~/.claude/settings.json` (your other settings stay, and the original is backed up once as `settings.json.mates-backup`), lets you pick a theme and links the naming skill. `--yes` accepts every default, and `--uninstall` removes the hooks. Use the plugin or these hooks, not both, or every event arrives twice.

Then start the server yourself, and open http://localhost:4747:

```bash
npm start
```

`npm run dev` also restarts it when its code changes. Set `MATES_PORT` for another port; the hooks and the plugin read it too.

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

Tinyfolk comes with three themes: Fantasy, Space and Islands.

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

## The website

`node scripts/build-site.js` builds a landing page and a live demo into `dist/`, as plain files without a server; add `--serve` to look at it on this computer. The demo is the real page with `site/server.js` standing in for the server. `wrangler.jsonc` is for Cloudflare, which builds and publishes it on every push.
