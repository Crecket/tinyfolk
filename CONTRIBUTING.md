# Contributing

Thanks for helping. For a bug or an idea, open an [issue](https://github.com/Crecket/tinyfolk/issues). For anything bigger than a small fix, open one before you build it, so we agree on it first.

You need Node.js 24 or newer, and nothing to install: run `npm run dev` and open http://localhost:4747. The **Demo** switch in the settings gives you agents to look at. How the parts fit together is in [AGENTS.md](AGENTS.md). To make a theme you need none of this: see the README.

## Everything visual belongs to the theme

This is the point of the project: other people must be able to make their own theme by writing data, without touching the code. It holds for every change to rooms, characters, furniture, light, weather, effects and sound.

- **The theme decides.** What it is, how it looks, how often it happens, how long it lasts and how random it is are fields in the theme (or in the sprite and model files it uses). The code only holds the general mechanism and the defaults.
- **2D and 3D.** A feature works in both modes before it is done. The timing and rules are shared code; each mode only draws them its own way. If something cannot exist in one mode, say so in the theme guide.
- **Leaving it out is fine.** A theme without the field still works and shows nothing odd.
- **No names in code.** No theme, room, furniture, prop or weather name is checked for in code. If you need one, it is a missing theme field.
- **Every action shows.** In our own themes each activity has an effect of its own, so people can see what someone is doing. `scripts/check-theme.js` lists the ones without.
- **It has a switch.** Every visual effect can be turned off in the settings sidebar. A general effect is one line in `client/show.js` plus a `FolkShow.on('<key>')` where it is drawn; what a theme adds shows up there by the theme's own names.
- **People's own themes keep working.** They live in `data/my-themes/`, and `server/themes.js` loads them. Never rename or remove a theme field, a part, a tile, a furniture piece or a model without a fallback for the old name. A whole theme we stop showing moves to `themes/retired/` with `"replacedBy": "<id>"`, and its art stays: whoever picked it gets the other one, and themes that extend it keep working. When that is impossible, raise `FORMAT` in `themes.js`, and say in the theme guide and in `scripts/check-theme.js` what to change.
- **The cost estimate stays right.** `.claude/skills/new-theme/SKILL.md` tells users what a theme costs in tokens. When a change makes our themes more complicated (more art or models per theme, more detail, a new field a good theme needs, another mode), update that table in the same commit. Use measured numbers where there are any: what the agent that made the theme used, as Tinyfolk shows it. Add the new measurement to the list there, and say what is still an estimate.
- **Documented when it lands.** The field goes into `.claude/skills/new-theme/fields.md` (3D: `3d.md` next to it) in the same commit, with an example. If it is something a person making a theme would want to choose, add it to the questions in `SKILL.md` there with the level of detail it belongs to (Base, Lively or Rich; Base stays small), and take it off the list of what a theme cannot do yet. Try it in a second theme, or in a test theme, to show it is not tied to Castle.

## Code

- No dependencies: Node 24 or newer, no `npm install`. `npx` fetches the linter and the official checkers when you run them. The one library is a copy of Three.js in `client/vendor/three/`, loaded only when a page shows 3D. Keep it that way unless the maintainer agrees to a package.
- Readable code: clear names, small functions, comments only for a why the code cannot show.
- Behaviour comes from data. A new tool, command or file type is a rule in `meta.json`; a new look is a theme. No theme names or theme-specific cases in code, and every lookup falls back to a default, so a theme can leave anything out.
- The server never crashes on bad input: a broken theme, a broken `meta.json`, a missing folder or an odd event is logged and the last good state stays.
- Never slow down or block Claude: the hook has a short timeout and always exits 0.
- Only names and paths leave the server: file names, folder paths, the first words of a command, a host name. Never file contents, full commands or prompts. One exception, off by default: with Notes on, prompts, replies and helper reports go to Claude Haiku through the user's own `claude` login to make short texts. Those texts and the token counts show only on the local page; `forExtension` in `server/pages.js` keeps them from the extension. The server binds to 127.0.0.1 and refuses requests from other websites.
- Claude Code's own files (`~/.claude/sessions`, transcripts, subagent `meta.json`) are undocumented: use them as a first guess, keep a fallback, and say so in a comment.
- Take ideas from other projects and pictures, never their art, names or code.

## Use one copy, work in another

The hooks, the status line, the naming skill and the browser extension run straight from the folder where you ran the setup. If you also work in that folder, every branch you check out runs on your computer at the next prompt, also one from a stranger. So keep two clones:

- **The one you use**, such as `~/tinyfolk`: always on `master`, updated with `git pull`. Run `node scripts/setup.js` there and load the extension from there.
- **The one you work in:** test it with `npm run dev` or a test server, and never run the setup in it.

To move, clone the second one, stop the server, copy `data/` to it, run the setup there and load the extension again from its folder. The setup replaces the hooks of the old folder.

**A pull request from someone else** is read before it is run. `npm test` and `npm run dev` run its code too, so look at the changes on GitHub first and let the checks there run the tests: those cannot reach your computer. For one with a theme, the `review-theme` skill says what to look for, and `node scripts/review-theme.js --ref <commit>` checks it without a checkout.

## Running and testing

- `node scripts/setup.js` installs the hooks, one of which starts the server with a session, and links the naming skill, without questions; `--uninstall` removes the hooks and stops the server they started, `--docker` adds hooks that need no Node.js, `--statusline` and `--no-statusline` turn the status line on and off, `--print-hooks` prints a settings block for testing one session.
- `npm start` runs the server, and `npm run dev` runs it and restarts it when its code changes.
- Test against a throwaway server on a spare port, started and stopped in one command: `TINYFOLK_TEST=1 TINYFOLK_PORT=4799 node server/server.js & PID=$!`, send events with `echo '<json>' | TINYFOLK_PORT=4799 node hooks/send.js` or `node scripts/demo.js`, read `/state`, then `kill $PID`. `TINYFOLK_TEST=1` skips the scan of real sessions and keeps theme switches in memory, so your own sessions and saved theme stay out of it. Parallel agents each use their own port. A test server without `TINYFOLK_TEST` must set `TINYFOLK_SETTINGS` to a scratch path, so it never writes your own `data/settings.json`.
- A real run without touching any settings: `node scripts/setup.js --print-hooks > <scratch>/hooks.json`, then `TINYFOLK_PORT=4799 claude -p --settings <scratch>/hooks.json --model haiku "<prompt>"`.
- After changing a theme, run `node scripts/check-theme.js [id]` for its files and `node sprites/check.js` for the art, and look at it with `node scripts/try-theme.js <id> [--mode 3d]`. What they show and all their options are under "Scripts for checking and pictures" in `.claude/skills/new-theme/SKILL.md`.
- `node scripts/review-theme.js <folder>` tells whether a theme from someone else can do harm: links, hidden text, texts for AI tools, sizes that freeze the page. The limits are in `server/safe.js`, and the loader keeps to them as well. A new field that costs time for every number in it needs a limit in the code that reads it.
- For other pictures of the page there is `scripts/headless.js`, the browser behind `try-theme.js`. Extend these when they lack something, instead of writing a new test script.
- The / key on the page (or `?debug` in the address) shows frames a second, how long the processor and the graphics card work per frame, and how much is drawn. `client/debug.js` makes it; add a number there instead of logging it.
- The website shows every theme in `themes/` by itself: the window to choose one, the characters, the colours and the text come from the theme (`scripts/build-site.js`). Only the picture, `site/world-<id>.jpg`, has to be taken again when a theme looks different: `node scripts/site-picture.js <id>`, which also makes the small one for the window to choose a theme, `themes/previews/<id>.jpg`, with `--light night` or `--closer 1.1` where that suits it. Every change to how a theme looks needs new pictures, also a change to a 3D shape it uses: `npm test` fails and names the themes until they are taken. Without options the script takes one the same way as the last time (`themes/previews/made.json`). It does not notice a change to the code that draws, so take them again after one of those yourself. Look at it before you commit it. `node scripts/build-site.js --serve 5990` shows it on your own computer. The picture of the browser extension, `site/extension.jpg`, comes from `node scripts/extension-picture.js`: take it again when the extension looks different. That of the status line, `site/statusline.jpg`, comes from `node scripts/statusline-picture.js`: take it again when the status line looks different. The one that chat apps and social media show with a link, `site/share.jpg`, comes from `node scripts/share-picture.js`.
- `node scripts/measure-3d.js <id> [--quality all] [--time] [--pictures folder]` counts the triangles and draw calls of a 3D frame and what they are for. `--card` uses the real graphics card: agents only do that when the owner says so. `--change desk,neon [--mode 2d]` goes from this theme to those and says how long the page stood still on the way.
- Another theme, or 3D, is made in small steps while the world on the screen goes on: `prepare` in `client/world/ahead.js` and `client/world3d/ahead.js`. New work that every theme needs goes in there too, in steps of a few milliseconds, so a change stays smooth. A long step shows up in `--change`.
- `data/tmp/logs/server.log` holds what the server says, with the time, and every error with the place in the code where it happened. At 1 MB it starts over; the one before stays as `server.log.old`. Use `console.error` for what goes wrong: `server/log.js` does the rest.
- `data/events.log` holds every raw event the server received, shortened, when the server runs with `TINYFOLK_LOG=1` (capped at 2 MB). Read it to see what Claude Code really sends before relying on a field.

Turn on the linter once, and it checks the code before each commit:

```bash
cp .githooks/pre-commit .git/hooks/
```

It is a copy, so a branch of someone else cannot change what runs on your computer. Did you turn it on before with `core.hooksPath`? Then turn that off, because it runs whatever the branch you are on has in `.githooks/`:

```bash
git config --unset core.hooksPath
```

Before you send a change, run `npm test`: the unit tests in `test/`, both checks above, the install test (`scripts/test-install.js`) and a build of the website. `npm run test:app` opens every theme in a browser and looks for errors. A change to what the server does with an event, or to what it lets out, gets a line in `test/`. When it is something you can see, also look at it with `scripts/try-theme.js` in 2D and 3D. GitHub runs all of this for every push and pull request, with the Docker version and the official check for the Firefox extension (`npm run check:extension`). It takes no pictures (`.github/workflows/tests.yml`).

## Writing

This goes for the docs, comments, issues and commits, and for what agents write in reports and chat.

- Plain and direct, no filler, no hype. Short sentences and words people use every day.
- No emoji in text. Emoji only appear as data in theme files and in the interface those produce.
- Each paragraph is one line in the file: no hard wrapping.
- Name things by what they do for the user. Say what was verified and what was not.

## Commits and pull requests

- One change per pull request. Say what someone gets from it, how you tested it and what you did not test, with a picture when it can be seen.
- One-line commit messages that say what changed, with no body. End with `(closes #N)` when it finishes an issue.
- Everything that lands on `master` raises the version, because people only get an update when it goes up. `node scripts/bump-version.js` does it, for everything that has one at once: `patch` for a fix or a small change, `minor` for something new such as a theme, `major` when something that worked stops working. Do it once per push, in its last commit. A pull request leaves the version alone: GitHub raises it by a `patch` after the merge, once the tests pass.
- What you send in falls under the [MIT license](LICENSE).
