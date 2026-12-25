# Tinyfolk

Visualize your Claude Code agents: show every agent and subagent as a little character in a tiny 2D or 3D world. They walk around, do the work you can see, and wave when they need you.

**[tinyfolk.dev](https://tinyfolk.dev)**, with a [demo](https://tinyfolk.dev/demo) you can try without installing anything.

![The Witcher world in 3D: an autumn heath with a tavern, a smithy, standing stones and a beast in a swamp](site/world-hunters.jpg)

- **See what is going on.** They read in the library, hammer in the forge and nap when they wait for your next message. Speech bubbles say what they are working on.
- **Notice when you are needed.** Someone who waits for your answer waves, and waves harder the longer it takes.
- **Not only people.** Foxes on the night train, penguins at the airport, aliens in space, robots in the neon city and vegetables in the fridge.
- **Eleven worlds, in 2D and 3D.** Airport, Castle, Cyberpunk, Deep Sea, Fridge, Haunted Manor, Museum, Night Train, Starships, Toy Desk and Witcher. Or have Claude make you one of your own.
- **On other websites too.** With the browser extension they can walk along the bottom of the pages you choose.
- **In your terminal too.** The [status line](#status-line-in-the-terminal) shows you and your helpers in their rooms, right below Claude Code.

<img src="site/world-space.jpg" width="49%" alt="Starships: a small fleet of ships with crew at work"> <img src="site/world-deepsea.jpg" width="49%" alt="The Deep Sea: divers and sea creatures at work in a submarine, a wreck, a giant clam and the mouth of a monster">
<img src="site/world-fridge.jpg" width="49%" alt="Fridge: milk cartons and vegetables at work on glass shelves, on a cake and a pizza, in an egg carton and in the freezer"> <img src="site/world-museum.jpg" width="49%" alt="Museum: statues and portraits at work in paintings, each in an art style of its own">
<img src="site/world-train.jpg" width="49%" alt="Night Train: two trains side by side at night, with lit windows, between a snowy valley and a river"> <img src="site/world-desk.jpg" width="49%" alt="Toy Desk: tiny toys and animals at work on a giant desk in an office, with a keyboard, an open book and a pencil case">
<img src="site/world-airport.jpg" width="49%" alt="Airport: a terminal with a glass roof, three planes at the gates, a runway, a control tower and a hangar"> <img src="site/world-manor.jpg" width="49%" alt="Haunted Manor by night: a haunted house with a crypt, a potion kitchen and a graveyard">
<img src="site/world-fantasy.jpg" width="49%" alt="Castle: a walled castle with a great hall, a library, a training yard and an inn, with characters at work"> <img src="site/world-neon.jpg" width="49%" alt="Cyberpunk: a city by night with neon signs, food stalls, a giant koi on the square, a club and an overhead train">

It runs on your own computer, and it never slows Claude down.

## Getting started

Pick one of these three. All of them work on Windows, Mac and Linux.

### Let Claude do it

Paste this into Claude Code:

```text
Help me install Tinyfolk, which shows my Claude Code agents as little characters: https://github.com/Crecket/tinyfolk
Follow "Helping someone install it" in its AGENTS.md. First find out what I have, recommend one way, and ask me before you install or change anything.
```

### With Node.js

You need [Git](https://git-scm.com) and [Node.js](https://nodejs.org) 24 or newer.

```bash
git clone https://github.com/Crecket/tinyfolk.git
cd tinyfolk
node scripts/setup.js
```

The setup asks nothing: it connects Tinyfolk to Claude Code, and tells you when something is in the way. Then start a new Claude Code session, send a message, and open http://localhost:4747: your first character walks in. From now on Tinyfolk starts by itself with your sessions. To start it without one, run `npm start`.

Once it runs, you can add the [browser extension](#browser-extension) and the [status line in the terminal](#status-line-in-the-terminal). The setup shows how at the end.

Do you use Claude Code inside WSL? Then do this inside WSL. If you also use it on Windows, do it there too, in a folder on Windows: everyone still shows up on one page.

### With Docker

You need [Git](https://git-scm.com) and [Docker](https://www.docker.com/products/docker-desktop/), and no Node.js.

```bash
git clone https://github.com/Crecket/tinyfolk.git
cd tinyfolk
docker compose up -d
docker compose run --rm setup
```

The last line connects it to Claude Code, and you only run it once. Then start a new session, send a message, and open http://localhost:4747. The [browser extension](#browser-extension) works with it too; the status line needs Node.js. Tinyfolk starts again together with Docker. While it is off Claude keeps working, but can show a line that it could not connect.

Run it on the computer you use Claude Code on, not on a server: only that computer can open the page. It can read your Claude chats to count tokens, but not change them.

**[Notes](#what-it-costs)** need a token of their own here, because the container cannot use your login. Run `claude setup-token`, put the token in a file named `.env` in the `tinyfolk` folder, run `docker compose up -d --build`, and turn on Notes on the page:

```text
TINYFOLK_CLAUDE_TOKEN=<your token>
```

The token works for a year and gives access to your Claude plan, so keep that file to yourself. This makes the container about 500 MB larger.

### Update or remove it

Run these in the `tinyfolk` folder. Your settings and themes stay when you update.

| | Update | Remove |
|---|---|---|
| **Node.js** | `git pull`, and the next session you start uses the new version | `node scripts/setup.js --uninstall` |
| **Docker** | `git pull`, then `docker compose up -d --build` | `docker compose run --rm setup --uninstall`, then `docker compose down` |

After removing it you can delete the folder. Your own themes are in it, in `data/my-themes`.

## Looking around

- **Move:** drag, scroll to zoom, or use WASD. In 3D you can turn the view too. On a touch screen one finger moves the view and two zoom.
- **Follow someone:** click a character, and a box shows it up close with what it is doing. Esc lets go.
- **Only the world:** the U key hides everything around it, and brings it back.
- **Settings:** the button at the top left, or the `,` key. Pick a theme from its picture, choose how your projects are shown, and turn any effect on or off. The browser extension shows the same theme, and with the extension [tinyfolk.dev](https://tinyfolk.dev) does too: change it in one place and the others follow.
- **Try it without agents:** the **Demo** switch in the settings fills the world with made-up ones.

## Make your own theme

In the settings, click **Make or add a theme** and paste the prompt you get into Claude Code. Claude tells you what it will cost, asks what you want, and makes it. You need no drawing or coding.

Your themes are kept apart from Tinyfolk itself, so updates never touch them. To use a theme someone gave you, first ask Claude Code, in the folder of Tinyfolk, to review it: "Review the theme in <folder>". Then put its folder in the place that same window shows.

## Browser extension

![The extension at work: a robot, a street cat and other characters walk along the bottom of a web page, with the window of the extension open](site/extension.jpg)

For Chrome, Edge and Firefox. It is not in their stores yet, so you load it yourself. It takes about two minutes, and Tinyfolk has to be running.

The files are in the `extension` folder of the project you cloned.

**Chrome or Edge**

1. Type `chrome://extensions` in the address bar (`edge://extensions` in Edge) and press Enter.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and pick the `extension` folder.
4. Click the puzzle piece next to the address bar and pin **Tinyfolk**.

**Firefox**

1. Type `about:debugging#/runtime/this-firefox` in the address bar and press Enter.
2. Click **Load Temporary Add-on** and pick the file `manifest.json` in the `extension` folder.
3. Firefox forgets it when you close it, so do this again after a restart.

**Turn it on for a website**

Open the website, or reload it if it was already open. Click the Tinyfolk icon and turn on the switch next to the website's name. With **Only when needed**, they stay away until someone needs you.

<details>
<summary>It does not work, or you want to update it</summary>

- **Nobody shows up:** check that http://localhost:4747 opens and that someone is there, then reload the website. Browsers do not allow extensions on their own pages, such as settings and new tabs.
- **Still nobody in Firefox:** open `about:addons`, click **Tinyfolk** > **Permissions** and allow access to websites.
- **Update:** run `git pull` in the `tinyfolk` folder. Then click the reload arrow on Tinyfolk's card in `chrome://extensions`, or **Reload** in Firefox, and reload the website.
- **"Read and change all your data on all websites":** it needs this to draw on the websites you turn on. It never reads what is on the page.

</details>

Or let Claude help you, with this prompt:

```text
Help me load the Tinyfolk browser extension: https://github.com/Crecket/tinyfolk
Follow "Helping someone load the extension" in its AGENTS.md. Take me through it one step at a time.
```

## Status line in the terminal

![The status line at work: below a chat in a terminal, three characters from Starships each in the room they work in, with their names and what they are doing](site/statusline.jpg)

Do you use Claude Code in a terminal? Then its status line can show you and your helpers too, each in the room they work in. It needs Node.js, and it is off until you turn it on. It does not show in the Claude desktop app.

**Turn it on**, in the `tinyfolk` folder:

```bash
node scripts/setup.js --statusline
```

A status line you already have stays, above the rooms. A narrow window shows fewer rooms, or only a line of text. In tmux the colours can be fewer.

**Turn it off again**, which also puts back the status line you had:

```bash
node scripts/setup.js --no-statusline
```

## What it costs

Tinyfolk is free, and showing your agents uses no tokens at all. Two extras do use Claude, and only when you choose them:

- **Notes**, off until you turn it on, has Claude Haiku write what everyone is working on. On our busiest day so far, with 32 sessions and about 300 helpers, it wrote around 1,600 short texts for **$0.25** in total. That is far less than 1% of what those agents used themselves. With a few sessions a day, expect a few cents at most. It stops at a daily limit you set ($0.50 unless you change it). **It only runs while you look:** Haiku writes nothing when the page is closed, in a background tab or minimised. When you come back, each session that did something gets one new text.
- **Making your own theme** is one bigger job for Claude. It tells you what to expect before it starts, and the estimates are in the [theme guide](.claude/skills/new-theme/SKILL.md#what-it-costs-tell-the-user-first).

These are API prices. On a Claude subscription you pay nothing extra, but it counts toward your usage limits.

## Your privacy

Tinyfolk only answers to your own computer. It shows names, such as a file, a project or the first words of a command, and keeps them to itself.

**Notes** is the one exception, and it is off until you turn it on. It lets Claude Haiku write what everyone is working on, so your messages and Claude's replies go to Claude through your own login.

## Questions

- **Nothing happens?** Start a new session and send a message; a chat only shows up after its first one. Still nothing? Open http://localhost:4747: the page says what is missing.
- **How do I update?** See [Update or remove it](#update-or-remove-it).
- **What are the numbers under the characters?** The tokens each one used. The settings can show dollars or how full its memory is instead. Dollars are API prices, not what you pay on a subscription.
- **It feels slow.** Lower **Quality** in the settings, or use 2D.

## Helping out

Ideas and bugs are welcome as [issues](https://github.com/Crecket/tinyfolk/issues). To change the code, start with [CONTRIBUTING.md](CONTRIBUTING.md). How everything works inside is in [AGENTS.md](AGENTS.md), written for Claude and other AI tools, but readable for people too.

[MIT license](LICENSE). The included copy of Three.js is MIT too, by its own authors.
