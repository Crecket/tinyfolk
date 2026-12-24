---
name: new-theme
description: "Create or change a tinyfolk theme (themes/*.json): names, classes, stations, activity verbs, colours and sprite choices. Use when asked for a new setting such as an office, a factory or a space station, or to change how an existing theme looks."
---

# Making a tinyfolk theme

A theme is one JSON file, with art of its own next to it if it has any. It decides only how workers look. What a worker is doing comes from the server as neutral metadata (see `server/meta.json`), and the theme maps that metadata onto a setting. The server reloads themes while it runs, so save the file and the page updates.

Never add code for a theme. If a theme needs something the format cannot express, that is a format change for everyone: describe it in an issue.

## Ask first: the flow for a new theme

Go through these five steps in this order, one at a time, and wait for the answer before the next. Make no file before step 5. **Do not open with "what should it be about?"**: people first need to know what they get and what it costs. For a change to a theme that exists, skip the flow and ask only what is unclear.

Use plain words, no field names. Use the question tool if you have one (up to four questions at a time), with your suggestion first and a way to leave it to you. Skip what they already said, and what their answers rule out: no rain in space. If they say "you decide", decide and go on.

### Step 1. Tell them what to expect

A short message, before any question, in the same turn as step 2. It says:

- **What they get:** a world of their own for their Claude agents, with its rooms, characters, light and weather. It appears in Tinyfolk's theme list and stays theirs when Tinyfolk updates.
- **What it costs:** the kinds and levels from step 2 with their tokens, from the table in "What it costs". Say that it is an estimate and that on a subscription it counts toward their limit. Name the dollars only as what it would be at API prices.
- **What it cannot do yet:** the list at the end of this section, in one sentence.
- **How it goes:** a few questions, then a summary, and nothing is made before they say yes. The base comes first and works by itself. More detail goes on top in layers, and they can stop after any of them or add one weeks later.

### Step 2. Which kind of theme, and how much detail?

Two questions, one after the other, because the cost of a level depends on the kind. First the kind, with its cost from Base to Rich in every option:

1. **A new look for a theme that exists**, such as Fantasy, Space or The Desk: other names, colours and small changes. By far the cheapest.
2. **2D with art that exists:** a new world and layout, with furniture and people Tinyfolk already has.
3. **2D with its own art:** it looks like its own place.
4. **2D and 3D with its own art:** the most work and the most tokens. They can also start with 2D and add 3D later.

If they want only 3D, that is possible too: it costs about the same as both, because the rooms are worked out in 2D first.

Then the level of detail. Skip this for a new look. Suggest **Lively**, and give the tokens of each for the kind they picked. Say that starting small loses nothing:

1. **Base:** the whole world works. Rooms, furniture, people with their clothes and tools, names, words and colours, a place to rest and an entrance. No effects, weather, feelings or pets.
2. **Lively:** the base, then day and night, one kind of weather, an effect for every kind of work, coloured bubbles for done and failed, greetings and simple feelings.
3. **Rich:** all of that, then many more kinds of people with small differences, pets, more weather, things that pile up or fly off, hand-overs with items of their own, special faces and signs. This is what Fantasy and Space have.

A level is a starting point, not a fence: if they want the base with only a cat, they get the base with a cat.

### Step 3. What should it be about?

Offer a few very different ideas that suit the kind they picked, and let them type their own. For a new look, ask which of our themes to start from and what should change, then go to step 5.

### Step 4. The details

Ask only the rows of their level and the levels before it: four or five questions for Base, not more than three rounds for Rich. Leave the rest out without a word; they can ask for it later. Fit the options to their idea.

| Level | Ask | What is possible |
|---|---|---|
| Base | How are the rooms connected? | Rooms in a grid with doors and paths between them, or separate places that people cross the open to reach, such as ships or islands. Rooms can be rectangles or have any outline. |
| Base | Which places are outdoors? | Any of them: a yard, a garden, a landing pad. They get a fence, hedge, low wall or whatever fits in place of walls, ground in place of a floor, and the weather reaches them. |
| Base | What is outside, between the rooms? | Any ground, water, sky or stars, ending at an edge or going on. People can walk or float there, and change clothes on the way: a spacesuit, a rain cloak. |
| Base | Who lives there? | The kinds of people, their clothes, headgear and tools, and how the main agents differ from their helpers: bigger, a cape, a glow. |
| Rich | How much do people of one kind differ? | Everyone can get small differences that stay with them: glasses, a beard, freckles, earrings, other clothes and colours, a little taller or broader. Or everybody of one kind looks the same, such as robots or soldiers. |
| Base | Which rooms, and is there one they really want? | Suggest a list from their idea that covers every activity, and let them change it. |
| Rich | Are the places rooms, or big things people walk on? | Rooms with walls, or objects such as an open book, a keyboard or a raft, seen by people who are very small. |
| Lively | Do the places stand on land of their own? | Islands with a beach and foam, a hill or a plateau above water or mist, a clearing in the snow, mud around the houses, with or without paths between them. Or straight on the ground. |
| Lively | Light: day and night? | A day and night with colours of their own, or always the same light. Lamps, fires and screens that glow at night. |
| Lively | Weather? | Any kind that falls or drifts (rain, snow, ash, leaves, bubbles), fog, darker skies and lightning. For each: how often, how long and in which months. Or none. |
| Base | How do they rest? | At a table with food or a drink, in beds, on the floor, or a mix. |
| Lively | How do they arrive? | Through a gate at the edge, in the middle of a place such as a jump gate, or in their room. Someone new comes in with an effect of its own, such as a portal, a beam or a puff of smoke, and a helper can appear next to the one that called it. |
| Lively | How do they leave when you pick another theme? | They spin away in smoke, are beamed up, jump into the water, or just fade, with a gradient in the theme's colours in between. |
| Lively | What are their tools, and how do they use them? | Any tool per kind of work and per kind of person, swung, drilled, lifted like a staff, written with or held. |
| Lively | What happens in the rooms while they work? | Sparks, dust, rings and light, furniture that shakes, something that flies off or past, things that pile up, and something for work that goes well or fails. Suggest one for each room that fits. |
| Lively | How do you see that someone is done? | The bubble changes colour and gets a mark, with words of the theme ("Quest complete") and an effect such as confetti. Also for work that went wrong or was stopped. |
| Rich | What do they do when you let them wait long? | They wave faster, hop, their bubble glows, and an effect such as a signal flare or a beacon. Or they stay calm. |
| Lively | How lively are they? | They greet in passing, chat at the table, cheer when tests pass, cry for a moment when something fails, and yawn when their context is nearly full. With signs that fit the theme, or none of it. |
| Rich | Are there pets? | Small animals, robots or spirits that stroll about, nap and visit people who rest. Which kinds, how many, where they live and how bold they are. Or none. |
| Rich | What does a helper hand over when it is done? | Any item, also another one per kind of person: a scroll, a data chip, a potion. Or nothing. |
| Rich | Does something funny happen to them when work fails? | Someone falls to pieces and gets back together, loses their head, melts to a puddle or spins round. All of them, or only the kinds it suits, such as robots or skeletons. Or nothing. |
| Rich | Does finished work leave a mark in the world? | Things light up or change one by one as tasks get done: pumpkins, lanterns, flowers, flags. Or nothing. |
| Base | The page around it? | Colours, dark or light, the style of the letters, round or square corners. |

### Step 5. Sum up and start

Sum up the theme in a few lines: the kind, the level, what is in each layer and the expected cost of it all, and ask whether to start. Begin only on their yes; until then they can still change anything.

### What a theme cannot do yet

Sounds, rooms on top of each other, rooms that move, and big things that go around by themselves, such as carts or trains (small animals and robots can: see "Pets"). Furniture can move in place, such as a fire or a turning wheel, and an effect can let something fly off when work happens. If they ask for one of these, say so, and offer the nearest thing that works. Never promise it or build it into Tinyfolk's code.

## Where a theme lives

This guide is in Tinyfolk's own folder, at `.claude/skills/new-theme/`. Run every command below from that folder, three levels up from this file.

**Someone's own theme** has a folder for itself that updates never touch. Start it with the script, which finds the right place and prints it:

```bash
node scripts/new-theme.js pirates "Pirates"
```

```
data/my-themes/pirates/
  theme.json
  sprites/tiles/*.json, sprites/furniture/*.json, sprites/parts/<layer>/*.json
  models/furniture.json, models/characters.json
```

