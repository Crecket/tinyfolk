# How Tinyfolk works

For Claude and other AI tools, and for anyone who wants to know how it works inside. The rules for code, themes, testing and writing are in [CONTRIBUTING.md](CONTRIBUTING.md): follow those too. `CLAUDE.md` loads both files. The README is for users and stays short; details go here.

## From an event to a character

1. **Hook events** come from Claude Code.
2. **`server/meta.json`** turns each event into neutral metadata: what the worker is doing and on what.
3. **A theme** decides how that looks.

The last two are plain data, and changes to them apply live while the server runs.

Every worker the server sends has at least these fields:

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
- `state`: `working`, `sleepy` (waits for the next prompt), `alert` (waits for an answer) or `done`.
- `activity`: one word from the list in `meta.json`. `target`: the file being worked on, if any, with its `kind` from `meta.json`.
- `detail`: a short hint when there is no file: a command's first words, a web host, a search pattern or a subagent's name.
- A session shows up at its first prompt, so new and cleared chats stay out of sight.
- A subagent is named from a `[Name]` tag at the start of its Agent call's description (the `mates-naming` skill teaches that). Without one it gets a name from the theme's list, picked by its id.

In `server/meta.json` rules are tried top to bottom and the first match wins: `tools` (tool name to activity), `toolPatterns` (regexes for tools not listed, such as MCP tools), `commands` (regexes on a Bash command, which override `running`) and `kinds` (regexes on a file's path within the project). A new activity goes in the `activities` list, needs a rule that points at it, and a look in each of our themes.

## The parts

- Claude Code hooks run `node hooks/send.js` (no shell, so the same on Windows, macOS and Linux), which posts each event to `server/server.js` on `127.0.0.1:4747`. The server keeps every worker's state and pushes it to the page and the extension over WebSocket.
- In `server/`, `haiku.js` runs the `claude -p` calls and tracks what they cost, `haiku-cache.js` keeps its texts over a restart, `notes.js` holds the prompts, and `tokens.js` counts every agent's tokens from its transcript. `context.js` works out how full an agent's context is, compared with where Claude Code compacts it. Haiku is only asked while a page is open. A test server uses Haiku only after `POST /settings {"haiku":{"on":true}}`, and those calls are real: keep them few.
- `themes/*.json` decide how metadata looks. A theme is the characters and the world together: its own cast (bodies, outfits, hats, props, session and helper looks), its own rooms, tiles and furniture, plus names, verbs and colours. A theme's characters show only in that theme, unless another theme links them on purpose. `extension/look.js` applies a theme to a worker and is shared by `index.html` and the extension. The server serves the page's own files from `client/` and the art from `sprites/`.
- A theme's world can be 2D, 3D or both (`modes`). `client/world.js` moves the workers and draws the 2D world, names, bubbles and cards; `client/world3d.js` draws the 3D world under them, from the shapes in `models/*.json` (`client/shapes3d.js` builds them, `client/materials3d.js` holds the surfaces, `client/pieces3d.js` picks the detail of each piece by its size on the screen, `client/face3d.js` makes the faces). `client/auto-quality.js` is the Automatic quality. `client/sky.js` decides the time of day and the weather for both, `client/effects.js` what the work sets off in the rooms, and `client/life.js` how people greet, feel and get tired, and `client/pets.js` where the pets go. `client/labels.js` places signs, names, bubbles and arrows so they never overlap. `client/page.css` styles everything around the world, from the theme's `colors` and `ui`; the accent colour as a filled shape is only for what asks for a click. `client/demo.js` fills the page with made-up workers. The extension is always 2D.
- `extension/` is loaded by browsers straight from this folder. `scripts/setup.js` installs the hooks into `~/.claude/settings.json`.
- `hooks/plugin.js` is the plugin's part inside Claude Code: it runs without Node.js, starts the server through `hooks/start.js` and sends the events. People without the plugin get `hooks/send.js` from `scripts/setup.js`. `node scripts/test-install.js` checks a first start.
- `site/` is the website: a landing page and `/demo`, the real page with `site/server.js` in place of the server. `node scripts/build-site.js` builds it into `dist/`. A new request from the page to the server needs an answer there too.
- `data/` holds everything a copy of the repo saves and is never committed. `server/folders.js` knows the folders and moves files from before it existed.

## Settings and saved files

The plugin saves in its own data folder, a copy of the repo in `data/`. `mates.settings.json` there holds the theme, the layout, the projects by full folder path (name, colour, theme, hidden) and Notes (`haiku`: `on`, `dailyLimit` in dollars). The page writes it, it can be edited by hand while the server runs, and a broken file is ignored. Next to it are `my-themes/`, the token counts, and what Notes wrote and cost.

- `MATES_PORT`: another port than 4747, also for the hooks and the plugin.
- `MATES_DATA`, `MATES_SETTINGS`, `MATES_THEMES`: another data folder, settings file or folder for people's own themes.
- `MATES_TEST=1`: a throwaway server that leaves real sessions and settings alone. `MATES_LOG=1`: writes `events.log`.

`scripts/setup.js` changes `~/.claude/settings.json`: it only adds its hooks, and keeps the original once as `settings.json.mates-backup`.

## Working with the owner

- When the owner is brainstorming or answering a design question, discuss; build only on a clear go-ahead ("build it", "start", "add X").
- Leave no process running: no servers or watchers in the background. Tests start and stop their server in one command. Never stop a process you did not start; check its parent and start time first.
- Everything for the project stays in this folder. Scratch files go in the session's scratchpad. Never copy project files elsewhere.
- Ask only for decisions that are the owner's to make; pick sensible defaults for the rest and say which.
- Paths shown to the owner as places to open are Windows paths (`\\wsl.localhost\Ubuntu\home\<user>\Projects\tinyfolk\...`); inside commands they follow the shell.

## Git and issues

- Commits have no attribution lines for AI tools.
- Commit and push to `origin master` after each finished change. Never force-push.
- A finished issue that no commit closes is closed with `gh issue close N -c "<one line>"`.
- New work the owner agrees to becomes an issue: a plain title, a short description, and a "Done when" line for anything bigger than a small fix.
- Issues labelled `on hold` wait until the owner picks them up.

## Subagents

A subagent gets a brief and hands back a short report, so the session that started it does not have to read its work.

- **The brief** names the issue, the files to touch and what done looks like, and points to this file and `CONTRIBUTING.md` instead of repeating them. Add only what they and the issue do not say.
- **While working** the subagent stays in its scope, follows these rules, commits each finished item, and does not push, edit `AGENTS.md`, `CONTRIBUTING.md`, `CLAUDE.md` or `README.md`, or change other issues. A denied command is reported, not worked around.
- **When done** it posts one comment on its issue of at most 15 lines: what the user gets, what changed in the code, how it was tested and the results, pictures where it matters, what was not verified, and anything in these rules that was wrong or in the way.
- **It hands back at most 3 lines:** the commits, passed or failed, and anything that needs the owner.
