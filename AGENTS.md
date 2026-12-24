# How Tinyfolk works

For Claude and other AI tools, and for anyone who wants to know how it works inside. The rules for code, themes, testing and writing are in [CONTRIBUTING.md](CONTRIBUTING.md): follow those too. `CLAUDE.md` loads both files. The README is for users and stays short; details go here.

## The big picture

1. Claude Code sends an **event** through a hook: a prompt, a tool, a helper that starts or stops.
2. The **server** turns it into neutral metadata with the rules in `server/meta.json`: who, what kind of work, on which file. It knows nothing about looks.
3. A **theme** decides how that looks, and the page or the browser extension draws it.

The rules and the themes are plain data, and changes to them apply live. In `meta.json` the first rule that matches wins.

## The parts

- `hooks/`: how events leave Claude Code, for people with the plugin and without it.
- `server/`: keeps the state of every worker and pushes it to the pages. It also counts tokens and has Haiku write the Notes.
- `client/`: the page, with the 2D and the 3D world. Movement, timing and rules are shared by both.
- `themes/`, `sprites/`, `models/`: the themes, their pixel art and their 3D shapes. How they are made is in the `new-theme` skill (`SKILL.md` for the way of working, `fields.md` for every field, `3d.md` for 3D) and the `pixel-art` skill.
- `extension/`: the browser extension, always 2D. Browsers load it straight from this folder, and the page uses its code for looks and sprites too.
- `scripts/`: setup, and the tools to make, check and test things.
- `test/`: the unit tests, run against a real server with an empty data folder.
- `site/`: the website and its demo.
- `data/`: everything a copy of the repo saves. Never committed. The plugin uses its own data folder instead.

## Good to know

- `hooks/plugin.js` runs inside Claude Code, without Node.js. The hooks for people without the plugin run `node` directly, with no shell, so they work the same on Windows, macOS and Linux.
- A worker is `working`, `sleepy` (waits for the next prompt), `alert` (waits for an answer) or `done`. A session shows up at its first prompt, so new and cleared chats stay out of sight.
- A subagent is named from a `[Name]` tag at the start of its Agent call's description; without one it gets a name from the theme's list.
- Haiku is only asked while someone can see the page: not when it is closed, in a hidden tab or minimised. A test server uses it only after `POST /settings {"haiku":{"on":true}}`, and those calls are real: keep them few.
- A new activity needs a rule that points at it and a look in each of our themes.
- A theme's characters show only in that theme, unless another theme links them on purpose.
- The accent colour as a filled shape is only for what asks for a click.
- The demo on the website is the real page with a stand-in for the server, so a new request from the page to the server needs an answer in `site/server.js` too.
- `TINYFOLK_PORT` sets another port than 4747. `TINYFOLK_DATA`, `TINYFOLK_SETTINGS` and `TINYFOLK_THEMES` set other places to save. `TINYFOLK_TEST=1` leaves real sessions and settings alone, and `TINYFOLK_LOG=1` keeps the raw events.
- `Dockerfile` and `compose.yaml` run only the server, next to a Claude Code outside the container. `server/from-host.js` turns the paths in its events into ones that work inside. A new folder the server needs has to be copied in the `Dockerfile`.
- In WSL the hooks look for a server in WSL first and then for one on Windows, which they reach through Windows' own `curl.exe` (`hooks/windows.js`). So the plugin on Windows and the hooks in WSL together show everyone on one page. When neither runs, a session that starts in WSL starts one there. A server started by hand takes over from one that a session started from the same folder.
- `scripts/setup.js` only adds its hooks to `~/.claude/settings.json`, and keeps the original once as `settings.json.tinyfolk-backup`.

## Helping someone install it

The ways are in the README under "Getting started". Pick one:

- **The plugin with Node.js** is the normal way, on Windows, Mac and Linux.
- **The plugin with Docker** is for someone who has Docker and does not want Node.js.
- **Without the plugin** (`node scripts/setup.js`, once; the next session starts the server) is for Claude Code inside WSL, which does not load plugins, and for working on Tinyfolk itself. Node.js and the project then have to be inside WSL too.

Never set up both the plugin and the hooks of `scripts/setup.js` for the same Claude Code: every event would arrive twice. The plugin on Windows and the hooks inside WSL are fine together. Claude Code on the web cannot use Tinyfolk, because it runs on another computer.

### Automatic updates

Claude Code leaves auto-update off for marketplaces that are not its own, and a plugin cannot turn it on itself. So offer it as the last step of every install with the plugin:

