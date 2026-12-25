# The fields of a theme

What every field does, with examples. [SKILL.md](SKILL.md) tells how to make a theme. This file is long: print the part you need with `sed -n '/^## Pets/,/^## /p' .claude/skills/new-theme/fields.md`, and for a whole new theme read it from the top once the questions are answered.

| Part | Fields |
|---|---|
| The fields | All of them in one table, with where to read more |
| Crowds | `crowd` |
| The world | `world`, rooms, `gate`, `moods`, `life`, `tally`, outdoor places, outlines, `scatter`, `clouds`, `shore`, whole objects as places, `travel`, resting places |
| Tools, effects and entrances | `tools`, `effects`, `reacts`, `handover`, `arrive`, `depart`, `swap` |
| Pets | `pets` |
| Day, night and weather | `day`, `weather` |
| The cast belongs to the theme | Shared parts, `variety` |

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
| `classes` | Keyed by `main`, a subagent type, or `default`. Each has `title` (may use `{type}`), `icon`, and optionally `sprite`: `{ "parts": ["head/helmet", "back/cape"], "colors": { "C": "#6f7f99" }, "prop": "sword" }` (parts and colours: see the `pixel-art` skill; `prop` is held while working). A key may hold a list of classes instead of one; the worker id picks one, so a worker keeps its look (Castle does this for `general-purpose` and `default`). |
| `body` | The base body every class in the theme stands on, such as `"body/suit"` (default `body/base`). A class may set its own `sprite.body`. |
| `hair` | The hair styles workers of this theme get, such as `["hair/buzz", "hair/curls"]`; a class may set its own `sprite.hair`. Leave it out and workers pick from every hair part, including other themes' styles, so a theme with sprites should always list its own. |
| `creatures` | Heads of animals, robots and things in place of a person's, such as `["creature/fox", "creature/owl", "person"]`. Everyone gets one of the list and keeps it; a class may set its own `sprite.creatures`. See "Creatures". |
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
| `ui` | How the page around the world feels: `{ "font": "sans", "headings": "serif", "corners": 7 }`. The fonts are `sans`, `rounded`, `serif`, `narrow` and `mono`; `headings` is for titles and names, and follows `font` when left out. `corners` is 0 (square) to 16 (round) pixels, normally 8. `closeUp` (`"#2b3a4a"`) is the colour behind the close-up of a character someone follows, in 2D and 3D; pick one the characters stand out against. Castle has serif titles, Starships narrow letters and nearly square corners. |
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

With a `world` block each station becomes a room. Rooms sit on a grid by the station's `x` and `y`; each grid cell is `world.cell` tiles (default `[10, 8]`) and the room is centred in it. `world.colWidths` and `world.rowHeights` give single grid columns or rows another size in tiles, one entry per column or row from the left or top (a missing entry keeps the cell size): Castle uses `"rowHeights": [9, 13, 9]` for a lower middle row, so its two-cell rooms are wide rather than square. A room can cover several cells with `room.span` (`[cols, rows]`, one cell by default). The page adds doors and a corridor between each room and its nearest rooms to the right and below whose cells line up with it, so a room that spans two cells can get a door from each room next to it. Workers walk along floors, doors and corridors to a spot in their room.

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

- `span` is how many grid cells the room covers, `[2, 1]` for two cells side by side. Busy rooms (the War table and the Tavern in Castle) get more cells, so their crowds fit without growing.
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
- `tile` is the tile for the opening (`world.door` when left out). Castle's `gateway` is drawn for a wall that runs left to right, so it suits `top` and `bottom`.

In the world, a worker that starts something new shows a bubble with its activity line for `bubble.ms`; needs-you keeps its bubble until handled; sleepy workers show the floating z. Labels never cover each other. In order of importance (needs-you, the worker the view follows, room signs, session names, summaries and results, helper names, activity) each takes its place; one that does not fit moves a little, then shrinks (a name to a dot in the project colour, a sign or bubble to its emoji), then waits until there is room. So give every station an `emoji`: from far away it may be all there is of the sign. Zooming in brings everything back in full. Hovering a worker freezes it and shows its card (name, class, session title, parent, project, activity, time at it); it walks on `hover.linger` ms after the mouse leaves. A room's sign carries the info button. The zoom buttons zoom the world and dragging pans it.

