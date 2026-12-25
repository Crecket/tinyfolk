---
name: new-theme
description: "Create or change a tinyfolk theme (themes/*.json): names, classes, stations, activity verbs, colours and sprite choices. Use when asked for a new setting such as an office, a factory or a space station, or to change how an existing theme looks."
---

# Making a tinyfolk theme

A theme is one JSON file, with art of its own next to it if it has any. It decides only how workers look. What a worker is doing comes from the server as neutral metadata (see `server/meta.json`), and the theme maps that metadata onto a setting. The server reloads themes while it runs, so save the file and the page updates.

Never add code for a theme. If a theme needs something the format cannot express, that is a format change for everyone: describe it in an issue.

## The three files

- **This one:** the questions, what it costs, the order of work, what makes a theme good and what went wrong before.
- **[fields.md](fields.md):** what every field does. Print only the part you need, except for a whole new theme.
- **[3d.md](3d.md):** light, ground, surroundings and models for 3D. Read it only when you make that mode.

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

1. **A new look for a theme that exists**, such as Castle, Starships or Toy Desk: other names, colours and small changes. By far the cheapest.
2. **2D with art that exists:** a new world and layout, with furniture and people Tinyfolk already has.
3. **2D with its own art:** it looks like its own place.
4. **2D and 3D with its own art:** the most work and the most tokens. They can also start with 2D and add 3D later.

If they want only 3D, that is possible too: it costs about the same as both, because the rooms are worked out in 2D first.

Then the level of detail. Skip this for a new look. Suggest **Lively**, and give the tokens of each for the kind they picked. Say that starting small loses nothing:

1. **Base:** the whole world works. Rooms, furniture, people with their clothes and tools, names, words and colours, a place to rest and an entrance. No effects, weather, feelings or pets.
2. **Lively:** the base, then day and night, one kind of weather, an effect for every kind of work, coloured bubbles for done and failed, greetings and simple feelings.
3. **Rich:** all of that, then many more kinds of people with small differences, pets, more weather, things that pile up or fly off, hand-overs with items of their own, special faces and signs. This is what Castle and Starships have.

A level is a starting point, not a fence: if they want the base with only a cat, they get the base with a cat.

### Step 3. What should it be about?

Offer a few very different ideas that suit the kind they picked, and let them type their own. Make at least one of them a game, film, series or book whose world would work well, and say that they can name a favourite: a world people already know gives you its places, clothes, creatures, colours and weather at once. Our Witcher and Cyberpunk started that way.

**Tell them when their pick may not work well**, before anything is made. What counts is the world, not how good or famous it is. A pick is strong when you can say yes to most of these:

- Can you name six or more different places in it, each suited to a kind of work?
- Would someone know it from its colours, light and shapes, without a name or a face?
- Does it have its own clothes, creatures, tools or vehicles?
- Is there something large or strange to put in the middle or around it?

| | Such as | Why |
|---|---|---|
| Strong | The Witcher, Cyberpunk, Zelda, Star Wars, Harry Potter, Dune, Spirited Away | Many places, creatures and clothes that nobody confuses with another world |
| Weak | A courtroom drama, a romantic comedy, a football game, a puzzle game such as Tetris | Ordinary rooms and ordinary clothes, or no places at all: it ends up as an office with other names |

With a weak pick, say so in a sentence or two and why, and offer a way to save it: the one thing in it that does stand out made large (the ship of Titanic, the hotel of The Shining), its time and city laid on thick, or a stronger world with the same mood. If they still want it, make it, and lean on that one thing. When you do not know the game or film well, say that and ask for three places and three kinds of people from it, instead of guessing.

Take the feel of it, not its material: draw everything yourself, and make kinds of people ("a monster hunter with two swords") instead of copies of its characters, logos or pictures.

For a new look, ask which of our themes to start from and what should change, then go to step 5.

### Step 4. The details

Ask only the rows of their level and the levels before it: four or five questions for Base, not more than three rounds for Rich. Leave the rest out without a word; they can ask for it later. Fit the options to their idea.

