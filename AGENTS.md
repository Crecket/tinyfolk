# How Tinyfolk works

For Claude and other AI tools, and for anyone who wants to know how it works inside. The rules for code, themes, testing and writing are in [CONTRIBUTING.md](CONTRIBUTING.md): follow those too. `CLAUDE.md` loads both files. The README is for users and stays short; details go here.

## The big picture

1. Claude Code sends an **event** through a hook: a prompt, a tool, a helper that starts or stops.
2. The **server** turns it into neutral metadata with the rules in `server/meta.json`: who, what kind of work, on which file. It knows nothing about looks.
3. A **theme** decides how that looks, and the page or the browser extension draws it.

The rules and the themes are plain data, and changes to them apply live. In `meta.json` the first rule that matches wins.

## The parts

- `hooks/`: how events leave Claude Code.
- `server/`: keeps the state of every worker and pushes it to the pages. It also counts tokens and has Haiku write the Notes. `server.js` starts it; an event goes from `web.js` through `events.js` to `folk.js`, and `pages.js` sends the change to the pages.
- `client/`: the page, with the 2D and the 3D world. Movement, timing and rules are shared by both. `page/` is the page around it: the views, projects, side by side panels and the connection. `world.js` is the world, with its parts in `world/`, and `world3d.js` draws it in 3D, with its parts in `world3d/`. The first lines of each say which file does what.
- `themes/`, `sprites/`, `models/`: the themes, their pixel art and their 3D shapes. How they are made is in the `new-theme` skill (`SKILL.md` for the way of working, `fields.md` for every field, `3d.md` for 3D) and the `pixel-art` skill. The `review-theme` skill checks one from someone else before it is used.
- `extension/`: the browser extension, always 2D. Browsers load it straight from this folder, and the page uses its code for looks and sprites too.
- `statusline/`: the status line for Claude Code in a terminal, with everyone in their room. `places.js` decides who gets a room and has all the times, `art.js` draws with the looks of `extension/` and the rooms of `client/world/layout.js`.
- `scripts/`: setup, and the tools to make, check and test things.
- `test/`: the unit tests, run against a real server with an empty data folder.
- `site/`: the website and its demo.
- `data/`: everything a copy of the repo saves. Never committed.

## Good to know

- The hooks run `node` directly, with no shell, so they work the same on Windows, macOS and Linux. With Docker there may be no Node.js, so Claude Code posts the events itself (`node scripts/setup.js --docker`): all but `SessionStart`, which it cannot post.
- A worker is `working`, `sleepy` (waits for the next prompt), `alert` (waits for an answer) or `done`. A session shows up at its first prompt, so new and cleared chats stay out of sight.
- A subagent is named from a `[Name]` tag at the start of its Agent call's description; without one it gets a name from the theme's list.
- Haiku is only asked while someone can see the page: not when it is closed, in a hidden tab or minimised. A test server uses it only after `POST /settings {"haiku":{"on":true}}`, and those calls are real: keep them few.
- A theme can come from a stranger. `server/safe.js` reads its files: no links out of its folder, no endless files, and lists, texts and nesting cut at a limit. What the page draws has limits of its own where one number can cost a lot of time.
- Only our page and programs on this computer can read `/state`, `/haiku` and `/settings`. Browser extensions get less over the live connection: no titles, no search patterns, no texts, no tokens.
- A new activity needs a rule that points at it and a look in each of our themes.
- A theme's characters show only in that theme, unless another theme links them on purpose.
- The accent colour as a filled shape is only for what asks for a click.
- There is one theme for everything: the server keeps it, and the page and the extension follow. `extension/site.js` runs only on tinyfolk.dev and passes the id of the theme between the server and the website (`site/sync.js`), in both directions. The website gets nothing else, and never the id of someone's own theme.
- The demo on the website is the real page with a stand-in for the server, so a new request from the page to the server needs an answer in `site/server.js` too.
- `TINYFOLK_PORT` sets another port than 4747. `TINYFOLK_DATA`, `TINYFOLK_SETTINGS` and `TINYFOLK_THEMES` set other places to save. `TINYFOLK_TEST=1` leaves real sessions and settings alone, and `TINYFOLK_LOG=1` keeps the raw events.
- `Dockerfile` and `compose.yaml` run only the server, next to a Claude Code outside the container. `server/from-host.js` turns the paths in its events into ones that work inside. A new folder the server needs has to be copied in the `Dockerfile`. Claude itself is only in the image when `TINYFOLK_CLAUDE_TOKEN` is set.
- In WSL the hooks look for a server in WSL first and then for one on Windows, which they reach through Windows' own `curl.exe` (`hooks/windows.js`). So an install on Windows and one in WSL together show everyone on one page. When neither runs, a session that starts in WSL starts one there. A server started by hand takes over from one that a session started from the same folder.
- Claude Code starts `statusline/line.js` anew every 3 seconds, so who has which place is kept in `data/tmp/statusline/`. The status line someone had before is in `data/statusline.json`: ours runs it and shows it on top, and `--no-statusline` or the uninstall puts it back. Without a server it shows only the session itself. It only shows in a terminal and in folders that someone trusts in Claude Code.
- `scripts/setup.js` only adds its hooks to `~/.claude/settings.json`, and keeps the original once as `settings.json.tinyfolk-backup`.