- **In a terminal:** `/plugin` > **Marketplaces** > `tinyfolk`, and turn on auto-update.
- **In the desktop app**, whose docs name no button for it: with the user's OK, set `"autoUpdate": true` next to `source` on `extraKnownMarketplaces.tinyfolk` in the user's `settings.json` (`~/.claude/`, on Windows `%USERPROFILE%\.claude\`). Leave the rest of the file as it is. When the entry is missing, add it with `"source": { "source": "github", "repo": "Crecket/tinyfolk" }`.
- **By hand:** `claude plugin update tinyfolk@tinyfolk`. A new version loads in the next session.
- **Without the plugin or with Docker** nothing updates by itself: `git pull` in the folder, and for Docker `docker compose up -d --build` after that.

### Warning: Windows and WSL

Check this first when someone on Windows says that the plugin does nothing. Reinstalling or updating it does not help.

- **The plugin only starts the server from a session in a Windows folder**, such as `D:\projects\shop`. The Claude app does not load plugins for sessions in WSL (`/home/...`, `\\wsl.localhost\...`), so the plugin starts nothing there and gives no message.
- **With only the plugin**, someone has to start a session in a Windows folder and send a message first. The server then keeps running after that session closes, until the computer restarts or something stops it.
- **WSL sessions need the hooks too:** `node scripts/setup.js`, once, inside WSL. They then show up in the server on Windows when it runs. When it does not, the next session that starts in WSL starts a server there.
- **Where to look:** the folder of the session, then `/version` on port 4747 (`root` says which copy runs), then the log. The plugin's is `%USERPROFILE%\.claude\plugins\data\tinyfolk-tinyfolk\tmp\logs\server.log`; when it does not exist, this version of the plugin has never started a server. From WSL, ask Windows with `curl.exe`, because `127.0.0.1` in WSL is usually not that of Windows.

## Helping someone load the extension

The steps are in the README under "Browser extension". Someone has to click them: you cannot load an extension from a command, and browser tools cannot open `chrome://` or `about:` pages.

1. **Ask which browser**, and check that Tinyfolk runs: `http://localhost:4747/version` answers with its name.
2. **Find or get the files.** Use the copy of the project they already have, or download it to a folder that stays. Not the plugin's own folder under `~/.claude/plugins`: that one can change with an update, and the browser keeps loading from the place they picked.
3. **Give the full path** of the `extension` folder (Chrome, Edge) or of `extension/manifest.json` (Firefox), written for the system the browser runs on, so they can paste it into the file window. Files inside WSL are at `\\wsl.localhost\<distro>\home\...` for a browser on Windows. You can also open the folder for them: `explorer.exe`, `open` or `xdg-open`.
4. **Give the address to type** (`chrome://extensions`, `edge://extensions` or `about:debugging#/runtime/this-firefox`) and the buttons to click, one step at a time.
5. **Turn it on:** reload a normal website, click the Tinyfolk icon and turn on the switch next to the website's name.

When nobody shows up: an agent has to be active, with **Only when needed** one has to be waiting, and a page that was already open needs a reload. After a change to the files, the extension needs a reload in the browser, and then the website too.

## Working with the owner

- When the owner is brainstorming or answering a design question, discuss; build only on a clear go-ahead ("build it", "start", "add X").
- Leave no process running: no servers or watchers in the background. Tests start and stop their server in one command. Never stop a process you did not start; check its parent and start time first.
- Everything for the project stays in this folder. Scratch files go in the session's scratchpad. Never copy project files elsewhere.
- Ask only for decisions that are the owner's to make; pick sensible defaults for the rest and say which.
- Paths shown to the owner as places to open are Windows paths (`\\wsl.localhost\Ubuntu\home\<user>\Projects\tinyfolk\...`); inside commands they follow the shell.

## Git and issues

- Commits have no attribution lines for AI tools.
- Commit and push to `origin master` after each finished change. Never force-push. Raise the version as CONTRIBUTING.md says; subagents and branches leave it alone. When GitHub raised it first, `git pull --rebase` before you go on.
- A finished issue that no commit closes is closed with `gh issue close N -c "<one line>"`.
- New work the owner agrees to becomes an issue: a plain title, a short description, and a "Done when" line for anything bigger than a small fix.
- Issues labelled `on hold` wait until the owner picks them up.

## Subagents

A subagent gets a brief and hands back a short report, so the session that started it does not have to read its work.

- **The brief** names the issue, the files to touch and what done looks like, and points to this file and `CONTRIBUTING.md` instead of repeating them. Add only what they and the issue do not say.
- **While working** the subagent stays in its scope, follows these rules, commits each finished item, and does not push, edit `AGENTS.md`, `CONTRIBUTING.md`, `CLAUDE.md` or `README.md`, or change other issues. A denied command is reported, not worked around.
- **When done** it posts one comment on its issue of at most 15 lines: what the user gets, what changed in the code, how it was tested and the results, pictures where it matters, what was not verified, and anything in these rules that was wrong or in the way.
- **It hands back at most 3 lines:** the commits, passed or failed, and anything that needs the owner.