| Level | Ask | What is possible |
|---|---|---|
| Base | How are the rooms connected? | Rooms in a grid with doors and paths between them, or separate places that people cross the open to reach, such as ships or islands. Rooms can be rectangles or have any outline. |
| Base | Which places are outdoors? | Any of them: a yard, a garden, a landing pad. They get a fence, hedge, low wall or whatever fits in place of walls, ground in place of a floor, and the weather reaches them. |
| Base | What real place is it part of? | The room around a table top, the garden around a pond, the city around a roof. Suggest one and name three things that would stand there. See "A real place around it". |
| Base | What is outside, between the rooms? | Any ground, water, sky or stars, ending at an edge or going on. People can walk or float there, and change clothes on the way: a spacesuit, a rain cloak. |
| Base | Who lives there? | People, or something else: animals in clothes, aliens, robots, toys, living food, statues. Suggest a kind that fits the place and is fun, before people. Then their kinds, their clothes, headgear and tools, and how the main agents differ from their helpers: bigger, a cape, a glow. |
| Rich | How much do people of one kind differ? | Everyone can get small differences that stay with them: glasses, a beard, freckles, earrings, other clothes and colours, a little taller or broader. Or everybody of one kind looks the same, such as robots or soldiers. |
| Base | Which rooms, and is there one they really want? | Suggest a list from their idea that covers every activity, and let them change it. |
| Rich | Are the places rooms, or big things people walk on? | Rooms with walls, or objects such as an open book, a keyboard or a raft, seen by people who are very small. |
| Rich | Do people change to fit the room they are in? | Hard hats in the workshop, lab coats, blue with cold in a freezer, or drawn in ink inside an ink painting. Or they always look the same. |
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
| Rich | Does something large come by? | A plane that lands, a tram, a whale, suitcases on a belt: along any route, now and then or all the time. Or the whole place travels and the land slides past, such as a train or a caravan. Or nothing. |
| Rich | Are there pets? | Small animals, robots or spirits that stroll about, nap and visit people who rest. Which kinds, how many, where they live and how bold they are. Or none. |
| Rich | What does a helper hand over when it is done? | Any item, also another one per kind of person: a scroll, a data chip, a potion. Or nothing. |
| Rich | Does something funny happen to them when work fails? | Someone falls to pieces and gets back together, loses their head, melts to a puddle or spins round. All of them, or only the kinds it suits, such as robots or skeletons. Or nothing. |
| Rich | Does finished work leave a mark in the world? | Things light up or change one by one as tasks get done: pumpkins, lanterns, flowers, flags. Or nothing. |
| Base | The page around it? | Colours, dark or light, the style of the letters, round or square corners. |

### Step 5. Sum up and start

Sum up the theme in a few lines: the kind, the level, what is in each layer and the expected cost of it all, and ask whether to start. Begin only on their yes; until then they can still change anything.

### What a theme cannot do yet

Sounds, rooms on top of each other, rooms that move (the land can slide past them instead, see "A landscape that slides past" in [fields.md](fields.md)), and vehicles that people get into and out of. Furniture can move in place, such as a fire or a turning wheel, and an effect can let something fly off when work happens. If they ask for one of these, say so, and offer the nearest thing that works. Never promise it or build it into Tinyfolk's code.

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
  preview.jpg
