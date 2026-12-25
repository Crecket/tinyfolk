---
name: pixel-art
description: Create or change tinyfolk pixel characters, parts and tool props. Use when asked to draw a new character class, hair style, hat, accessory, prop or animation frame, or to fix how a sprite looks.
---

# Pixel art for tinyfolk

The characters are tiny chibi people drawn from text grids. A character is not one picture: the renderer stacks parts (body, hair, headgear, extras, a held prop) and fills colour slots per worker, so every character looks a little different while staying recognisable as its class. You draw parts; the code composes them.

Draw everything yourself. Use reference pictures only for proportions and mood, never trace or copy someone else's sprites.

## Files

For someone's own theme every file goes in that theme's folder, in the same places: `data/my-themes/<id>/sprites/parts/<layer>/`, `sprites/tiles/` and `sprites/furniture/`. There is no `index.json` to keep there, and `node sprites/check.js <that sprites folder>` checks it. Read "Where a theme lives" in the `new-theme` skill first. The paths below are for art that ships with Tinyfolk.

- `sprites/parts/<layer>/<id>.json`: one part. Layers, back to front: `back` (capes, quivers), `body`, `creature` (the head of an animal, a robot or a thing), `hair`, `head` (helmets, hats, hoods), `face` (glasses, masks), `prop` (held tools).
- `sprites/parts/index.json`: lists every part id per layer. Add a new part here too; `node sprites/check.js` tells you when the list and the files differ.
- `sprites/palettes.json`: colour ramps the renderer picks from per worker (skin, hair, cloth, accent), plus fixed colours (outline, eyes, metal).
- `extension/sprite.js` (served at `/sprites/sprite.js`): the renderer, shared by the page and the extension. You should not need to change it to add art.
- `sprites/preview.html`: shows every part on several random workers, in every state. Use it to check your work.

Parts belong to the themes that list them. A worker only wears the parts its theme names: class and role `parts`, the theme's `body` and the hair styles in the theme's `hair` list. A new hair style or body therefore shows up nowhere until a theme lists it; add it to your theme's `hair` or `body`, never rely on the shared pool. Which parts a class wears is theme data, not art: a theme class lists `"sprite": { "parts": ["head/helmet", "back/cape"], "colors": { "C": "#7a8aa0" } }`. Parts not listed are left out, except hair: a worker gets a hair style picked by its id from its theme's `hair` list unless the class lists one or a listed part hides hair. Slots not given a colour are picked per worker from `palettes.json`; a theme colour for `C` also gives `c` a darker shade unless `c` is set too.

## Part format

```json
{
  "size": [16, 16],
  "frames": {
    "default": [[
      "................",
      ".....OOOOOO.....",
      "....OHHHHHHO...."
    ]],
    "walk": [[...], [...], [...], [...]]
  }
}
```