**How much there can be:** a world is at most 400 tiles wide and high, with at most 100 rooms and 100 kinds in `scatter`. A `shore` has at most 400 places in `land` and 100 lines of 100 points in `paths`. `traffic` has at most 100 kinds, each with 100 routes of 100 points and 40 in `behind`. The rest is left out.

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
- `color` also colours the edge; `border` changes only the edge. `bg` and `text` replace those of `bubble`. Keep `bg` close to the normal bubble, so the words stay easy to read. A theme with light words on dark bubbles needs a dark `bg` for every mood; `check-theme.js` says when words can hardly be read.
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
- `feelings`: `when` is one or more of `works` and `fails` (one command or tool), `done`, `failed` and `stopped` (the whole turn), `refreshed` (the context was just compacted), or something that goes on: `working`, `resting`, `waiting`. Those that go on come back as often as `every` says. `activity` and `pose` narrow it down, `chance` leaves some out, `hop` is a jump for joy in tiles, `effect` a name in `effects`. `act` is a stunt with the whole body, see "Stunts" below. A class can have `feelings` of its own next to its `sprite`; for what they are about (`when`), they come in place of the ones here.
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
- Castle has a hedge, a wooden fence and a low stone wall. In 3D each needs one model for `along`; see [3d.md](3d.md).

A `room` may have `areas` (`[{ "x", "y", "w", "h", "floor" }]`), pieces of floor with their own tile, and `walls` (`[{ "x", "y", "w", "h", "wall" }]`), low walls inside the room. Both count from the room's top left floor tile. Leave a gap in a wall to walk through, and keep the tiles in front of doors free.

### Rooms with their own outline

Rooms do not have to be rectangles in a grid. Starships uses this for its ships.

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

`scatter` is a list such as `[{ "id": "flower", "chance": 0.07 }, { "id": "pine", "chance": 0.07, "beyond": 3 }]`. `id` is a piece in `sprites/furniture/`, with a model under the same id for 3D, and everything stands in the same place in both modes. `chance` is per tile, and the first in the list that comes up wins. `beyond` keeps a piece that many tiles past the edge of the map: 3 or more for trees, so they never stand in front of a room. In 2D a piece stands with the middle of its bottom on its tile, may be any size in pixels, shows its first frame only, and people never walk behind it. What only 3D needs goes in `world3d.scatter`. Castle has a forest made of this.

`world.clouds` puts soft clouds of colour in the dark behind the rooms, for a place that floats in space, deep water or mist. They are made from these numbers, so nothing has to be drawn:

```json
"clouds": { "colors": ["#0f7686", "#1d48b4", "#6a2fa6", "#b43a6e"], "size": 30, "amount": 0.58, "strength": 0.62, "seed": 2 }
```

- `colors` go over into each other in this order, so put colours that mix well next to each other. They are added as light, so choose dark ones over a dark outside. A light outside, such as sand, only gets lighter.
- `size` is how large a cloud is in tiles (28), `amount` how much of the dark they cover (0 to 1, 0.5) and `strength` how bright they are (0 to 1, 0.5). Another `seed` gives other clouds: try a few until they frame the rooms.
- In 2D they lie over the `outside` tiles. In 3D they show with `"ground": false`, far behind the stars. The switch **Clouds of colour** turns them off.

`world.shore` puts every room on an irregular piece of ground with a coast, with water that gets deeper around it: islands, a clearing in the snow, mud around a house. It is made from these numbers, so nothing has to be drawn, and it costs next to nothing to draw. Deep Sea is made of it:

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

A place can also be one big thing that people walk on: an open book, a keyboard, a raft. Toy Desk is made of these.

```json
"world": { "edges": { "bare": { "along": "nothing", "ground": "desk-wood", "door": "desk-wood" } } }
"room": { "at": [0, 10], "open": true, "edge": "bare", "rise": 0.5, "floor": "desk-wood", "door": "desk-wood",
  "plan": ["#####", "#...D", "#...#", "#####"], "furniture": [{ "id": "big-book", "x": -1, "y": -1 }] }
```

