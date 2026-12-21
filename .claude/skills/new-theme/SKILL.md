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
| `classes` | Keyed by `main`, a subagent type, or `default`. Each has `title` (may use `{type}`), `icon`, and optionally `sprite` (parts and colours, see the `pixel-art` skill). |
| `states` | Emoji for `sleepy`, `alert`, `done`. |
| `layout` | Grid size for the scene: `{ "cols": 4, "rows": 2 }`. |
| `stations` | Keyed by id. Each has `label`, `emoji`, `x`, `y` (grid cell, from 1) and `about` (shown under the info button). |
| `rest` | Station where sleepy workers go. |
| `activities` | Keyed by activity, plus `default`. Each has `verb`, `emoji`, `station`. |
| `kinds` | Emoji per file kind, plus `default`. |
| `colors` | `bg`, `card`, `station`, `text`, `muted`, `accent`. |
| `showTool` | `true` adds the raw tool name to the activity line (the Debug theme uses it). |

Scaling fields (what happens with many workers) and motion fields are added by the issues that build them; read the current Debug and Fantasy themes for the latest.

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