- **Never put someone's own theme or art in `themes/`, `sprites/` or `models/`.** An update would clash with it or, with the plugin, leave it behind. Do not edit Tinyfolk's own files for it either.
- In `theme.json` use the plain names, such as `"id": "anvil"`. A file in the theme's folder comes before ours of the same name, only in this theme. Everything else in Tinyfolk can be used too. There is no list of parts to keep up to date.
- The two model files look like the ones in `models/`, with only the theme's own pieces: `{ "anchor": { "shapes": [...] } }` for furniture and `{ "parts": { "head/tricorn": { "head": [...] } } }` for people. A piece drawn anew needs its own model as well, or 3D shows its picture.
- **A small change to a theme we have**, such as other names or colours: add `--extends fantasy`. The file then holds only what is different, and improvements to Fantasy keep coming in. Objects are merged key by key, lists are replaced, and `null` takes something out: `"weather": null`.
- `format` is the version of this format, 1 now. Leave it as the script wrote it.
- The page reloads by itself when a file changes. Pick the theme in the settings on the page.

**When it is done**, tell them in plain words where the folder is, that it is the only copy, and offer to make a backup. A copy or zip in a place they choose is enough. Only when they already use git or GitHub, offer that instead, do the work for them, and ask before anything goes online.

**A theme that ships with Tinyfolk**, only when you work on Tinyfolk itself: `themes/<id>.json`, with its art in `sprites/` and `models/`.

## What the server sends per worker

- `role`: `main` or `sub`. `type`: the subagent type (`Explore`, `Plan`, `general-purpose`, or custom).
- `state`: `working`, `sleepy`, `alert` (needs the user) or `done`.
- `activity`: one of the activities in `server/meta.json` (`thinking`, `reading`, `searching`, `writing`, `editing`, `running`, `testing`, `building`, `installing`, `git`, `web`, `delegating`, `planning`, `asking`, `reporting`, `compacting`, `tool`).
- `target`: the file being worked on, with `kind` (`code`, `test`, `docs`, `config`, `style`, `markup`, `data`, `image`). `detail`: a short command or host name.

## The fields

Everything is optional; every lookup falls back to a default.

| Field | What it does |
|---|---|
| `format`, `extends` | For someone's own theme, see above. |
| `name`, `about` | Shown in the theme picker and info. |
| `names` | Pool of worker names, picked by a hash of the worker id, so a worker keeps its name. Agents can override it with a `[Name]` tag. |
| `renderer` | `"sprites"` draws pixel characters; `"boxes"` (the default) shows the class icon emoji. The page falls back to boxes if the sprite files do not load. |
| `motion` | `true` makes sprites walk to their new station, stroll a little while working and shuffle slowly to `rest` when sleepy. `false` (the default) makes them jump at once. Needs `"renderer": "sprites"`. |
| `dwell` | Least time in ms a worker stays at a station before it moves on (default 500), so a fast run of tool calls does not make it flicker. With motion it counts from when the walk ends. |
| `classes` | Keyed by `main`, a subagent type, or `default`. Each has `title` (may use `{type}`), `icon`, and optionally `sprite`: `{ "parts": ["head/helmet", "back/cape"], "colors": { "C": "#6f7f99" }, "prop": "sword" }` (parts and colours: see the `pixel-art` skill; `prop` is held while working). A key may hold a list of classes instead of one; the worker id picks one, so a worker keeps its look (Fantasy does this for `general-purpose` and `default`). |
| `body` | The base body every class in the theme stands on, such as `"body/suit"` (default `body/base`). A class may set its own `sprite.body`. |
| `hair` | The hair styles workers of this theme get, such as `["hair/buzz", "hair/curls"]`; a class may set its own `sprite.hair`. Leave it out and workers pick from every hair part, including other themes' styles, so a theme with sprites should always list its own. |
| `variety` | Small differences between people of the same class: extra parts by chance, colours, height and build. See "Variety". |
| `states` | Emoji for `sleepy`, `alert`, `done`. |
| `layout` | Grid size for the scene: `{ "cols": 4, "rows": 2 }`. |
| `stations` | Keyed by id. Each has `label`, `emoji`, `x`, `y` (grid cell, from 1) and `about` (shown under the info button). |
| `rest` | Station where sleepy workers go. |
| `activities` | Keyed by activity, plus `default`. Each has `verb`, `emoji`, `station`, and optionally `prop`, a held tool that replaces the class prop for that activity (a quill when writing). |
| `tally` | Things in the world that change with every finished task, such as pumpkins that light up. See "Marks of finished work". |
| `tools`, `effects`, `reacts`, `handover`, `arrive`, `depart`, `swap` | How tools are used, what the work sets off in a room, what helpers hand over, how someone new comes in, and how the crew and the page change to another theme. See "Tools, effects and entrances" below. |
| `kinds` | Emoji per file kind, plus `default`. |
| `colors` | `bg`, `card`, `station`, `text`, `muted`, `accent`. The whole page is made from these six, in 2D, 3D and the list. `accent` fills the few things that ask for a click, with `bg` as the text on it, so those two must differ clearly. A light theme works too. |
| `ui` | How the page around the world feels: `{ "font": "sans", "headings": "serif", "corners": 7 }`. The fonts are `sans`, `rounded`, `serif`, `narrow` and `mono`; `headings` is for titles and names, and follows `font` when left out. `corners` is 0 (square) to 16 (round) pixels, normally 8. `closeUp` (`"#2b3a4a"`) is the colour behind the close-up of a character someone follows, in 2D and 3D; pick one the characters stand out against. Fantasy has serif titles, Space narrow letters and nearly square corners. |
| `showTool` | `true` adds the raw tool name to the activity line. |
| `crowd` | How stations cope with many workers; see below. A station can have its own `crowd`, which overrides the theme-wide one key by key. |
| `world` | Draws the scene as a world of rooms the characters walk between, in place of station boxes. Needs `"renderer": "sprites"`. See "The world" below. |
| `modes` | How the world can be drawn, the default first: `["2d"]` (when left out), `["3d"]` or `["2d", "3d"]`. With both, the page shows a 2D/3D switch. See [3d.md](3d.md). |
| `world3d` | Light, ground and tile settings for 3D, see [3d.md](3d.md). |
| `roles` | How sessions and helpers differ: `session` and `helper`, each with `size` (1.5 draws sessions half again as big, kept crisp), `parts` (extra parts on top of the class, such as `head/plume`, `back/cape-long`), `glow` (a soft glow in the project colour) and `banner` (name always shown). Leave it out and everyone looks as their class says, at one size. |
| `life` | Greetings, chats, feelings and getting tired. See "Life". |
| `pets` | Small animals or robots that live in the world. See "Pets". |
| `bubble` | Speech bubbles in the world: `ms` (how long a new activity shows, 6000), `fade` (900), `bg`, `text`, `border` colours, `max` characters (34). How they look when work is done or went wrong: `moods`. |
| `moods` | How a bubble looks, on the page and in the extension, for each way someone can be: `busy`, `done`, `failed`, `stopped` (you pressed Esc) and `waiting` (needs you). See "Moods". |
| `hover` | `linger`: ms a hovered worker stays frozen with its card after the mouse leaves (300). |
| `labels` | Room signs, name tags and needs-you arrows in the world, in 2D and 3D. All optional: `bg` and `text` (name tags), `signBg` and `signText` (room signs), `dot` (size in pixels, 4 to 16, of the dot a name becomes when there is no room for it; 8), `dotColor` (that dot without a project colour, and the info button on signs) and `alert` (the edge of needs-you bubbles and arrows). Example: `"labels": { "bg": "rgba(10,20,40,.85)", "text": "#d8ecff", "dot": 10 }`. |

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
| `stand` | 6 | World only: how many workers past the room's spots stand around on its free floor before the room adds its `extra` furniture. |
| `grow` | 2 | World only: how many tiles a crowded room may grow, right and down, after its `extra` groups are used. Past that, workers share tiles. |

Pick per station: `copies` where a crowd is normal and worth seeing (reading, running), `stack` where the workers matter little (resting), `shrink` for the rest. A high `compact` keeps every worker's activity line. The page shrinks the boxes until they fit the window, down to 40%, so themes need no zoom field.

Test a crowd with the demo script against a throwaway server, for example 50 workers: `node scripts/demo.js 50 --port 4799`. `--live 60` keeps them moving for a minute, `--end` removes them. Start that server with `CLAUDE_CONFIG_DIR` pointed at an empty folder, or it also shows your real running sessions.

## The world