- The object is one piece of furniture with `"layer": "floor"`, as large as the whole plan and first in the list, so everything else is drawn on top. Pieces on the floor may start up to 9 tiles outside the room.
- The edge uses a piece that is fully see-through (`nothing` here, a drawing without pixels and a model without shapes), and the floor is the tile of the outside. So nobody walks through the border, and only the object shows.
- `rise` is how high people stand there in 3D, 0 to 3 tiles. A door is a step of half that height. 2D has no height, so the drawing has to show it.
- `world.furniture` with `"layer": "stand"` stands between the places: people walk behind it and around its `base`.

### Paths of your own

Rooms with a place of their own (`at`) are not linked by paths. Either let people cross the open (`world.travel.free`), or lay the paths yourself with `world.paths`: `[{ "x": 26, "y": 9, "w": 2 }, { "x": 33, "y": 13, "h": 5 }]`, each from its top left tile, `w` and `h` 1 when left out, in the tile of `world.corridor`. Let them end at a door (`D` in the plan) on both sides. This is how the carriages of a train are joined by gangways, or houses in a tree by rope bridges.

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

### Clothes of a room

`wear` in a `room` changes everyone for as long as they are in it: hard hats in a workshop, lab coats, white and blue in a freezer. It has the same `off`, `on`, `colors` and `body` as above, and what they wear in bed or at the table there comes on top.

```json
"room": { "at": [50, 5], "floor": "food-frost", "wear": { "shades": ["#16324a", "#5a9cc8", "#e6f6ff"] } }
```

`shades` redraws them in a few colours only, from dark to light, whatever they wear: `["#1c1a18", "#f6f0e0"]` is ink on paper, three browns an old photo. It works in every `wear`, also for travelling and resting. Leave enough between the darkest and the lightest, or faces get lost. In the `sprite` of a class it counts everywhere: a marble or bronze statue made of ordinary clothes, hair and skin.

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
| `turns` | Furniture in that room that looks like another piece for as long as the effect lasts: `{ "sea-maw": "sea-maw-shut" }`, for a mouth that snaps shut or a lamp that goes red. Several pieces can change at once. Draw both in the same size and place, and set `seconds`. With `"result": "failed"` in the reaction it shows that a test failed. |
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

## Traffic and a moving landscape

Large things that go around by themselves. Nobody rides in them and nobody bumps into them: they are part of the view.

### Traffic

`traffic` holds things that follow a route: a plane that lands, a whale, a tram, suitcases on a belt.

```json
"traffic": {
  "whale": { "label": "A whale", "piece": "sea-whale", "route": [[-34, 20, 5], [50, 24, 8], [106, 34, 5]], "speed": 2.6, "every": [60, 150], "bob": 0.4 },
  "plane": { "piece": "plane", "speed": 9, "every": [40, 90], "route": [[-40, 50, 12], { "at": [0, 50, 0], "speed": 7 }, { "at": [30, 50], "wait": 12 }, { "at": [34, 58], "speed": 2 }, [110, 58, 14]] },
  "belt": { "piece": ["case-red", "case-blue"], "loop": true, "count": 8, "speed": 0.8, "route": [[4, 4], [12, 4], [12, 7], [4, 7]] }
}
```