```

- **Never put someone's own theme or art in `themes/`, `sprites/` or `models/`.** An update would clash with it. Do not edit Tinyfolk's own files for it either.
- In `theme.json` use the plain names, such as `"id": "anvil"`. A file in the theme's folder comes before ours of the same name, only in this theme. Everything else in Tinyfolk can be used too. There is no list of parts to keep up to date.
- The two model files look like the ones in `models/`, with only the theme's own pieces: `{ "anchor": { "shapes": [...] } }` for furniture and `{ "parts": { "head/tricorn": { "head": [...] } } }` for people. A piece drawn anew needs its own model as well, or 3D shows its picture.
- **A small change to a theme we have**, such as other names or colours: add `--extends fantasy`. The file then holds only what is different, and improvements to Castle keep coming in. Objects are merged key by key, lists are replaced, and `null` takes something out: `"weather": null`.
- `preview.jpg` is the picture in the window where people choose a theme, 480 by 244 pixels. Make it last, with `node scripts/site-picture.js <id>`: that needs a 3D mode. Without the file the window shows three of the theme's characters in front of its colours.
- **Limits**, so that a theme from a stranger cannot freeze a computer: `theme.json` at most 2 MB and any other file 8 MB, a list 1000 entries, a text 2000 characters, 40 levels deep, a picture 1024 pixels wide and high, no links. What is more is left out, and the server log and `check-theme.js` say so. To check a theme of someone else there is the `review-theme` skill.
- `format` is the version of this format, 1 now. Leave it as the script wrote it.
- The page reloads by itself when a file changes. Pick the theme in the settings on the page.

**When it is done**, tell them in plain words where the folder is, that it is the only copy, and offer to make a backup. A copy or zip in a place they choose is enough. Only when they already use git or GitHub, offer that instead, do the work for them, and ask before anything goes online.

**A theme that ships with Tinyfolk**, only when you work on Tinyfolk itself: `themes/<id>.json`, with its art in `sprites/` and `models/`.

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
- Count about 7,000 new tokens for each new head, hat, outfit or face piece in both 2D and 3D when many are made together with one script, and about 13,000 when they are made in small groups. Classes that combine parts we have cost next to nothing, so mix first and draw second: 41 creature heads go with every outfit.
- Faces come for free: every theme has them. A pet in both modes, awake and asleep, is an estimated 10,000 to 15,000.
- The amount of new art and the 3D mode decide the cost, not the setting.
- A real place around the rooms, on all sides and in both modes, is an estimated 30,000 to 60,000 on top of a theme that has little around it. Not measured.
- Tools, effects, hand-overs and entrances are mostly a few lines of data and fit in the ranges above. This is an estimate too.
- Many rounds of changes, or a long conversation that was about other things first, make it cost more. A new session for a theme is cheaper.

What was really measured, in new tokens. The last three rows of the table above are scaled from Islands, a theme that Deep Sea has replaced:

| What | Tokens | At API prices |
|---|---|---|
| Islands, Rich, 2D and 3D, own art and four kinds of pets, in one session (Opus 5.5) | 399,000 | $8.54 |
| Toy Desk, the highest detail, with new abilities for every theme, interrupted and picked up again | 996,000 | $13.48 |
| Haunted Manor, the same | 1,313,000 | $15.63 |
| One round of improvements to a Rich theme, as Claude Code counts it, which may differ from Tinyfolk | 320,000 to 370,000 | not measured |
| 31 new parts in 2D and 3D and 15 classes | 390,000 | about $5 |
| 41 creature heads, 8 outfits and 6 hats in 2D and 3D, the code for them and new casts for ten themes (Opus 5.6) | 404,000 | not measured |
| A look at all eleven themes after that: lighter 3D, big things around Fridge, tests and guides | about 200,000 | not measured |
| A redesign of all eleven themes in 2D and 3D, by seven agents with one to three themes each (Opus 5.6), as Claude Code counts it | 260,000 to 340,000 for an agent with one theme, 75,000 to 120,000 a theme for one with two or three | not measured |

When the theme is done, say what it really used if you can see it, next to the estimate.

## Steps

Work in this order, in layers. Each step is checked before the next, because a mistake in the plan costs far more once the art is drawn. Steps 1 to 6 are the base: finish it, show it, and only then add the layers they chose. Do not put in effects, feelings or pets "while you are there": a layer on a layout that still changes is paid for twice.

1. **Ask, then decide what makes it different.** Go through the five steps of "Ask first" above. Then write down in a few lines: the place, what its rooms are, how people get from one to the next, what they wear, and what real place it is part of ("A real place around it" below). A theme is not another theme in new colours. Starships has no paths, no ground and no square rooms: ships of different shapes, small crew, spacesuits in between.
2. **Give every activity a room.** Every activity in `server/meta.json` should land somewhere sensible, even if several share a room. Write each station's `about` in plain words: what the agent is really doing when it stands there.
3. **Start from the starter.** `node scripts/new-theme.js <id> "<Name>"` makes the theme from [starter.json](starter.json), a small complete world with one of everything. Look up single fields in [fields.md](fields.md), and single rooms in `themes/fantasy.json` (grid, paths, walls inside a room) or `themes/space.json` (outlines, no paths, travel outfits).
4. **Lay out the rooms with art that exists**, then run `node scripts/check-theme.js <id>`. It finds missing files, activities without a room, holes in an outline and spots nobody can reach. Take a picture (`node scripts/try-theme.js <id> --only world`) and get the layout right before you draw anything.
5. **Draw its own art** with the `pixel-art` skill: tiles first (they cover most of the screen), then bodies, headgear and tools, then furniture. Run `node sprites/check.js <the theme's folder>/sprites`.
6. **Finish the base.** At least 20 names, short and easy to tell apart. Colours with enough contrast for text. The starter comes with a few effects, some weather and feelings: for Base, take out what does not fit and leave it at that. If they want 3D, make the base in 3D now, once 2D is right: [3d.md](3d.md). Take pictures with `node scripts/try-theme.js <id>`, look at all of them and fix what you see. In 3D, `--only sides` shows whether there is something to see from every side.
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
| `node scripts/draw-models.js --theme <id> --preview <file.png> anvil=1x1 tower=2x3` | Draws the 2D pictures of furniture from the 3D models, with the size in tiles (`--folder <the theme's folder>` for someone's own theme). For a theme with both modes: make the models first, and nothing has to be drawn by hand but people, pets and tiles. Look at the preview: a tall piece needs its foot low in the model, about half a tile to the front for each extra row. |
| `node scripts/site-picture.js <id>` | Takes the picture for the window where people choose a theme, in 3D. `--light night` and `--closer 1.1` where that suits it. |
| `node scripts/try-theme.js <id>` | Plays the theme with made-up workers, takes pictures and says what it saw for each action. |

`try-theme.js` starts a server and a browser of its own, stops both, and leaves the user's sessions and graphics card alone. It prints where its pictures are; look at them with Read:

- `<id>-2d-day.png` and `-night.png`: the whole world with a crowd.
- `<id>-2d-sides.png`: what is around the world. In 3D from all four sides, as far away as people can go; in 2D zoomed all the way out. In 3D you have to ask for it with `--only sides`.
- `<id>-2d-moving.png`: what follows a route, at four moments on its way, and the landscape that slides past. Ask for it with `--only moving`.
- `<id>-2d-passers.png`: everything of `traffic` up close, with all that may come along, at two moments a beat apart, so you see wings and legs move. Ask for it with `--only passers`.
- `<id>-2d-cast.png`: every class standing, walking, working, sitting, in bed, waiting, on its way between rooms and in the middle of its stunt. `--classes knight,wizard` takes only those.
- `<id>-2d-rooms.png`: every room up close with people at work in it. `--rooms library,kitchen` takes only those, and `--light day` or `night` chooses the light; `night` is the default.
- `<id>-2d-actions.png`: someone doing each action, at the moment its effect plays. `NOTHING` in the list means there was none.
- `<id>-2d-turns.png`: the bubble and the effect when a turn is done, failed or stopped.
- `<id>-2d-events.png`: work that goes well and that fails, a helper and a session coming in, the hand-over.
- `<id>-2d-weather.png`: every kind of weather.

Make it shorter with `--only world,sides,rooms,cast,actions,turns,events,weather,moving,passers` and `--actions reading,web`; `--out <folder>` puts the pictures somewhere else, and `--size 1600x900` makes the pictures of the world larger. All of it takes about half a minute in 2D. **3D is slow**, because it is drawn without the graphics card: add `--mode 3d`, and do one part at a time with at most four actions, about a minute each.

- It needs Chrome, Edge or Chromium, or one from Playwright. `TINYFOLK_BROWSER` names another. Without any, ask the user to look at the page instead: pick the theme and turn on the demo in the settings.
- In the page's address, for a look of your own: `demo`, `mode=2d` or `3d`, `daylight=day` or `night`, `weather=<kind>`, `settings`.
- For the 2D art up close, `--only world --size 3000x1860` is quicker than all rooms. On a busy computer ask for one to four rooms at a time, and run one 3D job at once: two side by side ran out of time.
- Its pictures have no shadows. For those: `node scripts/measure-3d.js <id> --pictures <folder>`.
- Look at every picture yourself.
- Emoji may show as boxes in this browser. That is not a mistake in the theme.
- Not in the pictures, so check it in the page: the list view, people resting, and someone on the way between two rooms.

## A real place around it

The rooms are half of a theme. The other half is the place they are in: with it, people look into a world; without it, at a game board on a plain colour. Toy Desk shows the difference. It was a table top in front of one wall. Now it stands in an office, with a chair pushed back, a bin, a backpack, colleagues' desks, a meeting room, lifts, and a city outside the windows.

**Answer these before you draw**, in a line each:

1. **Where is it really?** One level up from the rooms: a desk is in an office, an aquarium in a living room, a camp in a valley, a train in a landscape, a space station above a planet.
2. **Who was just here?** Signs of use tell more than decoration: a cardigan over the chair, balls of paper next to the bin, slippers under the table, wet footprints, a half-eaten apple.
3. **How big are the people?** Next to something everybody knows, such as a mug, a shoe or a cat, it shows at once. Fridge was a row of coloured boxes until a milk carton stood next to them. Take one such thing as the ruler and size the rest by it: one big mug says more than three small cups.
4. **What is outside the window, or behind the hills?** Something further away makes a place part of a world: a skyline, mountains, other ships, lights in the distance.

**Cover the signs and look at the picture: can you still tell what place it is?** If not, the rooms may be fine but the place around them says nothing. List the five things everyone would draw for it and put those between the rooms, large. Museum first had ten beautiful rooms on a dark wooden floor and nobody saw a museum; pale marble, walls full of framed paintings, two dinosaurs, statues, glass cases and a red carpet fixed it.

**Then fill it in rings, from near to far.** Give each ring a few large things, and fewer details the further away it is:

| Ring | What goes there | On Toy Desk | With |
|---|---|---|---|
| On the ground between the rooms | Small, flat, few | Paper clip, coffee ring, scissors | `world.furniture`, `world.scatter`, paths |
| Right next to the map | The strongest stories, because people see these most | Chair, bin, backpack, cat, slippers | `world.furniture` with places outside the map and `"layer": "stand"` |
| Around that | What sort of place it is | Colleagues' desks, plants, cabinets, a water cooler | `world3d.around` |
| The edge | Closes it off on every side | Four walls with windows, a meeting room, lifts | `world3d.around` with a `side` |
| Beyond | Depth, in pale colours | The city behind the glass | Flat shapes on the wall, `world.clouds`, `world3d.stars`, `world.shore` |

**Ideas for other settings:**

| Theme | Its real place | Close by | Far away |
|---|---|---|---|
| Fridge | A kitchen at night, with the door open | A milk carton and a ketchup bottle as tall as towers, cheese, full shelves in the door | The kitchen table and a clock on the oven |
| Aquarium, deep sea | A living room, or the sea floor | Glass and a filter, or coral, an anchor and a wreck | A sofa and a giant face, or a whale and light from above |
| Museum | A hall after closing time | Ropes, benches, a guard's torch, crates | More halls, a skylight with the moon |
| Garden, ants | A back garden | Watering can, boots, a rake, a dropped sandwich | A fence, a house with lit windows |
| Workshop, toys | A shed or an attic | Tools, sawdust, a box of screws | A round window with rain, a rocking horse |
| Village, castle | A valley | Fields, a mill, a bridge, sheep | Forest, mountains, a second castle |
| Airport, station | A city's edge | Buses, cones, luggage, hangars | Runway lights, the skyline |

**What to know when you build it:**

- **People can turn all the way round in 3D**, and zoom out to 1.2 times the whole map. So every side needs something. A wall with a `side` goes away when the camera looks from there.
- **Keep what stands in front low.** The camera starts high at the front, so up to about a quarter of the map's height nothing is in the way.
- **In 2D only the first few tiles around the map show**, at the sides on a wide screen and on all sides when someone zooms out. Put the best things within 10 tiles of the edge, and set `endless` and `beyond`.
- **In 2D, things outside the map need `"layer": "stand"`.** Flat pieces out there are not drawn, and on the map they lie under people's feet. Standing pieces are drawn in the order of their bottom row, so a window on a wall needs its bottom on the same row as the wall, with see-through rows if it hangs higher, and it comes after the wall in the list.
- **What only one mode can show** gets an empty model (`"shapes": []`) for 2D only, or goes in `world3d.around` for 3D only.
- **Quieter than the rooms.** Paler and larger shapes, hardly any detail, nothing that moves. Bright colours are for two or three things close by.
- **Day and night both count.** Windows with many lights on made the office look like night by day. A few lit ones suit both.
- **Write it with a script** that makes the models and the drawings together, so changing one number moves things in both modes. It is mostly boxes, and Toy Desk stayed at about 0.4 to 0.7 million triangles in a frame at 4K.

Check it with `node scripts/try-theme.js <id> --mode 3d --only sides`, and the same in 2D: does each picture say where this is, with the rooms covered up?

## What made our themes better

Our own themes were each improved by looking at pictures as a critic, writing down the weakest things in order, and fixing only the top few. These gave the most for the least work, roughly in this order:

1. **Start with what is around the rooms**, see "A real place around it". It covers much of the screen, and one field did more than all new furniture: `world.scatter` (a forest), `world.clouds` (a nebula), `world.shore` (land with a coast, or a hill above the mist), `world3d.around` (an office).
2. **Calm the large surfaces.** Few lines, colours close together, joints hardly darker than the boards, no mark in the middle of a tile that repeats everywhere. People then stand out without a change to the people.
3. **Look at what repeats most.** A bright coin at every door was the loudest thing on Toy Desk; one new colour calmed the whole world.
4. **One place, not a row of coloured boxes.** Let rooms share a wall and roof material, tell them apart by their floor, and move them a tile or two off the grid. Paths from door to door (`world.shore.paths`) turned the loose rooms of Haunted Manor into an estate.
5. **Zones and one focal point per room.** Split a large empty floor with two or three flat floor pieces or `areas` before adding furniture, and give each room one thing that draws the eye.
6. **Light the night in pools.** Look at the night picture for places without light and give each one lamp. When all of it is too dark, make the `day.night` colour lighter. Something pale behind dark land, such as mist, gives a night its silhouette.
7. **Fewer people.** Eight of our worlds were full of the same round head in other hats. Creature heads on the same outfits changed them more than any furniture, and look different even from far away, because an ear, a beak or a snout changes the outline and a coat does not.
8. **Take things away.** Loose clutter and random colours cost calm, and in 3D also speed.

Mistakes in the drawing itself are in the `pixel-art` skill, and those in models in [3d.md](3d.md).

Judge it from the world by day, the world by night and every room up close, before you design and again after. Broken shapes and hidden shelves do not show in the picture of the world.

## What went wrong before

- **A robe or coat in place of the body.** `body/robe` as a class's `body` left people with only hair and a hem. The code now adds the body by itself, but clothing belongs in `parts`.
- **Something in front of a door.** `check-theme.js` calls it fine as long as people can get around it. Look at the tiles just inside every door yourself.
- **A sign over the best piece.** A room's name hangs at the top middle of its back wall, so keep that place free.
- **Outside things that sit elsewhere in 3D.** What lies below the floor, such as a planet, moves towards the front of the picture there and can end up behind a room. Check both modes.
- **Furniture between people and their spot.** A piece blocks all its tiles, so a spot behind it can be cut off. `check-theme.js` finds it.
- **Things outside that overlap** an engine flame, a sign or a neighbouring room. Keep two free tiles around rooms.
- **Something big outside that is cut off.** Set `size`, so the world is large enough for it.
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
- It looks like its own place at first sight, also as a small picture.
- No emoji outside the theme file: emoji are theme data.
