# tinyfolk: how we work on it

The one file with rules for this project, for people and agents. `CLAUDE.md` only loads it.

## The project

Little live characters for Claude Code agents and subagents, shown on a local web page and, through a browser extension, on the websites the user turns on.

- Claude Code hooks run `node hooks/send.js` (no shell, so the same on Windows, macOS and Linux), which posts each event to `server/server.js` on `127.0.0.1:4747`. The server keeps every worker's state and pushes it to the page and the extension over WebSocket.
- In `server/`, `haiku.js` runs the `claude -p` calls and tracks what they cost, `haiku-cache.js` keeps its texts over a restart, `notes.js` holds the prompts, and `tokens.js` counts every agent's tokens from its transcript. `context.js` works out how full an agent's context is, compared with where Claude Code compacts it. Haiku is only asked while a page is open. A test server uses Haiku only after `POST /settings {"haiku":{"on":true}}`, and those calls are real: keep them few.
- `server/meta.json` turns events into neutral worker metadata: activity, target file and kind, detail. It knows nothing about looks.
- `themes/*.json` decide how metadata looks. A theme is the characters and the world together: its own cast (bodies, outfits, hats, props, session and helper looks), its own rooms, tiles and furniture, plus names, verbs and colours. A theme's characters show only in that theme, unless another theme links them on purpose. `extension/look.js` applies a theme to a worker and is shared by `index.html` and the extension. The server serves the page's own files from `client/` and the art from `sprites/`.
- A theme's world can be 2D, 3D or both (`modes`). `client/world.js` moves the workers and draws the 2D world, names, bubbles and cards; `client/world3d.js` draws the 3D world under them, from the shapes in `models/*.json` (`client/shapes3d.js` builds them, `client/materials3d.js` holds the surfaces, `client/pieces3d.js` picks the detail of each piece by its size on the screen, `client/face3d.js` makes the faces). `client/auto-quality.js` is the Automatic quality. `client/sky.js` decides the time of day and the weather for both, `client/effects.js` what the work sets off in the rooms, and `client/life.js` how people greet, feel and get tired, and `client/pets.js` where the pets go. `client/labels.js` places signs, names, bubbles and arrows so they never overlap. `client/page.css` styles everything around the world, from the theme's `colors` and `ui`; the accent colour as a filled shape is only for what asks for a click. `client/demo.js` fills the page with made-up workers. The extension is always 2D.
- `extension/` is loaded by browsers straight from this folder. `scripts/setup.js` installs the hooks into `~/.claude/settings.json`.
- `hooks/plugin.js` is the plugin's part inside Claude Code: it runs without Node.js, starts the server through `hooks/start.js` and sends the events. People without the plugin get `hooks/send.js` from `scripts/setup.js`. Raise the version in `package.json` and `.claude-plugin/plugin.json` together when users should get an update. `node scripts/test-install.js` checks a first start.
- `site/` is the website: a landing page and `/demo`, the real page with `site/server.js` in place of the server. `node scripts/build-site.js` builds it into `dist/`. A new request from the page to the server needs an answer there too.
- `data/` holds everything a copy of the repo saves and is never committed. `server/folders.js` knows the folders and moves files from before it existed.
- No dependencies: Node 20 or newer, no `npm install`. The one library is a copy of Three.js in `client/vendor/three/`, loaded only when a page shows 3D. Keep it that way unless the owner agrees to a package.
- Open work is tracked as GitHub issues on Crecket/tinyfolk.
- Issues labelled `on hold` wait until the owner picks them up.

## Everything visual belongs to the theme

This is the point of the project: other people must be able to make their own theme by writing data, without touching the code. It holds for every change to rooms, characters, furniture, light, weather, effects and sound.

- **The theme decides.** What it is, how it looks, how often it happens, how long it lasts and how random it is are fields in the theme (or in the sprite and model files it uses). The code only holds the general mechanism and the defaults.
- **2D and 3D.** A feature works in both modes before it is done. The timing and rules are shared code; each mode only draws them its own way. If something cannot exist in one mode, say so in the theme guide.
- **Leaving it out is fine.** A theme without the field still works and shows nothing odd.
- **No names in code.** No theme, room, furniture, prop or weather name is checked for in code. If you need one, it is a missing theme field.
- **Every action shows.** In our own themes each activity has an effect of its own, so people can see what someone is doing. `scripts/check-theme.js` lists the ones without.
- **It has a switch.** Every visual effect can be turned off in the settings sidebar. A general effect is one line in `client/show.js` plus a `MatesShow.on('<key>')` where it is drawn; what a theme adds shows up there by the theme's own names.
- **People's own themes keep working.** They live in `data/my-themes/`, or in the plugin's data folder, and `server/themes.js` loads them. Never rename or remove a theme field, a part, a tile, a furniture piece or a model without a fallback for the old name. When that is impossible, raise `FORMAT` in `themes.js`, and say in the theme guide and in `scripts/check-theme.js` what to change.
- **The cost estimate stays right.** `.claude/skills/new-theme/SKILL.md` tells users what a theme costs in tokens. When a change makes our themes more complicated (more art or models per theme, more detail, a new field a good theme needs, another mode), update that table in the same commit. Use measured numbers where there are any: what the agent that made the theme used, as Tinyfolk shows it. Add the new measurement to the list there, and say what is still an estimate.
- **Documented when it lands.** The field goes into `.claude/skills/new-theme/SKILL.md` (3D: `3d.md` next to it) in the same commit, with an example. If it is something a person making a theme would want to choose, add it to the questions in that guide with the level of detail it belongs to (Base, Lively or Rich; Base stays small), and take it off the list of what a theme cannot do yet. Try it in a second theme, or in a test theme, to show it is not tied to Fantasy.