- `piece` is furniture art; with a list, everyone takes the next one. `route` is a list of places in tiles from the top left of the world: `[x, y]`, `[x, y, height]`, or `{ "at": [x, y, height], "wait": seconds, "speed": tiles a second }`. Between two places with another speed it speeds up or slows down evenly, and it brakes for a `wait`. Start and end outside the view: it comes into being there.
- `speed` (4) is in tiles a second. `every` (`[20, 60]`) is how many seconds pass between two of them, `first` how many before the first one, and `count` (1) how many can be on their way at once. With `"loop": true` the route closes, and `count` of them go round forever, evenly spread.
- **So that no two are the same**, all of it optional:
  - Any number of a place can be a range: `[[-34, -30], [4, 50], [5, 8]]` starts somewhere along the left side, at a height between 5 and 8. A `wait` can be a range too.
  - `routes` instead of `route` is a list to pick from: routes, or `{ "route": [...], "chance": 3, "speed": 9 }` with how likely it is next to the others (1), and any field that is different on that one.
  - `"smooth": true` makes one flowing line through the places instead of straight parts with corners. `wander` does that too and pulls the line aside along the way, by up to so many tiles.
  - `back` is the chance, from 0 to 1, that it goes the other way round. `speed` and `size` can be `[from, to]`. With `"mix": true` each one takes any piece of the list, instead of the next.
  - Everything is decided again for each one that sets off. A loop decides once. Every page picks for itself, so two screens show different ones.
- `behind` makes a train: `[{ "piece": "wagon", "by": 4 }]`, each `by` tiles behind the front, along the same route. One that is the same `piece` as the front uses its `poses` too, each starting at another moment, so nobody runs or flaps in step.
- **A pack or a flock** instead of a train: `"stray": 1.2` lets the ones that follow leave the line by up to so many tiles, left and right in turn, and drift a little nearer and further. It goes on the whole or on one of `behind`. With a `chance` from 0 to 1, one of `behind` only comes along now and then, decided for each journey: `"stray": 0.8, "behind": [{ "piece": "crow", "by": 1.2, "chance": 0.3 }, { "piece": "crow", "by": 2, "chance": 0.3 }]` is mostly one crow, sometimes two and rarely three. For different kinds of birds, give each kind its own entry in `traffic`.
- `size`, `bob` (how far it floats up and down) and `beat` (220, milliseconds a frame, when the art has more than one; at least 50, and about 150 for a small bird to 550 for a dragon). For wings that flap in 3D too, make a piece for each pose and list them: `"poses": ["goose", "goose-up"]` shows them in turn, one every `beat`. Repeat one to hold it: `["hawk-up", "hawk", "hawk", "hawk", "hawk"]` glides between two beats.
- **The art drives to the right in 2D**, and is mirrored to the left. `views: { "up": "...", "down": "..." }` gives it other art for going up and down. In 3D the model turns by itself: make it with its front towards +z. `node scripts/draw-models.js plane=8x4@90` draws the 2D art from the side of such a model. `low` moves large 2D art down, in tiles, when its middle should be on the route instead of its foot.
- In 2D it gets a shadow on the ground when it is in the air; `"shadow": false` leaves it out, for smoke. Its lamps give no light around them, but what glows in the model glows.

### A landscape that slides past

`world.passing` moves the land instead of the rooms, so a train, a ship or a caravan travels while everyone in it can work.

```json
"passing": {
  "speed": 6, "toward": "left", "ground": true, "scenes": ["woods", "village"], "stretch": 400,
  "lines": [
    { "pieces": ["sleeper"], "at": 12, "gap": 1, "loose": 0, "layer": "floor" },
    { "pieces": ["pine", "oak"], "at": [-14, -4], "gap": 3, "scene": "woods", "size": [0.8, 1.3] },
    { "pieces": ["hill"], "at": [-34, -26], "gap": 18, "pace": 0.4 }
  ]
}
```

- `speed` (5) in tiles a second, and `toward` `left`, `right`, `up` or `down`: the way the land goes, so the other way from where they travel. `"ground": true` moves the outside tiles too, and needs `"endless": true`. Pieces in `world.furniture` and `world.scatter` stand still, so keep those for what travels along.
- A line is an endless row of things: `pieces` to pick from, `at` how far across the way (a row, or a column with `up` and `down`; `[from, to]` spreads them), one every `gap` tiles, `loose` (0.8) from 0 for exactly even to 1 for messy, and `chance` that a place is taken.
- `pace` (1) is slower for what is far away: 0.4 for hills, 0.1 for mountains. `size` and `up` (height) can be `[from, to]`, and `"turns": true` turns each one its own way. `"layer": "floor"` lies under the rooms, such as rails.
- `scenes` lets the land change: each scene lasts `stretch` (300) tiles, and a line with `scene` only shows in that one. Lines without it are always there.
- `reach` (40) is how many tiles past the map things come into being. At most 400 things are shown at once, so give small ones a wider `gap`.