- Every row of every frame has exactly `size[0]` characters, and every frame has `size[1]` rows. Bodies and wearables are 16x16. Props are 8x8.
- Each state is a list of frames. A part that does not have a state uses `default`. Draw the character facing right; the renderer mirrors it for left.
- The body also says where the other layers sit in each frame: `"anchors": { "idle": [{ "head": [0, 0], "body": [0, 0], "hand": [11, 11] }, { "head": [0, 1], "body": [0, 0], "hand": [11, 11] }] }`. `head` is an offset added to `hair`, `head` and `face` parts (so a 1 px bob moves the hat too). `body` is an offset added to `back` parts (the torso drops when sitting). `hand` is the pixel where a prop's grip sits. A prop marks its grip with `"grip": [x, y]`.
- Optional `"origin": [x, y]` shifts a whole part, for something taller than the 16x16 box: the wizard hat uses `[0, -4]` so its tip rises 4 px above the body. The renderer leaves 4 px of room on every side, so keep within that.
- Optional `"hides": ["hair"]` on a head part leaves out the worker's hair layer, for helmets and hoods that cover it all. A part that hides hair but should still show some draws that hair itself with `H` and `h`, like the wizard hat's tuft.
- Optional `"brim": 4` on a hat is the row, in the hat's own grid, above which no hair is drawn, so high hair does not stick out of the top.
- A second body part listed in a class, such as `body/robe`, is drawn over `body/base` as clothing; `body/base` still gives the anchors. It needs every body state, one frame per base frame.
- A body with a head of its own kind can say how faces are drawn on it: `"face": { "mouth": "E" }` gives the slot for the mouth (a pumpkin's glows like its eyes), and `"face": false` keeps the one that is drawn.
- The body's head sits at rows 2 to 9 with the face on the right (eyes at x 9 and 11, rows 5 and 6), torso at rows 10 to 12, legs at 13 to 15. Fit wearables to that. A theme can make people a pixel taller or shorter: row 13 is then doubled or left out, so keep nothing there that only makes sense once.

## Creature heads

A `creature` part takes the place of the person's head, so any outfit, hat or pair of glasses goes with it. It needs only `default` and `sleep`, one frame each: the renderer moves it with the body.

- **Eyes where a person has them**: x 9 and 11, rows 5 and 6. Then glasses, visors and faces fit by themselves. In `sleep` only the lower row stays dark.
- **`"origin": [0, -3]`** gives three rows for ears and horns. The bottom outline is on row 9 of the body.
- **`"coats"`** is a list of colours, `[{ "S": "#e07a34", "s": "#b4581f", "H": "#f4ead8", "h": "#4a2c22" }]`; everyone gets one. `S` is the fur and also the hands, `H` the second colour and `h` the third, such as a beak.
- **`"face"`** as for a body: `false` keeps the drawn face, `{ "mouth": false }` lets only the eyes change, and `"skin": "H"` says which colour is around the eyes.
- **Let one thing break the outline**: ears, a snout to x 15, a beak, a crest. A head that stays inside the round shape of a person reads as a person with paint on.
- **In a frame or a hood only a pattern survives.** A picture frame cuts off ears, beak and snout, so give it a fox, a badger, a cat or an owl. A white bear or a duck is an empty square there.
- **Two tones and one mark are enough.** Badgers and foxes read by their pattern, bears by their ears; more detail is noise at this size.

## Colour slots

| Char | Slot | Filled from |
|---|---|---|
| `.` | transparent | |
| `O` | outline | fixed, near black |
| `S` `s` | skin, skin shade | skin ramp |
| `H` `h` | hair, hair shade | hair ramp |
| `C` `c` | cloth, cloth shade | cloth ramp or the class colour |
| `A` `a` | accent, accent shade | accent ramp |
| `M` `m` | metal, metal shade | fixed |
| `E` | eyes | fixed |
| `W` | highlight | fixed, near white |

Use only these characters. Never put a real colour in a part file; that is what slots are for.

## States and frames

| State | Frames | What it shows |
|---|---|---|
| `idle` | 2 | standing, 1 px bob |
| `walk` | 4 | legs alternate, slight bob |
| `work` | 2 | arm swings the held prop |
| `sleep` | 2 | eyes closed, sitting or slumped, slow breathing |
| `alert` | 2 | small hop, arms up |
| `done` | 2 | cheer |

The renderer draws props only when the page asks for one, normally in `work`.

The renderer draws the overlays itself: the `!` bubble, floating `z`, the spawn puff and the name label. Do not draw them into parts.

## What makes a good character

- **Readable at 1x.** Look at it at its real 16x16 size, not only zoomed in. If you cannot tell the class at 1x, the silhouette needs work.
- **Chibi proportions.** The head is about half the height (rows 1 to 8), body and legs the rest. Eyes are 1 or 2 pixels.
- **The silhouette carries the class.** Headgear and one big shape (cape, bow, staff, hood) tell classes apart, not small details.
- **One outline**, 1 px, `O`, around the outside. No anti-aliasing, no stray single pixels, no gradients beyond the two-tone slots.
- **Light from the top left.** Shade slots (`s`, `h`, `c`, `a`, `m`) go on the bottom and right.
- **Small changes between frames.** Move 1 or 2 pixels per frame; keep the head shape identical so it does not wobble.
- **Parts fit every body frame.** A hat must sit right on all frames once the `head` offset is applied; check `walk` and `sleep` especially.
- **Works on light and dark backgrounds** and with every ramp in `palettes.json`, including the palest skin and darkest hair.

## Tiles and furniture

The world view (`client/world/`) draws rooms from tiles and furniture in the same text-grid format, without slots: each character is a fixed colour from the theme's `world.palette`.

- `sprites/tiles/<id>.json`: one 16x16 ground tile (`floor-wood`, `wall-stone`, `door`, `path`, `grass`). It must tile seamlessly with itself.
- `sprites/tiles/wall-<name>-top.json`: the back wall along a room's top (`wallTop` in the theme). The `-top` tiles in Castle are the side wall with a skirting line at the bottom, where the wall meets the floor.
- `sprites/furniture/<id>.json`: a piece of furniture, any size in whole tiles (16x16, 32x16). It is drawn with its top left on the tile the theme names, and blocks the tiles it covers.
- Format: `{ "size": [16, 16], "frames": { "default": [[rows], [rows]] } }`. More than one frame in `default` animates it (a fire, candles), at 400 ms a frame. Optional `"colors": { "x": "#hex" }` gives a colour for a character the theme's palette leaves out. A letter the palette does have keeps the palette's colour, and the default palette below counts too, also when your theme does not list it: a pale wall in `A` came out brown. So take signs such as `+`, `#` or `@` for colours of your own.
- Optional furniture fields, each also settable per piece in the theme: `"ms": 250` changes the animation speed; `"layer": "floor"` makes a rug (drawn under everything, blocks nothing), `"layer": "wall"` a piece hung on a wall (drawn on the background, blocks nothing, may sit at -1 on the wall); `"base": 1` lets only the bottom row block walking, so a character can walk behind the top of a tall piece. A theme's `phase` shifts one copy's animation, so two copies no longer move in step.
- Characters in the default palette in `client/world/layout.js`: `O` outline, `u` `w` `v` wood light to dark, `q` `s` `t` stone light to dark, `g` `h` grass and shade, `l` leaf, `d` `e` earth and shade, `r` red, `f` orange, `y` yellow, `p` paper, `k` dark iron, `m` metal, `b` blue, `n` purple, `c` straw. `.` is transparent. Castle adds more in its `world.palette`: `U` pale wood, `x` darkest wood, `D` `E` slate and shade, `B` `N` brick and shade, `T` `Y` terracotta and shade, `Q` plaster shade, `S` sand, `i` straw shade, `G` `F` green cloth and shade, `a` dark red, `z` dark blue, `j` water, `A` brass shade, `W` flame white. A file that uses a character outside the default palette also lists it under `colors`, so it still draws in a theme that leaves it out. Reuse these so one palette change recolours the whole world.
- Furniture reads in a top-down view with a little front face; characters are 16x16 too, so keep furniture about a character's height.
- Standing furniture is drawn in depth order with the characters, by the row where it touches the floor: a character behind a piece is hidden by it, a character in front covers it. A character may stand on a blocked tile when it is a spot (a stool), and is drawn on top of it.

## Tips from earlier themes

- **Look at one similar file first**, not at all of them, and copy its size and anchors. A new hat starts from a hat that fits.
- **Tiles decide the mood.** They cover most of the screen, so keep them calm: two or three close colours, few loose pixels, and boards 8 pixels wide with a joint close to their own colour. A busy floor hides the people on it; let scattered pieces give the detail.
- **Tell rooms apart by floor and wall colour**, so a room is recognised before its sign is read.
- **People stand out from the floor.** Compare the class colours with the floors they stand on most.
- **Tools stay clear of the eyes.** Put the grip near one end, tilt long tools about 45 degrees and check `work`, both frames, facing left as well.
- **Pieces with a direction need two files**, such as `thruster` and `thruster-right`. Furniture is never mirrored in 2D. Look at both in the picture: flames on the wrong side are easy to miss.
- **Reuse colour letters** before you add one. One colour change then recolours the whole world, and the 3D models use the same letters.
- **Long pictures of repeated rows go wrong by one character.** Write wide pieces with a small script in the scratch folder, or run `node sprites/check.js` after each file.
- **Draw large natural shapes with a script too**: overlapping ovals and polygons, light from the top left, about four shades, a little noise and an outline. Trees, bushes and a cat of 256x240 came out well in one go. Look at them enlarged before you place them.
- **Something people sit in**, such as a bath, needs a back and a front part. Check it with people in it: a high rim hides them.
- **Think of 3D while drawing.** The footprint in tiles is the same there, so a piece that is one tile deep here cannot be a big round table there.

## Checking your work

1. For many parts at once, draw all of them on one picture, with an outfit, a hat, asleep and from the left. Mistakes show at once next to each other, and it costs one picture.
2. Open `sprites/preview.html` through a throwaway server on a spare port (browsers will not load the part files from `file://`), or look at it in a theme with `node scripts/try-theme.js <theme>`. Look at 1x and zoomed. `?seed=word` fixes the workers, `&per=1&only=wizard&scale=8` zooms in on one class.
3. Look at several random workers per class and every state.
4. Run the format check (`node sprites/check.js`): equal row lengths, known slot characters, required states present.
5. Run `node scripts/check-theme.js <theme>`: it finds parts, props and furniture a theme names but nobody drew.
6. Say in your report which states you looked at and at which size.