## Commands

- `node scripts/setup.js` installs the hooks and picks a theme; `--yes` accepts the defaults, `--uninstall` removes the hooks, `--print-hooks` prints a settings block for testing one session.
- `npm start` runs the server, and `npm run dev` runs it and restarts it when its code changes. The owner runs it; see "Working with the owner".
- Test against a throwaway server on a spare port, started and stopped in one command: `MATES_TEST=1 MATES_PORT=4799 node server/server.js & PID=$!`, send events with `echo '<json>' | MATES_PORT=4799 node hooks/send.js` or `node scripts/demo.js`, read `/state`, then `kill $PID`. `MATES_TEST=1` skips the scan of real sessions and keeps theme switches in memory, so the owner's sessions and saved theme stay out of it. Parallel agents each use their own port. A test server without `MATES_TEST` must set `MATES_SETTINGS` to a scratch path, so it never writes the owner's `data/mates.settings.json`.
- A real run without touching any settings: `node scripts/setup.js --print-hooks > <scratch>/hooks.json`, then `MATES_PORT=4799 claude -p --settings <scratch>/hooks.json --model haiku "<prompt>"`.
- `node scripts/check-theme.js [id]` checks theme files and `node sprites/check.js` the art: missing files, activities without a room, spots nobody can reach. Run both after changing a theme.
- `node scripts/try-theme.js <id> [--mode 3d]` plays a theme with made-up workers and takes pictures of the world, every action with its effect, how turns end, arrivals, hand-overs and weather. Use it, and extend it when it lacks something, instead of writing a new test script. `scripts/headless.js` is the browser behind it, for other pictures of the page. Emoji show as boxes there.
- The / key on the page (or `?debug` in the address) shows frames a second, how long the processor and the graphics card work per frame, and how much is drawn. `client/debug.js` makes it; add a number there instead of logging it.
- `node scripts/measure-3d.js <id> [--quality all] [--time] [--pictures folder]` counts the triangles and draw calls of a 3D frame and what they are for. `--card` uses the real graphics card: only when the owner says so.
- `data/events.log` holds every raw event the server received, shortened, when the server runs with `MATES_LOG=1` (capped at 2 MB). Read it to see what Claude Code really sends before relying on a field.

## Rules for code

- Readable code: clear names, small functions, comments only for a why the code cannot show.
- Behaviour comes from data. A new tool, command or file type is a rule in `meta.json`; a new look is a theme. No theme names or theme-specific cases in code, and every lookup falls back to a default, so a theme can leave anything out.
- The server never crashes on bad input: a broken theme, a broken `meta.json`, a missing folder or an odd event is logged and the last good state stays.
- Never slow down or block Claude: the hook has a short timeout and always exits 0.
- Only names and paths leave the server: file names, folder paths, the first words of a command, a host name. Never file contents, full commands or prompts. One exception, off by default: with Notes on, prompts, replies and helper reports go to Claude Haiku through the user's own `claude` login to make short texts. Those texts and the token counts show only on the local page; `forExtension` in `server.js` keeps them from the extension. The server binds to 127.0.0.1 and refuses requests from other websites.
- Claude Code's own files (`~/.claude/sessions`, transcripts, subagent `meta.json`) are undocumented: use them as a first guess, keep a fallback, and say so in a comment.
- Visuals stay very basic until the feature behind them works. Three themes, Fantasy, Space and Islands, until those are right.
- Take ideas from other projects and pictures, never their art, names or code.

## Writing

This goes for the README, comments, issues, commits, briefs, reports and chat.

- Plain and direct, no filler, no hype. Short sentences and words people use every day.
- No emoji in text. Emoji only appear as data in theme files and in the interface those produce.
- Each paragraph is one line in the file: no hard wrapping.
- Name things by what they do for the user. Say what was verified and what was not.
- Paths shown to the owner as places to open are Windows paths (`\\wsl.localhost\Ubuntu\home\<user>\Projects\tinyfolk\...`); inside commands they follow the shell.

## Working with the owner

- When the owner is brainstorming or answering a design question, discuss; build only on a clear go-ahead ("build it", "start", "add X").
- Leave no process running: no servers or watchers in the background. Tests start and stop their server in one command. Never stop a process you did not start; check its parent and start time first.
- Everything for the project stays in this folder. Scratch files go in the session's scratchpad. Never copy project files elsewhere.
- Ask only for decisions that are the owner's to make; pick sensible defaults for the rest and say which.

## Git and issues

- One-line commit messages that say what changed: no body, no attribution.
- Commit and push to `origin master` after each finished change. Never force-push.
- When a change finishes an issue, end the commit title with `(closes #N)`, or close the issue with `gh issue close N -c "<one line>"`.
- New work the owner agrees to becomes an issue: a plain title, a short description, and a "Done when" line for anything bigger than a small fix.

## Subagents

A subagent gets a brief and hands back a short report, so the session that started it does not have to read its work.

- **The brief** names the issue, the files to touch and what done looks like, and points to this file instead of repeating it. Add only what the issue and this file do not say.
- **While working** the subagent stays in its scope, follows these rules, commits each finished item, and does not push, edit `AGENTS.md`, `CLAUDE.md` or `README.md`, or change other issues. A denied command is reported, not worked around.
- **When done** it posts one comment on its issue of at most 15 lines: what the user gets, what changed in the code, how it was tested and the results, pictures where it matters, what was not verified, and anything in these rules that was wrong or in the way.
- **It hands back at most 3 lines:** the commits, passed or failed, and anything that needs the owner.