Both have a switch in the settings, and stand still or stay away for people who asked their computer for less movement.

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

## Sprites and motion

With `"renderer": "sprites"` each card shows the worker's pixel character in place of the emoji, with the name next to it; the activity line stays on full cards and in the tooltip of smaller ones. A walking character carries its name under it. States map to animations: working plays `work` with the prop, sleepy `sleep` with floating z, alert `alert` with the `!` bubble, done `done` (faded), and a new worker appears with a puff. Without motion the current state is always visible at once.

## The cast belongs to the theme

A theme is its characters as much as its rooms. Every part a worker wears comes from the theme: the class `parts`, the role `parts`, the theme's `body` its `hair` list and its `creatures`. Draw a new theme its own parts (see the `pixel-art` skill) and do not list another theme's parts unless you mean to share them. Castle stands on `body/base` and Starships on `body/suit`, each with its own headgear, coats and props. They share most hair styles and face pieces on purpose.

Parts that are there for any theme that wants them:

- `hair/`: `short`, `long`, `spiky`, `bun`, `buzz`, `ponytail`, `curls`, `braids`, `bob`, `mohawk`, `afro`, `swept`, `wavy`, `pigtails`, `undercut`, `bald`. `"hair": []` in a class gives it no hair at all.
- `body/` as a whole outfit, for a class's `sprite.body`: `tunic`, `dress`, `plate`, `chain`, `apron`, `cloak`, `vest`, `uniform`, `padded` (a thick spacesuit), and `base` and `suit`. `robe` and `coat` go over a body instead, in `parts`. For fun and for the weather: `hawaii`, `stripes`, `sailor`, `raincoat`, `poncho`, `kimono`, `armour`, `party`.
- `face/`: `glasses`, `moustache`, `beard-short`, `freckles`, `scar`, `eye-patch`, `earrings`, `robot`, and the older `beard-long`, `beard-braid`, `scarf`, `goggles`, `visor`.
- `head/`: `circlet`, `crown`, `straw-hat`, `beanie` and `headphones` go with most settings, and so do `chef`, `party`, `sombrero`, `propeller`, `ushanka` and `fez`.

### Creatures

People are the default, not the rule. A creature is a head that takes the place of a person's and goes with every outfit, hat and pair of glasses, so ten heads and ten classes make a hundred characters. Its fur colour is also the colour of the hands, and each head has a few coats of its own.

```json
"creatures": ["creature/penguin", "creature/duck", "creature/owl", "person"],
"classes": { "main": [{ "title": "Captain", "sprite": { "parts": ["body/uniform", "head/peaked-cap"], "creatures": ["creature/penguin"] } }] }
```

- The list works as `hair` does: one is picked by the worker's id, the class's own list wins over the theme's, and `[]` or `"person"` gives a person. Name one twice to see it more often.
- There are woodland animals (`fox`, `badger`, `rabbit`, `mouse`, `cat`, `bear`, `hedgehog`, `frog`), birds (`penguin`, `duck`, `pelican`, `flamingo`, `owl`, `parrot`, `chicken`, `toucan`, `raven`), beasts (`wolf`, `goat`, `boar`, `minotaur`, `lizard`, `goblin`, `drowner`, `skull`), aliens (`grey`, `cyclops`, `squid`, `snail`, `bug`), machines (`tv`, `lens`, `neko`), museum pieces (`trex`, `jackal`, `mummy`, `vase`) and toys (`mannequin`, `dice`, `windup`, `sock`).
- **Give a world one kind**, not all of them: birds at an airport, woodland animals on a train. That is what people remember of it.
- A creature gets no hair, and no part that only suits a person's face, such as a beard or freckles (`"person": true` in the part's file).
- Colours a class sets for `S` or `H` win over the coat: that and `shades` make a bronze cat or a marble owl.
- A creature that is not built like a person, such as a jellyfish or an egg, is a `body` of its own. Classes with one need no `creatures`.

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