With a `world` block each station becomes a room. Rooms sit on a grid by the station's `x` and `y`; each grid cell is `world.cell` tiles (default `[10, 8]`) and the room is centred in it. `world.colWidths` and `world.rowHeights` give single grid columns or rows another size in tiles, one entry per column or row from the left or top (a missing entry keeps the cell size): Fantasy uses `"rowHeights": [9, 13, 9]` for a lower middle row, so its two-cell rooms are wide rather than square. A room can cover several cells with `room.span` (`[cols, rows]`, one cell by default). The page adds doors and a corridor between each room and its nearest rooms to the right and below whose cells line up with it, so a room that spans two cells can get a door from each room next to it. Workers walk along floors, doors and corridors to a spot in their room.

`world` keys, all optional: `cell`, `outside` (tile around the rooms, `grass`), `corridor` (`path`), `wall` (`wall-stone`), `wallTop` (the back wall along a room's top, the same as `wall` when left out), `door` (`door`), `floor` (`floor-wood`), and `palette`, the colour of each character in tile and furniture files (see the `pixel-art` skill).

Each station may have a `room`:

```json
"room": {
  "w": 9, "h": 7, "floor": "floor-stone", "wall": "wall-stone", "wallTop": "wall-stone-top",
  "furniture": [{ "id": "anvil", "x": 2, "y": 2 }, { "id": "banner", "x": 0, "y": -1, "layer": "wall" }],
  "spots": [{ "x": 1, "y": 2 }, { "x": 3, "y": 2, "face": "left", "for": ["building"] }],
  "extra": [{ "furniture": [{ "id": "anvil", "x": 5, "y": 2, "phase": 200 }], "spots": [{ "x": 4, "y": 2 }] }]
}
```

- `span` is how many grid cells the room covers, `[2, 1]` for two cells side by side. Busy rooms (the War table and the Tavern in Fantasy) get more cells, so their crowds fit without growing.
- `w` and `h` are the room's size in tiles, walls included (at least 3, at most the cells it spans). Leave the doors free: they sit in the middle of each cell side a neighbour touches.
- `furniture` and `spots` count from the room's top left floor tile, `(0, 0)`. Furniture ids are files in `sprites/furniture/`.
- A furniture entry may set `layer` (`stand`, `floor` for rugs, `wall` for pieces hung on a wall, which may use `x` or `y` of -1), `base` (how many tile rows at its bottom block walking), `ms` (animation speed) and `phase` (ms to shift its animation, so two copies do not move in step). All but `phase` fall back to the furniture file, then to the defaults in the `pixel-art` skill.
- `extra` is a list of groups, each with `furniture` and `spots`, that a crowded room adds one at a time: a second anvil and the place to stand at it. Leave the space for them free. See `stand` and `grow` under Crowds.
- A spot is where a worker stands or sits: next to the furniture it works at, or on it (a bench). `face` turns the worker left; `for` keeps the spot for those activities. Workers take free spots in the listed order, a subagent the free spot nearest its parent.
- A crowded room fills up in this order: its spots; then up to `crowd.stand` workers on free floor, every other tile and away from the doors; then its `extra` groups; then it grows by up to `crowd.grow` tiles; then workers share tiles. A room keeps its extra furniture and size for 20 seconds after the crowd thins, so it does not flicker. Test with `node scripts/demo.js 50 --port 4799 --only Read`, which sends nearly everyone to one room.
- A room with no `room` block gets the default size and floor, and workers spread over its floor.

`world.gate` adds a gate: a room that belongs to no station, where new workers walk in and finished ones walk out. Without it, new workers appear with a puff in their room and finished ones vanish. Example:

```json
"gate": { "x": 4, "y": 3, "label": "Gate", "emoji": "🏰", "about": "Where new workers walk in and finished ones walk out.", "side": "bottom", "tile": "gateway",
  "room": { "w": 9, "h": 7, "floor": "floor-cobble", "wall": "wall-palisade", "furniture": [{ "id": "torch-post", "x": 2, "y": 4 }] } }
```

- `x`, `y` and `room` work as for a station (no `spots` or `extra`: nobody stays there). `about` shows under its sign.
- `side` is the wall with the opening to the outside (`top`, `bottom`, `left`, `right`; `bottom` by default), in its middle. A path runs from it to the edge of the world; workers fade in at the end of that path and walk to their room, and walk back there to fade out.
- `tile` is the tile for the opening (`world.door` when left out). Fantasy's `gateway` is drawn for a wall that runs left to right, so it suits `top` and `bottom`.

In the world, a worker that starts something new shows a bubble with its activity line for `bubble.ms`; needs-you keeps its bubble until handled; sleepy workers show the floating z. Labels never cover each other. In order of importance (needs-you, the worker the view follows, room signs, session names, summaries and results, helper names, activity) each takes its place; one that does not fit moves a little, then shrinks (a name to a dot in the project colour, a sign or bubble to its emoji), then waits until there is room. So give every station an `emoji`: from far away it may be all there is of the sign. Zooming in brings everything back in full. Hovering a worker freezes it and shows its card (name, class, session title, parent, project, activity, time at it); it walks on `hover.linger` ms after the mouse leaves. A room's sign carries the info button. The zoom buttons zoom the world and dragging pans it.

### Parts of a room

### Moods

A bubble shows at a glance whether someone is still at work or finished. Every mood has a default, so all of this is optional:

```json
"moods": {
  "done": { "say": "Quest complete", "icon": "check", "color": "#3f8f3a", "bg": "#eef8dc", "effect": "triumph", "ms": 45000 },
  "failed": { "say": "The quest went wrong", "color": "#b8431f", "bg": "#ffe9da", "effect": "smoke" },
  "stopped": { "say": "Called back" },
  "waiting": { "bg": "#ffe6e0", "urgent": [
    { "after": 30, "hop": 0.2, "haste": 1.3 },
    { "after": 120, "hop": 0.4, "haste": 1.7, "pulse": true, "effect": "flare", "every": [5, 8] }
  ] }
}
```

- `icon` is the mark in front of the words: `check`, `cross`, `pause` or `bang` drawn on a disc in `color`, or a short text or emoji of your own. `busy` has none, because its words start with the emoji of the activity.
- `color` also colours the edge; `border` changes only the edge. `bg` and `text` replace those of `bubble`. Keep `bg` close to the normal bubble, so the words stay easy to read.
- `say` is short. It shows for `ms` when there is no summary or result to show; with one, that text gets the colours and the mark.
- `effect` is a name in `effects`. It plays once, where the worker stands, for `done`, `failed` and `stopped`. Make `done` bigger than what they do all day. For `waiting`, use a reaction to `asking`.
- `urgent` belongs to `waiting`: how someone tries harder to be seen the longer you let them wait. Each step starts `after` so many seconds and replaces the one before: `hop` is how high they jump in tiles, `haste` how much faster they wave, `pulse` makes the bubble glow, `effect` plays again and again, as often as `every` says. Without it there are two mild steps; `[]` keeps them calm. **More urgent over time** in the settings turns it off.
- It is the same in 2D and 3D. The extension shows the colours, mark and words, but plays no effects. **Done and failed** in the settings turns it off.

### Life

`life` holds the small things that make people feel alive: signs over their heads, little jumps, a look at each other. A theme without it shows none of them.

```json
"life": {
  "meet": { "show": ["👋", "🫡"], "chance": 0.7, "again": 90, "near": 1.8, "stop": 0.8 },
  "chat": { "show": ["🍺", "🐉"], "reply": ["😂", "👍"], "every": [6, 16], "near": 3 },
  "feelings": [
    { "when": "done", "face": "joy", "hold": 8, "show": ["🎉", "🏆"], "hop": 0.5, "seconds": 2.4 },
    { "when": "fails", "face": "cry", "hold": 6, "show": ["😖"], "chance": 0.7 },
    { "when": "working", "activity": "thinking", "show": ["💡"], "every": [15, 40] },
    { "when": "resting", "pose": "lie", "show": ["💭"], "every": [20, 60] }
  ],
  "tired": [
    { "at": 0.7, "face": "sleepy", "show": ["🥱"], "every": [25, 50], "pace": 0.85, "droop": 0.35 },
    { "at": 0.88, "face": "sleepy", "show": ["🥱", "😵‍💫"], "every": [10, 20], "pace": 0.65, "droop": 0.9, "effect": "weary" }
  ],
  "faces": { "waiting": "worried", "resting": "content", "working": "neutral", "asking": "worried" }
}
```

- `show` is a list; one of it is picked each time. Emoji work best, very short words are fine ("hm?"). `reply` is what the other one answers. `seconds` is how long a sign stays (1.8).
- `meet`: two people who pass each other. `near` in tiles, `again` in seconds before the same two greet again, `stop` how long who walks stands still for it.
- `chat`: two people who rest close to each other and do not lie down, such as at a table in an inn. Put the seats within `near` tiles of each other.
- `feelings`: `act` is a stunt with the whole body, see "Stunts" below. A class can have `feelings` of its own next to its `sprite`; for what they are about (`when`), they come in place of the ones here.
- `feelings`: `when` is one or more of `works` and `fails` (one command or tool), `done`, `failed` and `stopped` (the whole turn), `refreshed` (the context was just compacted), or something that goes on: `working`, `resting`, `waiting`. Those that go on come back as often as `every` says. `activity` and `pose` narrow it down, `chance` leaves some out, `hop` is a jump for joy in tiles, `effect` a name in `effects`.
- `tired`: how full the context is. `at` 1 is the moment Claude Code compacts by itself; the last step someone has reached counts. `pace` below 1 makes them slower, `droop` (0 to 1) lets the head hang, which only 3D can show.
- `face` in a feeling is the face someone makes, for `hold` seconds (4). A step of `tired` can have one too, and `faces` gives the normal face for `waiting`, `resting`, `done`, `working` or an activity by name. What just happened wins, then being tired, then `faces`. There are `neutral`, `smile`, `joy`, `content`, `sad`, `cry`, `angry`, `surprised`, `worried`, `puzzled` and `sleepy`.
- Make your own face, or change one of these, in the theme's `faces`, next to `life`: `"faces": { "smug": { "eyes": { "open": 0.6 }, "brows": { "up": 0.5, "lift": 1.5 }, "mouth": { "curve": 0.8, "side": 0.7 }, "pixels": { "at": [8, 4], "frames": [[".....", ".s.s.", ".....", ".....", "..dd."]] } } }`. In 3D: `eyes.open` (1 is normal), `eyes.shape` `"arc"` for eyes shut with joy, `brows.up`, `brows.tilt` (plus is sad, minus is angry), `brows.lift` for one brow, `mouth.curve` (plus is a smile), `mouth.open`, `mouth.width`, `mouth.side`, `tears` and `blush`. In 2D: `pixels` are drawn over the face in the letters of the character, with `d` for the mouth, `t` for tears and `r` for red; several `frames` move, each for `every` milliseconds. `sprites/faces.json` has all of ours to copy from.
- Keep it rare. People who show something all the time are noise; a sign every half minute per person is plenty.
- Each part has its own switch in the settings: **Greetings and chats**, **Feelings**, **Faces** and **Tiredness**. The extension does not show them.

### Stunts

A feeling may have an `act`: what someone does with the whole body. It suits a robot that breaks down as well as a skeleton.

```json
"classes": { "Explore": { "title": "Skeleton", "sprite": { "body": "body/bones" },
  "feelings": [{ "when": "fails", "face": "surprised", "act": { "move": "apart", "seconds": 3.4 }, "show": ["🦴"], "effect": "dust" }] } }
```

- `move` is `apart` (falls to pieces on the floor and puts itself back together, the head last), `pop` (the head jumps off, turns round and lands again), `melt` (sinks to a puddle and comes up again) or `spin` (twice round). Just the name works too: `"act": "pop"`.
- `seconds`: how long it takes (3.4, 1.8, 3 and 1.2; at most 6). Whoever does it stands still for that long, so give it to what happens now and then.
- It works with every body in 2D and 3D, and nothing has to be drawn for it. A body with loose parts, such as bones or armour, looks best in pieces.
- The switch **Stunts** turns it off, and then the feeling's face, sign and effect are left. People who asked their system for less motion never see one. The extension does not show them.

### Marks of finished work

`tally` changes something in the world with every task that is done, so people see at a glance how much got finished:

```json
"tally": { "label": "Pumpkins that light up", "when": "done", "turns": { "pumpkin": "pumpkin-lit" }, "minutes": 45, "effect": "ignite" }
```

- `turns` says which furniture becomes which: a dark lamp a burning one, a bud a flower. Each time the nearest piece that can still change does. When all have changed, the one that would go back first stays longer. The first kind has to stand somewhere, in a room or in `world.furniture`: put down 8 to 15.
- `when`: `done` (when left out), `failed` or `stopped` for a whole turn, `works` or `fails` for a single command.
- `minutes` is how long it stays that way (30). `effect` plays at the piece. `label` is the name of its switch.
- Draw both in the same size and place, so only the light changes. In 2D a `light` in the second file shines at night. In 3D it lights nothing around it, so give its model `glow` shapes and, for a pool of light on the ground, a flat disc of `glass`.
- Several at once is a list of these. What was finished in the last minutes before the page opened shows too.

### Outdoor places

The theme says which rooms are outdoors, with `"open": true`. The weather then reaches them. Give each an `edge` too, or it still has walls like a room inside:

```json
"world": { "edges": { "fence": { "along": "rail-fence", "down": "rail-fence-down", "corner": "rail-fence-post", "ground": "grass", "door": "path" } } }
"room": { "open": true, "edge": "fence", "floor": "floor-sand", "w": 11, "h": 8 }
```

- `along`, `down` and `corner` are furniture of one tile (16x16) with a see-through background: a piece that runs from left to right, one that runs from top to bottom, and what stands on the corners. Only `along` is needed. The page joins them up, with half pieces at the corners, so draw `along` and `down` from side to side with what is in the middle (a post) in the middle.
- `ground` is the tile under them, the outside when left out. `door` is the tile where a path comes in, best the same as the path.
- Give the place itself ground for a `floor`, not planks or tiles: grass, sand, gravel, snow.
- With an `edge`, `wall` and `wallTop` are not used. It also works with a `plan`, as long as the outline has no slanted corners.
- Fantasy has a hedge, a wooden fence and a low stone wall. In 3D each needs one model for `along`; see [3d.md](3d.md).

A `room` may have `areas` (`[{ "x", "y", "w", "h", "floor" }]`), pieces of floor with their own tile, and `walls` (`[{ "x", "y", "w", "h", "wall" }]`), low walls inside the room. Both count from the room's top left floor tile. Leave a gap in a wall to walk through, and keep the tiles in front of doors free.

### Rooms with their own outline

Rooms do not have to be rectangles in a grid. Space uses this for its ships.

```json
"room": { "at": [29, 3], "palette": { "q": "#e4e8f2", "s": "#b9a8dc", "t": "#7a649e" }, "floor": "floor-comms", "wall": "ship-hull",
  "plan": ["  #####", " ##...##", "##.....##", "#.......D", "##.....##", " ##...##", "  #####"] }
```

- `plan` draws the room, one character per tile: `#` wall, `.` floor, `D` door, a space is outside. It replaces `w`, `h` and `span`. Every floor tile needs a wall or door between it and the outside. Such a room does not grow in a crowd. Its outer corners are cut off slantwise. In 3D its walls are smooth and follow the outline, with a hull below the floor (`world3d.hull`).
- `"corners": "square"` keeps the outer corners, for a house in which rooms stand against each other. Let two rooms share a wall by putting the second one tile over the edge of the first.
- `at` puts the room on that tile of the world, outside the grid. Rooms with `at` get no doors or paths by themselves, so use `plan` with doors and `world.travel.free`.
- `palette` gives this room's tiles their own colours, so one hull tile serves every ship. In 3D the hull takes its colours from it too. Furniture always uses the theme's palette.
- `furniture` and `spots` still count from one tile in from the top left of the plan. Pieces with `"layer": "wall"` may reach up to 9 tiles outside it: engines, solar panels.

`world` keys that go with it: `size` (`[width, height]` in tiles; as large as needed when left out), `outside` as a list of tiles to mix (name one twice to see it more often), `endless` (the outside goes on past the edge; it only matters in 2D, because in 3D the ground or the stars always go on), `beyond` (with `endless`: another tile past the edge, for land that stops there, such as the floor far below a table top; in 3D see `ground` in [3d.md](3d.md)), `furniture`, things that are outside, counted from the top left of the world, and `scatter`, trees, stones and flowers strewn over the outside by chance. A gate with `"arrive": "middle"` lets workers appear in its middle.

`scatter` is a list such as `[{ "id": "flower", "chance": 0.07 }, { "id": "pine", "chance": 0.07, "beyond": 3 }]`. `id` is a piece in `sprites/furniture/`, with a model under the same id for 3D, and everything stands in the same place in both modes. `chance` is per tile, and the first in the list that comes up wins. `beyond` keeps a piece that many tiles past the edge of the map: 3 or more for trees, so they never stand in front of a room. In 2D a piece stands with the middle of its bottom on its tile, may be any size in pixels, shows its first frame only, and people never walk behind it. What only 3D needs goes in `world3d.scatter`. Fantasy has a forest made of this.

`world.clouds` puts soft clouds of colour in the dark behind the rooms, for a place that floats in space, deep water or mist. They are made from these numbers, so nothing has to be drawn:

```json
"clouds": { "colors": ["#0f7686", "#1d48b4", "#6a2fa6", "#b43a6e"], "size": 30, "amount": 0.58, "strength": 0.62, "seed": 2 }
```

- `colors` go over into each other in this order, so put colours that mix well next to each other. They are added as light, so choose dark ones over a dark outside. A light outside, such as sand, only gets lighter.
- `size` is how large a cloud is in tiles (28), `amount` how much of the dark they cover (0 to 1, 0.5) and `strength` how bright they are (0 to 1, 0.5). Another `seed` gives other clouds: try a few until they frame the rooms.
- In 2D they lie over the `outside` tiles. In 3D they show with `"ground": false`, far behind the stars. The switch **Clouds of colour** turns them off.

`world.shore` puts every room on an irregular piece of ground with a coast, with water that gets deeper around it: islands, a clearing in the snow, mud around a house. It is made from these numbers, so nothing has to be drawn, and it costs next to nothing to draw. Islands is made of it:

```json
"shore": { "tile": "floor-sand", "width": 1.5, "wobble": 1.7, "size": 3.4, "seed": 4, "wet": "#c2a26a",
  "water": [{ "color": "#7fdccd", "to": 0.6 }, { "color": "#3cc0c0", "to": 1.6 }, { "color": "#1c88aa", "to": 5.5, "strength": 0.6 }],
  "foam": { "color": "#ffffff", "seconds": 7 }, "ripples": { "color": "#7fd6dc", "strength": 0.4 },
  "land": [{ "x": 54.5, "y": 7, "r": 1.7 }] }
```

- `tile` is the ground, a tile that also has an entry in `world3d.tiles`. `width` is how far it reaches past a room (1.4 tiles), `wobble` how irregular the coast is (1.2, 0 for smooth), `size` how long its bays are (4) and `seed` picks another coast. Rooms closer than about twice the width share one island. Only `tile` is needed.
- `wet` is a darker rim along the coast. `water` is up to four bands from the coast outwards, each `to` so many tiles, over the `outside` with `strength` (1). Leave `water` out for land that simply stops.
- `foam` runs up the coast and back in `seconds` (6). `ripples` move over the water, only in 3D: in 2D draw them in the outside tiles. The switch **Moving water** stops both.
- `land` is a list of small islands without a room, `r` tiles from their middle. Put a palm or a rock on one with `world.furniture`.
- `drop` lifts the land that many tiles above the water (0, at most 4), with a cliff around it in the colour `cliff`: a hill in the mist, a plateau, high islands. `water` and `foam` then start at its foot, what `scatter` puts out there stands that much lower, and people cross at the height of the land.
- `billows` lets the bands of `water` wander in and out by so many tiles and drift slowly, so they look like mist or clouds in place of water (0, try 1.5). Take pale colours near the land and dark ones further out, leave out `ripples`, and set `"shine": 0`, so it does not glitter like water (1).
- `paths` draws winding paths on the land, in place of loose stones: `"paths": { "tile": "manor-gravel", "width": 1.5, "lines": [[[8, 20], [9.5, 22], [35, 22.4]], { "points": [[47, 25.4]], "width": 8.6 }] }`. A line is a list of places in tiles from the top left of the world, and one with a single place is a round open spot. Let them end in front of the doors. Nothing from `scatter` lands on them, and they add no draw call. Haunted Manor has all three.
- A room's own `"shore": 0.5` sets its width, `0` gives it only water around it, such as a jetty, and `false` leaves it out. An outdoor room blends in when its `edge` has the same tile as `ground` and `door`.
- In `scatter`, `"shore": [-1.5, -0.4]` keeps a piece to places that far from the coast in tiles, below 0 on land and above 0 in the water: plants on the beach, coral in the shallows.

### A whole object as a place

A place can also be one big thing that people walk on: an open book, a keyboard, a raft. The Desk is made of these.

```json
"world": { "edges": { "bare": { "along": "nothing", "ground": "desk-wood", "door": "desk-wood" } } }
"room": { "at": [0, 10], "open": true, "edge": "bare", "rise": 0.5, "floor": "desk-wood", "door": "desk-wood",
  "plan": ["#####", "#...D", "#...#", "#####"], "furniture": [{ "id": "big-book", "x": -1, "y": -1 }] }
```

- The object is one piece of furniture with `"layer": "floor"`, as large as the whole plan and first in the list, so everything else is drawn on top. Pieces on the floor may start up to 9 tiles outside the room.
- The edge uses a piece that is fully see-through (`nothing` here, a drawing without pixels and a model without shapes), and the floor is the tile of the outside. So nobody walks through the border, and only the object shows.
- `rise` is how high people stand there in 3D, 0 to 3 tiles. A door is a step of half that height. 2D has no height, so the drawing has to show it.
- `world.furniture` with `"layer": "stand"` stands between the places: people walk behind it and around its `base`.

### Between the rooms: travel outfits

`world.travel` is what happens on the way from one room to the next. It works with paths and without.

```json
"travel": { "free": true, "move": "float", "speed": 1.5, "trail": { "color": "#8fe8ff", "length": 1.1 },
  "wear": { "off": ["head", "back", "face"], "on": ["head/space-helmet", "back/jetpack"], "colors": { "C": "#e8edf4" } } }
```

- `wear` is the outfit they change into when they leave a room, and out of when they are in the next: spacesuits, rain cloaks, snow boots. It has the same `off`, `on` and `colors` as for resting places. A class can have its own in `sprite.travel`, in place of the shared one.
- `free` leaves out the paths: workers cross the outside in a straight line from door to door.
- `wear.body` is another body altogether, for one that turns into a bat or a ball of light. Take off what does not belong to it with `off`, such as `["hair", "head", "face", "back"]`: hair stays on unless you name it. Draw the body as any other: `walk` is what shows on the way.
- `effect` is a name in `effects` that plays where they change, such as a puff of smoke.
- `move` is `walk`, `float` (hangs in the air), `fly` (beats its wings: in 2D the `walk` frames, in 3D the arms go up and down) or `ride`: sitting in or on what they wear, such as a car or a paper plane. `ride` has `seat` (how high they sit, in tiles, 0.2) and `lift` (how high it flies, 0). A class can have its own `move`, `speed`, `seat` and `lift` in `sprite.travel`, so one drives and another flies: `"travel": { "move": "ride", "lift": 0.7, "on": ["body/paper-plane"] }`.
- `speed` is compared with walking indoors. `trail` leaves puffs behind one that floats in 2D. In 3D it is a flame in that `color` from the nozzles of its jetpack, and `length` is not used.

### Resting places

A spot in the `rest` room may have a `pose`: `"eat"` (sitting at a table) or `"lie"` (asleep in a bed; the spot is the bed's top tile). Resting workers take any free one, and past those they sleep on the floor. `prop` is what they hold there, and `wear` a change of clothes: `off` takes off whole layers, `on` puts parts on, `body` puts another base body in place of theirs, such as bare arms for a bath, and `colors` recolours. A part that only has a 3D model shows only in 3D.

```json
{ "x": 2, "y": 3, "pose": "eat", "prop": "mug" }
{ "x": 12, "y": 3, "pose": "lie", "wear": { "off": ["head", "back"], "on": ["rest/blanket"] } }
```

## Tools, effects and entrances

All of this works the same in 2D and 3D, and each has a switch in the settings. Leave out what the theme does not need. Only `arrive` has a default: a ring of light.

### Tools

What someone holds comes from the class for this activity (`sprite.tools`), else from the activity (`prop`), else from the class (`prop`). Each may be a list, and every worker then always takes the same one of it. `tools`, at the top of the theme, says how a tool is used:

```json
"tools": { "hammer": { "move": "swing", "rate": 1.25 }, "drill": { "move": "drill", "rate": 0.5, "effect": "filings", "every": 0.25 } }
"activities": { "running": { "verb": "forging", "station": "forge", "prop": ["hammer", "tongs"] } }
"classes": { "Plan": { "title": "wizard", "sprite": { "prop": "staff", "tools": { "running": "wand", "handover": "potion" } } } }
```

- `move`: `swing`, `drill`, `cast` (lifts it high), `write`, `hold`, `look` or `talk`. Left out, the tool's own model decides in 3D.
- `rate` is how many times a second it swings, drills or lifts. `effect` plays at the hands of whoever uses the tool, wherever that is: on every strike, or as often as `every` says.

An activity can have a way of working itself, with any tool or with none: `"writing": { "verb": "typing", "station": "keyboard", "move": "jump", "rate": 0.85, "reach": 0.45 }`. It takes the same `move` and `rate`. `jump` is made for this: up in the air and down again, each time on another spot within `reach` tiles (0, at most 3). It lands on the strike, so an effect with `"every": "strike"` plays there.

### Effects

`effects` holds them by name, and a room's `reacts` says when they play. `reacts` sits in the station, next to `room`; at the top of the theme it counts in every room.

```json
"effects": { "sparks": { "label": "Sparks", "every": "strike", "light": { "color": "#ff9a4a", "reach": 1.8 },
  "particles": { "shape": "streak", "colors": ["#ffd27a", "#ff9a3a"], "count": 14, "speed": [1.4, 3.2], "spread": 75, "life": [0.2, 0.5], "gravity": 7, "glow": true } } }
"reacts": [{ "when": ["running", "building"], "on": "anvil", "effect": "sparks" }, { "when": "testing", "result": "failed", "effect": "smoke" }]
```

A reaction: `when` (activities, or any when left out; `asking` also counts for everyone who waits for the user, in whatever room, so put that one at the top of the theme), `on` (furniture: the nearest one of these; without it, or when none is within 3.5 tiles, it happens at the worker's hands), `offset` (`[right, down, up]` in tiles from the middle of the furniture, `up` is 0.6 when left out; at the hands the first number is ahead of the worker), `result` (`"ok"` or `"failed"`: plays once when a tool call ends that way), `every` and `chance` (0 to 1).

Give every activity an effect of its own, so people can see from a distance what someone is doing: `check-theme.js` lists the ones without, and `try-theme.js` shows them all on one picture. Keep the ones that play all the time small (thinking, reading) and the ones that matter bigger (a question for the user, tests that end).

An effect: `label` (its name in the settings; `"switch": false` leaves it out there, for one that is only used by an entrance or a hand-over), `every` (seconds, `[from, to]`, or `"strike"`: when the tool lands), `seconds` (how long it takes), and any mix of these:

| Part | What it does |
|---|---|
| `particles` | `shape` (`dot`, `streak`), `colors`, `count` (up to 80), `size`, `length`, `speed` and `life` (`[from, to]`), `spread` (0 is straight up, 90 flat, 180 all round), `gravity` (negative rises), `area` (starts within this many tiles), `over` (seconds in which they start, 0 is all at once), `swirl`, `opacity`, `glow` (shines, also at night). |
| `ring` | A ring on the floor: `color`, `size`, `width`, `grow`, `up`. With `upright` it stands like a portal, and `fill` colours it in. |
| `beam` | A column of light: `color`, `width`, `height`, `opacity`. |
| `light` | `color`, `reach`, `strength`. In 3D at most three burn at once. |
| `shake` | The furniture in `on` rocks: `amount`, `speed`. |
| `show` | A piece of furniture that moves, such as a bird or an arrow: `piece` (a list takes turns every `ms`, for wings, or with `"one": true` gives another of them each time, for letters), `to` (`[right, down, up]`), `arc`, `spin`, `size`, `mirror` (also the other way), `fade`. With `"from": "worker", "to": "target"` it goes from the hands to the furniture. |
| `pile` | Things that pile up while the work goes on: `piece`, `max` (up to 12), `grow` (seconds for each), `keep` (seconds before it shrinks), `high` (tiles for each). |

A `piece` needs a file in `sprites/furniture/` and, for 3D, a model that looks to +z. In 2D it is drawn looking right. Effects stay off for people who asked their system for less motion.

### Handing over

`"handover": { "prop": "scroll", "seconds": 1.8, "keep": 2.5, "effect": "gift" }`: a finished helper walks to its session's character and gives it `prop`, which that one holds for another `keep` seconds. A class gives something else with `sprite.tools.handover`. Without `handover` helpers just leave.

### Coming in

`"arrive": { "seconds": 1.8, "move": "grow", "helpers": "parent", "session": { "effect": "portal" }, "helper": { "effect": "poof" } }`: how someone new appears. `move` is `grow`, `drop` (from above) or `fade`. `helpers` is `"parent"` (next to the one that called it) or `"gate"`. Everything can be set for all, or only under `session` or `helper`. Several at once come in one after another, and who is there when the page opens just stands there.

`"depart": { "seconds": 1, "move": "spin", "effect": "poof" }`: how everyone disappears when the page goes to another theme, a chance for something funny. `move` is `shrink`, `spin` (round and round, smaller and smaller), `jump` (a crouch, then up and away), `rise` (lifted slowly, for a beam) or `fade`. At most 3 seconds, and `session` and `helper` can differ, as in `arrive`. Left out, they shrink in a puff.

`"swap": { "gradient": ["#16241c", "#8a6a2c", "#2c3a24"] }`: the three colours of the curtain that opens on this theme, also behind the loading screen, in 2D and 3D. The text on it has the theme's `text` colour. Left out, it is made from `bg`, `accent` and `card`.

## Pets

```json
"pets": {
  "count": [2, 4],
  "kinds": {
    "cat": { "piece": "cat", "asleep": "cat-asleep", "max": 2, "rooms": ["tavern", "library"], "speed": 1.3, "visits": 0.45, "naps": 0.35, "nap": [25, 80],
             "pleases": { "face": "smile", "hold": 6, "show": ["😊", "❤️"] } }
  }
}
```

Each time the page opens, `count` pets are picked by chance from the kinds, at most `max` (1) of each. They work in 2D and 3D, and the switch **Pets** turns them off.

- `piece` and `asleep` are furniture art: a drawing in `sprites/furniture/` facing right, and a model in `models/furniture.json` facing forward (`+z`). The first frame of the drawing is standing still, the others are its walk. Without `asleep` it naps standing.
- `rooms`: where it lives; leave it out for everywhere. `roams` (0.2): how often it goes to another of its rooms, 0 for never.
- `visits` (0.35) and `naps` (0.25): the chance of each when it picks something to do; otherwise it strolls. `likes: "resting"` makes it visit only people who rest. `stay`, `pause` and `nap` are how long, in seconds, as `[from, to]`.
- `speed` in tiles a second, `size`, `hop` (how high its steps go) and `floats` (how high it hangs in the air, for a drone or a ghost).
- `pleases`: what someone it visits does, with the same fields as a feeling in "Life".

## Day, night and weather

These work the same in 2D and 3D. A theme without them has plain days and no weather.

`day`: `minutes` is how long a whole day takes when the user picks Cycle (10), `night` and `dusk` the colours laid over the 2D world. `"day": false` means there is no night, for a place where that makes no sense. `first` is the time of day the theme opens with, `day`, `night`, `cycle` or `clock`, for as long as someone has not picked one: `"day": { "first": "night" }` for a haunted house. `dark` is the part of the whole day that is night in Cycle (0.5): 0.8 for a place where the sun hardly comes up. The other times have to look right too. In 3D the night's light comes from `world3d.night` and `world3d.dusk`. Furniture that shines at night has a `light` (`color`, `reach` in tiles) in its file in `sprites/furniture/`, and a `light` in its 3D model.

`weather.kinds` names every kind of weather, under any id you like. The page draws up each day's weather from the date, so all tabs show the same.

```json
"weather": { "kinds": {
  "clear": { "chance": 6, "minutes": [10, 35] },
  "snow": { "chance": 5, "months": [12, 1, 2], "minutes": [8, 30], "fade": 20, "dim": 0.15, "fog": 0.2, "color": "#cfd8e2",
    "particles": { "shape": "dot", "color": "#ffffff", "amount": 0.7, "fall": 1.4, "drift": [0.4, 0.1], "sway": 0.15, "size": 0.07 } }
} }
```

- Each kind that shows something gets its own switch in the settings, named by its `label`, or by its id when it has none (`solar-wind` reads "Solar wind").
- `chance` is how likely it is compared with the other kinds. `minutes` is how long it lasts, from and to. `months` keeps it to those months. `fade` is how many seconds it takes to come and go. The same kind never follows itself when there is another.
- `dim` takes light away and `fog` thickens the air (both 0 to 1), in the colour `color`. `flash` (`every` seconds, `strength`) is lightning; it stays off for people who asked their system for less motion.
- `particles` is what falls or drifts: `shape` (`streak` or `dot`), `color`, `opacity`, `amount` (per tile), `size` and `length` in tiles, `fall` and `drift` (`[right, down]`) in tiles per second, `sway`, and `height` it falls from. With `fall` 0 it only drifts, for `life` seconds.
- Weather stays out of rooms, unless a `room` has `"open": true`. See "Outdoor places" above.
- `?weather=snow` in the page's address holds one kind, and `?daylight=night` the night, to see how they look.

## The 3D world

Add `"modes": ["2d", "3d"]` and a `world3d` block. Rooms, places and spots are the same as in 2D; only the drawing differs, and models take the place of sprites. Everything about it is in [3d.md](3d.md), next to this file. Read that only when you make the 3D mode.

## Sprites and motion

With `"renderer": "sprites"` each card shows the worker's pixel character in place of the emoji, with the name next to it; the activity line stays on full cards and in the tooltip of smaller ones. A walking character carries its name under it. States map to animations: working plays `work` with the prop, sleepy `sleep` with floating z, alert `alert` with the `!` bubble, done `done` (faded), and a new worker appears with a puff. Without motion the current state is always visible at once.

## The cast belongs to the theme

A theme is its characters as much as its rooms. Every part a worker wears comes from the theme: the class `parts`, the role `parts`, the theme's `body` and its `hair` list. Draw a new theme its own parts (see the `pixel-art` skill) and do not list another theme's parts unless you mean to share them. Fantasy stands on `body/base` and Space on `body/suit`, each with its own headgear, coats and props. They share most hair styles and face pieces on purpose.

Parts that are there for any theme that wants them:

- `hair/`: `short`, `long`, `spiky`, `bun`, `buzz`, `ponytail`, `curls`, `braids`, `bob`, `mohawk`, `afro`, `swept`, `wavy`, `pigtails`, `undercut`, `bald`. `"hair": []` in a class gives it no hair at all.
- `body/` as a whole outfit, for a class's `sprite.body`: `tunic`, `dress`, `plate`, `chain`, `apron`, `cloak`, `vest`, `uniform`, `padded` (a thick spacesuit), and `base` and `suit`. `robe` and `coat` go over a body instead, in `parts`.
- `face/`: `glasses`, `moustache`, `beard-short`, `freckles`, `scar`, `eye-patch`, `earrings`, `robot`, and the older `beard-long`, `beard-braid`, `scarf`, `goggles`, `visor`.
- `head/`: `circlet`, `crown`, `straw-hat`, `beanie` and `headphones` go with most settings.

### Variety

Without writing more classes, `variety` makes every worker a little different. A worker always gets the same, because it is picked by its id.

```json
"variety": {
  "height": [0.95, 1.05], "build": [0.95, 1.06],
  "parts": [
    { "chance": 0.5, "of": ["body/tunic", "body/dress"] },
    { "chance": 0.2, "of": ["face/moustache", "face/beard-short"] },
    { "chance": 0.35, "of": ["face/freckles", "face/glasses"] }
  ],
  "colors": { "C": ["#4f7bbf", "#5f9e58", "#b8524a"], "A": ["#8a5a32", "#d9b24a"] }
}
```

- `parts`: groups. With a `chance` from 0 to 1 (always, when left out) a worker gets one part of the group. Put things that do not go together, such as two beards, in one group.
- **What a class says wins.** A part is only added to a layer (the word before the `/`) where the class and the role have nothing. So a class with a beard gets no glasses, and one with a `body` keeps its outfit.
- `colors`: for each colour slot a list to pick from, for classes that do not set that colour. The shade is made from it. Left out, colours come from `sprites/palettes.json`.
- `height` and `build` (how broad): the least and the most, 1 is normal. Keep it within about 0.94 and 1.06; more than 0.9 to 1.1 is not possible. In 3D people get exactly that. In 2D they are whole pixels, so from 1.02 someone is one pixel taller and up to 0.98 one pixel shorter, someone with a very high hat stays as he is, and `build` does nothing.
- A class can have its own `sprite.variety`: its keys replace the theme's, and `false` turns it off. `"variety": { "parts": [] }` suits a robot, which needs no moustache; `"variety": { "height": [0.94, 0.97] }` suits dwarves.
- Keep the role `parts` and the main class's `body` fixed, so people see at once who is a session and who is a helper.

## What it costs: tell the user first

For a new theme this is step 1 of "Ask first", and again step 5 for what they chose. Before you add a 3D mode to a theme that exists, say in one sentence what that costs. For a small change to a theme, leave this out.

| Theme | Base | Lively | Rich | At API prices |
|---|---|---|---|---|
| A new look for a theme we have, no new art | not measured, well below the next line | the same | the same | under $1 |
| 2D with art that exists | about 80,000 | about 120,000 | about 180,000 | $1 to $3 |
| 2D with its own art | about 130,000 | about 200,000 | about 280,000 | $3 to $6 |
| Adding 3D to a 2D theme | about 130,000 | about 180,000 | about 250,000 | $3 to $6 |
| 2D and 3D with its own art | about 220,000 | about 320,000 | about 400,000, measured once; count on up to 700,000 with many rounds of changes, and about 1,000,000 or more when it needs things Tinyfolk cannot do yet | $4 to $16 |

- These are estimates for Opus 5.6, from December 2026. New tokens are input, output and cache writes together, the number Tinyfolk shows under a character. The dollars also count tokens read again from the cache. On a subscription nobody is billed this, but it counts toward the plan's limits.
- Each level includes the ones before it. How the cost splits over the levels is an estimate: it was measured only for a whole Rich theme. When you finish a layer, note what it used and correct this table.
- This table is the only place with these numbers. Other files point here, so change them only here.
- Count about 13,000 new tokens for each new hat, hair style, outfit or face piece that is drawn in both 2D and 3D. Classes that combine parts we have cost next to nothing, so mix first and draw second.
- Faces come for free: every theme has them. A pet in both modes, awake and asleep, is an estimated 10,000 to 15,000.
- The amount of new art and the 3D mode decide the cost, not the setting: the 3D models of Fantasy and Space are about the same size.
- Tools, effects, hand-overs and entrances are mostly a few lines of data. They fit in the ranges above; each new piece or tool drawn for them adds a little. This part is an estimate, not measured.
- Many rounds of changes, or a long conversation that was about other things first, make it cost more. A new session for a theme is cheaper.
- Measured with this guide, start to finish in one session: Islands, a Rich theme in 2D and 3D with its own art and four kinds of pets, 399,000 new tokens and $8.54, with Opus 5.5. The other numbers in that row and the two above it are scaled from it.
- Measured with this guide, at the highest detail and each including new abilities for every theme, with Opus 5.6: The Desk, 996,000 new tokens and $13.48. Haunted Manor, 1,313,000 and $15.63. Both builds were interrupted and picked up again, which adds to the count.
- Measured, for one round of improvements to a theme that was already Rich, in 2D and 3D: about 320,000 to 370,000 tokens each, for each of our five themes. This is what Claude Code reported for the agent that did it, which may count differently from Tinyfolk.
- Measured before, each including work on Tinyfolk itself: Space fleet in 2D with mostly existing art, 120,000 new tokens and $2.40. Space in 3D, 374,000 and $4.85. The detailed Fantasy in 3D, 405,000 and $7.91, with other features in the same stretch. 31 new parts in 2D and 3D and 15 classes, for Fantasy and Space together, 390,000 and about $5.

When the theme is done, say what it really used if you can see it, next to the estimate.

## Steps

Work in this order, in layers. Each step is checked before the next, because a mistake in the plan costs far more once the art is drawn. Steps 1 to 6 are the base: finish it, show it, and only then add the layers they chose. Do not put in effects, feelings or pets "while you are there": a layer on a layout that still changes is paid for twice.

1. **Ask, then decide what makes it different.** Go through the five steps of "Ask first" above. Then write down in a few lines: the place, what its rooms are, how people get from one to the next, what they wear, and what the outside looks like. A theme is not another theme in new colours. Space has no paths, no ground and no square rooms: ships of different shapes, small crew, spacesuits in between.
2. **Give every activity a room.** Every activity in `server/meta.json` should land somewhere sensible, even if several share a room. Write each station's `about` in plain words: what the agent is really doing when it stands there.
3. **Start from the starter.** `node scripts/new-theme.js <id> "<Name>"` makes the theme from [starter.json](starter.json), a small complete world with one of everything. Look up single fields in this guide, and single rooms in `themes/fantasy.json` (grid, paths, walls inside a room) or `themes/space.json` (outlines, no paths, travel outfits).
4. **Lay out the rooms with art that exists**, then run `node scripts/check-theme.js <id>`. It finds missing files, activities without a room, holes in an outline and spots nobody can reach. Take a picture (`node scripts/try-theme.js <id> --only world`) and get the layout right before you draw anything.
5. **Draw its own art** with the `pixel-art` skill: tiles first (they cover most of the screen), then bodies, headgear and tools, then furniture. Run `node sprites/check.js <the theme's folder>/sprites`.
6. **Finish the base.** At least 20 names, short and easy to tell apart. Colours with enough contrast for text. The starter comes with a few effects, some weather and feelings: for Base, take out what does not fit and leave it at that. If they want 3D, make the base in 3D now, once 2D is right: [3d.md](3d.md). Take pictures with `node scripts/try-theme.js <id>`, look at all of them and fix what you see.
7. **Show the base and stop for a moment.** Give them the pictures, say what it used so far and what the next layer adds and costs. Go on when they say so. If they chose Base, this is the end.
8. **Lively, one part at a time:** light and weather, then an effect for every activity, then moods, greetings and feelings. One good effect in every room says more than three in one. Check with `node scripts/try-theme.js <id> --only actions`, or `events` or `weather` for the part you made. Every part works in each mode the theme has. Show it before you go on.
9. **Rich, one part at a time:** more classes that combine parts you have, then new parts, then `variety`, pets, hand-overs, piles and faces of its own. Ask which of these they care about most and start there, so the tokens go to what they notice.
10. Say in your report what you checked and what you did not, and which level the theme has now, so they know what can still be added.

To take a theme that exists to the next level, start at step 8 or 9.

## Scripts for checking and pictures

These come with Tinyfolk. Use them, and do not write your own server, browser or screenshot scripts: that costs tokens and these know the page. If something is missing, add an option to the script.

| Script | What it does |
|---|---|
| `node scripts/new-theme.js <id> "<Name>"` | Starts a theme in the right folder. `--extends fantasy` builds on another one. |
| `node scripts/check-theme.js <id>` | Reads the theme: missing files, wrong names, spots nobody can reach, actions without a room or an effect. Takes a second, so run it after every change. |
| `node sprites/check.js <the theme's folder>/sprites` | Reads the drawings. |
| `node scripts/try-theme.js <id>` | Plays the theme with made-up workers, takes pictures and says what it saw for each action. |

`try-theme.js` starts a server and a browser of its own, stops both, and leaves the user's sessions and graphics card alone. It prints where its pictures are; look at them with Read:

- `<id>-2d-day.png` and `-night.png`: the whole world with a crowd.
- `<id>-2d-cast.png`: every class standing, walking, working, sitting, in bed, waiting, on its way between rooms and in the middle of its stunt. `--classes knight,wizard` takes only those.
- `<id>-2d-rooms.png`: every room up close with people at work in it. `--rooms library,kitchen` takes only those, and `--light day` or `night` chooses the light; `night` is the default.
- `<id>-2d-actions.png`: someone doing each action, at the moment its effect plays. `NOTHING` in the list means there was none.
- `<id>-2d-turns.png`: the bubble and the effect when a turn is done, failed or stopped.
- `<id>-2d-events.png`: work that goes well and that fails, a helper and a session coming in, the hand-over.
- `<id>-2d-weather.png`: every kind of weather.

Make it shorter with `--only world,rooms,cast,actions,turns,events,weather` and `--actions reading,web`; `--out <folder>` puts the pictures somewhere else, and `--size 1600x900` makes the pictures of the world larger. All of it takes about half a minute in 2D. **3D is slow**, because it is drawn without the graphics card: add `--mode 3d`, and do one part at a time with at most four actions, about a minute each.

- It needs Chrome, Edge or Chromium, or one from Playwright. `TINYFOLK_BROWSER` names another. Without any, ask the user to look at the page instead: pick the theme and turn on the demo in the settings.
- In the page's address, for a look of your own: `demo`, `mode=2d` or `3d`, `daylight=day` or `night`, `weather=<kind>`, `settings`.
- For the 2D art up close, `--only world --size 3000x1860` is quicker than all rooms. On a busy computer ask for one to four rooms at a time, and run one 3D job at once: two side by side ran out of time.
- Its pictures have no shadows. For those: `node scripts/measure-3d.js <id> --pictures <folder>`.
- Look at every picture yourself. A 3D picture once came out empty without an error.
- Emoji may show as boxes in this browser. That is not a mistake in the theme.
- Not in the pictures, so check it in the page: the list view, people resting, and someone on the way between two rooms.

## What made our themes better

Our own themes were each improved by looking at pictures as a critic, writing down the weakest things in order, and fixing only the top few. These gave the most for the least work, roughly in this order:

1. **Start with what is around the rooms.** It covers much of the screen, and an empty one makes everything look unfinished. One field did more than all new furniture: `world.scatter` (a forest), `world.clouds` (a nebula), `world.shore` (land with a coast, or a hill above the mist), and in 3D `world3d.around` (a wall with a window behind a desk).
2. **Calm the large surfaces.** Few lines, colours close together, joints hardly darker than the boards, no mark in the middle of a tile that repeats everywhere. People then stand out without a change to the people.
3. **Look at what repeats most.** A bright coin at every door was the loudest thing on The Desk; one new colour calmed the whole world.
4. **One place, not a row of coloured boxes.** Let rooms share a wall and roof material, tell them apart by their floor, and move them a tile or two off the grid. Paths from door to door (`world.shore.paths`) turned the loose rooms of Haunted Manor into an estate.
5. **Zones and one focal point per room.** Split a large empty floor with two or three flat floor pieces or `areas` before adding furniture, and give each room one thing that draws the eye.
6. **Pick one real thing as the ruler** and size the rest by it. One big mug says more than three small cups.
7. **Light the night in pools.** Look at the night picture for places without light and give each one lamp. When all of it is too dark, make the `day.night` colour lighter. Something pale behind dark land, such as mist, gives a night its silhouette.
8. **Take things away.** Loose clutter and random colours cost calm, and in 3D also speed.

Judge it from the world by day, the world by night and every room up close, before you design and again after. Broken shapes and hidden shelves do not show in the picture of the world.

## What went wrong before

- **Outside pieces under people's feet.** What stands in `world.furniture` lies flat under people, unless it says `"layer": "stand"`.
- **A robe or coat in place of the body.** `body/robe` as a class's `body` left people with only hair and a hem. The code now adds the body by itself, but clothing belongs in `parts`.
- **Something in front of a door.** `check-theme.js` calls it fine as long as people can get around it. Look at the tiles just inside every door yourself.
- **A sign over the best piece.** A room's name hangs at the top middle of its back wall, so keep that place free.
- **Outside things that sit elsewhere in 3D.** What lies below the floor, such as a planet, moves towards the front of the picture there and can end up behind a room. Check both modes.

- **Furniture between people and their spot.** A piece blocks all its tiles, so a spot behind it can be cut off. `check-theme.js` finds it.
- **Pieces with a direction.** An engine or a dish has a left and a right version. Look at each one in the picture: flames on the wrong side are easy to miss in the file.
- **Things outside that overlap** an engine flame, a sign or a neighbouring room. Keep two free tiles around rooms.
- **The world ends too soon.** If the outside should go on, set `endless`. If something big is outside, set `size` so it is not cut off.
- **Tools over the face.** Hold tools away from the head and tilt long ones. Check them while working, not only standing.
- **Too much wall, too little floor.** At normal zoom a person is 16 pixels, so a room needs space for signs, names and bubbles above the heads.
- **A crowd in one room.** The room people rest in fills up most. Give it the most spots.
- **Names from one theme in shared places.** Text and rules in the code must fit every theme.

## Keeping it cheap

- Read what you need, not whole files: `themes/*.json` and `models/*.json` are long. Use `grep -n` or a line of `node -e` to print one room or one model.
- Write a file in one go and change it with small edits. Let the two check scripts find mistakes before you spend a picture on them.
- Take small pictures (about 900 pixels wide) and look at one that answers several questions, such as a night with a crowd.

## Good themes

- A person who has never seen the theme can guess what a worker is doing from its station and verb.
- Verbs are short (one to three words) and fit the setting without being cryptic.
- It looks like its own place at first sight, also as a small picture: other shapes, other ground, other people.
- No emoji outside the theme file: emoji are theme data.