## Helping someone install it

The steps are in the README under "Getting started". Take the person through them one at a time, in plain words, and ask before you install or change anything.

1. **Find out what they have:** the system, how they use Claude Code (desktop app, terminal or editor), whether their projects are in Windows folders, in WSL or both, and whether they have Git, Node.js 24 or newer, or Docker. Check it yourself where you can.
2. **Recommend one way.** Node.js is the normal one: Tinyfolk then starts by itself with a session. Docker is for someone who has it and does not want Node.js.
3. **Clone it to a folder that stays**, such as `tinyfolk` in their home folder. The hooks point at that folder, so after moving it the setup has to run again.
4. **Run the setup.** `node scripts/setup.js` asks nothing, so you can run it yourself; when something is in the way it says what and changes nothing. The theme is picked on the page. With Docker it is `docker compose run --rm setup`, after `docker compose up -d`.
5. **Check it:** a new session, a message, and http://localhost:4747 shows a character. A session that was already open does not have the hooks yet.
6. **Offer the extras**, once a character shows up: the browser extension (see "Helping someone load the extension") and, when they use Claude Code in a terminal and have Node.js, the status line with `node scripts/setup.js --statusline`. Say in one sentence what each does, and add only what they choose. With Docker, offer **Notes** too: the steps are in the README under "With Docker". The person makes the token and puts it in `.env`, never in the chat. Without a `claude` command, `docker run --rm -it node:24-alpine npx -y @anthropic-ai/claude-code setup-token` makes one.
7. **Tell them how to update and remove it:** the table in the README.

- **On Windows, the place matters.** Claude Code in Windows folders and in WSL each have their own settings (`%USERPROFILE%\.claude` and `~/.claude` in WSL), so each one someone uses needs its own clone and setup, with Node.js on that side. Sessions in WSL show up in a Tinyfolk on Windows when it runs, and otherwise start one in WSL.
- **When nothing shows up:** look at `/version` on port 4747 (`root` says which copy runs) and then at `data/tmp/logs/server.log` in that folder. From WSL, ask Windows with `curl.exe`, because `127.0.0.1` in WSL is usually not that of Windows.
- **When the setup says there is an old install:** follow what it says. Both together send every event twice.
- Claude Code on the web cannot use Tinyfolk, because it runs on another computer.

## Helping someone load the extension

The steps are in the README under "Browser extension". Someone has to click them: you cannot load an extension from a command, and browser tools cannot open `chrome://` or `about:` pages.

1. **Ask which browser**, and check that Tinyfolk runs: `http://localhost:4747/version` answers with its name.
2. **Find or get the files.** Use the copy of the project they already have, or clone it to a folder that stays: the browser keeps loading from the place they picked.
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
