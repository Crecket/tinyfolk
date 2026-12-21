---
name: new-theme
description: Create or change a claude-mates theme (themes/*.json): names, classes, stations, activity verbs, colours and sprite choices. Use when asked for a new setting such as an office, a factory or a space station, or to change how an existing theme looks.
---

# Making a claude-mates theme

A theme is one JSON file in `themes/`. It decides only how workers look. What a worker is doing comes from the server as neutral metadata (see `meta.json`), and the theme maps that metadata onto a setting. The server reloads themes while it runs, so save the file and the page updates.

Never add code for a theme. If a theme needs something the format cannot express, that is a format change for everyone: describe it in an issue.

## What the server sends per worker

- `role`: `main` or `sub`. `type`: the subagent type (`Explore`, `Plan`, `general-purpose`, or custom).
- `state`: `working`, `sleepy`, `alert` (needs the user) or `done`.
- `activity`: one of the activities in `meta.json` (`thinking`, `reading`, `searching`, `writing`, `editing`, `running`, `testing`, `building`, `installing`, `git`, `web`, `delegating`, `planning`, `asking`, `reporting`, `compacting`, `tool`).
- `target`: the file being worked on, with `kind` (`code`, `test`, `docs`, `config`, `style`, `markup`, `data`, `image`). `detail`: a short command or host name.

## The fields

Everything is optional; every lookup falls back to a default.

| Field | What it does |
|---|---|
| `name`, `about` | Shown in the theme picker and info. |
| `names` | Pool of worker names, picked by a hash of the worker id, so a worker keeps its name. Agents can override it with a `[Name]` tag. |
| `renderer` | `"sprites"` draws pixel mates; `"boxes"` (the default) shows the class icon emoji. The page falls back to boxes if the sprite files do not load. |
| `motion` | `true` makes sprites walk to their new station, stroll a little while working and shuffle slowly to `rest` when sleepy. `false` (the default) makes them jump at once. Needs `"renderer": "sprites"`. |
| `dwell` | Least time in ms a worker stays at a station before it moves on (default 500), so a fast run of tool calls does not make it flicker. With motion it counts from when the walk ends. |
| `classes` | Keyed by `main`, a subagent type, or `default`. Each has `title` (may use `{type}`), `icon`, and optionally `sprite`: `{ "parts": ["head/helmet", "back/cape"], "colors": { "C": "#6f7f99" }, "prop": "sword" }` (parts and colours: see the `pixel-art` skill; `prop` is held while working). |
| `states` | Emoji for `sleepy`, `alert`, `done`. |
| `layout` | Grid size for the scene: `{ "cols": 4, "rows": 2 }`. |
| `stations` | Keyed by id. Each has `label`, `emoji`, `x`, `y` (grid cell, from 1) and `about` (shown under the info button). |
| `rest` | Station where sleepy workers go. |
| `activities` | Keyed by activity, plus `default`. Each has `verb`, `emoji`, `station`, and optionally `prop`, a held tool that replaces the class prop for that activity (a quill when writing). |
| `kinds` | Emoji per file kind, plus `default`. |
| `colors` | `bg`, `card`, `station`, `text`, `muted`, `accent`. |
| `showTool` | `true` adds the raw tool name to the activity line (the Debug theme uses it). |
| `crowd` | How stations cope with many workers; see below. A station can have its own `crowd`, which overrides the theme-wide one key by key. |

## Crowds: many workers at one station

`crowd` sits at the top of the theme for every station, and inside a station to change only that station. Every key is optional.

| Key | Default | What it does |
|---|---|---|
| `capacity` | 4 | How many workers show as full cards before the station counts as crowded. |
| `overflow` | `"shrink"` | What a crowded station does: `"shrink"` makes cards smaller, `"stack"` shows `capacity - 1` cards (workers that need the user first) and a `+N` chip that opens the rest, `"copies"` adds extra copies of the station next to it (a second forge). |
| `compact` | 8 | With `shrink`: up to this many workers show as one-line cards (face, name, what they do). |
| `mini` | 20 | With `shrink`: up to this many show as name chips; past it, faces only. The name and activity stay in the tooltip. |
| `copies` | 3 | With `copies`: the most copies of a station, each holding `capacity` workers. The last copy takes the rest and shrinks as above. |
| `copyLabel` | `"{label} {n}"` | Title of copy 2, 3, …: `{label}` is the station label, `{n}` the copy number. |
| `groupFamilies` | `true` | Keeps a main agent and its subagents together at a station, in a dashed box in the parent's colour. `false` lists workers in start order. |

Pick per station: `copies` where a crowd is normal and worth seeing (reading, running), `stack` where the workers matter little (resting), `shrink` for the rest. Debug uses a high `compact` so every worker keeps its activity line. The page also has zoom buttons (-, Fit, +); Fit shrinks the whole scene to the window, down to 40%, so themes need no zoom field.

Test a crowd with the demo script against a throwaway server, for example 50 workers: `node scripts/demo.js 50 --port 4799`. `--live 60` keeps them moving for a minute, `--end` removes them. Start that server with `CLAUDE_CONFIG_DIR` pointed at an empty folder, or it also shows your real running sessions.

## Sprites and motion

With `"renderer": "sprites"` each card shows the worker's pixel mate in place of the emoji, with the name next to it; the activity line stays on full cards and in the tooltip of smaller ones. A walking mate carries its name under it. States map to animations: working plays `work` with the prop, sleepy `sleep` with floating z, alert `alert` with the `!` bubble, done `done` (faded), and a new worker appears with a puff. Fantasy uses sprites with motion; Debug uses boxes without motion, so the current state is always visible at once.

## Steps

1. Copy `themes/fantasy.json` to `themes/<id>.json`; the file name is the theme id.
2. Pick a setting and give every activity a station that makes sense there. Every activity in `meta.json` should land somewhere sensible, even if several share a station. Write each station's `about` in plain words: what the agent is really doing when it stands there.
3. Write names that fit the setting, at least 20, short, easy to tell apart.
4. Pick classes for `main` and the common subagent types, and colours with enough contrast for text.
5. Check it: start a throwaway server on a spare port, send fake events for every activity and state (see `AGENTS.md`, Commands), switch to the theme on the page, and look at both the Scene and the List view. Open every station's info.
6. Say in your report what you checked.

## Good themes

- A person who has never seen the theme can guess what a worker is doing from its station and verb.
- Verbs are short (one to three words) and fit the setting without being cryptic.
- No emoji outside the theme file: emoji are theme data.
