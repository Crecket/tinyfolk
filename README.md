# Tinyfolk

Little live characters for your Claude Code agents. Every session and every helper it starts becomes someone who walks around, does the work you can see, and waves when they need you.

**[tinyfolk.dev](https://tinyfolk.dev)**, with a [demo](https://tinyfolk.dev/demo) you can try without installing anything.

![The Fantasy world in 3D, with characters at work in its rooms](site/world-fantasy.jpg)

- **See what is going on.** They read in the library, hammer in the forge and nap when they wait for your next message. Speech bubbles say what they are working on.
- **Notice when you are needed.** Someone who waits for your answer waves, and waves harder the longer it takes.
- **Not only people.** Foxes on the night train, penguins at the airport, aliens in space, robots in the neon city and vegetables in the fridge.
- **Eleven worlds, in 2D and 3D.** Fantasy, Space, Deep Sea, The Fridge, The Museum, Night Train, The Airport, Beasts and Contracts, Neon Rain, The Desk and Haunted Manor. Or have Claude make you one of your own.
- **On other websites too.** With the browser extension they can walk along the bottom of the pages you choose.

<img src="site/world-space.jpg" width="49%" alt="The Space world: a small fleet of ships with crew at work"> <img src="site/world-deepsea.jpg" width="49%" alt="The Deep Sea: divers and sea creatures at work in a submarine, a wreck, a giant clam and the mouth of a monster">
<img src="site/world-fridge.jpg" width="49%" alt="The Fridge: milk cartons and vegetables at work on a cake, a pizza and in the freezer"> <img src="site/world-museum.jpg" width="49%" alt="The Museum: statues and portraits at work in paintings, each in an art style of its own">
<img src="site/world-train.jpg" width="49%" alt="Night Train: two halves of a long train side by side at night, with lit windows, passing a village"> <img src="site/world-desk.jpg" width="49%" alt="The Desk: tiny toys and animals at work on a giant desk in an office, with a keyboard, an open book and a pencil case">
<img src="site/world-airport.jpg" width="49%" alt="The Airport: three parked planes, a runway and rooms such as the control tower, the baggage hall and the hangar"> <img src="site/world-manor.jpg" width="49%" alt="Haunted Manor by night: a haunted house with a crypt, a potion kitchen and a graveyard">
<img src="site/world-hunters.jpg" width="49%" alt="Beasts and Contracts: an autumn heath with a tavern, a smithy, standing stones and a beast in a swamp"> <img src="site/world-neon.jpg" width="49%" alt="Neon Rain: a dark city block with glowing walls, a noodle bar, a club, flying cars and an overhead train">

It runs on your own computer, and it never slows Claude down.

## Getting started

1. **Install [Node.js](https://nodejs.org)**, version 20 or newer. Skip this if you have it.
2. **Add Tinyfolk to Claude.** In the Code tab of the Claude app: **+** next to the message box > **Plugins** > **Add marketplace**, type `Crecket/tinyfolk`, and add the plugin.
3. **Start a new session and send a message.** Tinyfolk opens in your browser and your first character walks in.
4. **Turn on automatic updates.** Claude leaves them off for plugins like this one, so without this step you stay on the version you installed. Paste this into Claude:

   ```
   Turn on auto-update for the tinyfolk marketplace: set "autoUpdate": true on its entry under extraKnownMarketplaces in my Claude Code user settings.json, and change nothing else.
   ```

That is all, on Windows, Mac and Linux. The page opens by itself only the first time; after that it is at http://localhost:4747.

Other ways to install it:

<details>
<summary>In a terminal</summary>

Inside Claude Code, step 2 is:

```
/plugin marketplace add Crecket/tinyfolk
/plugin install tinyfolk@tinyfolk
```

For step 4 you can also run `/plugin`, open **Marketplaces**, select `tinyfolk` and turn on auto-update.

</details>

<details>
<summary>Without the plugin</summary>

Download this project and run this in its folder:

```bash
node scripts/setup.js
```

It connects Tinyfolk to Claude Code and lets you pick a theme. From then on Tinyfolk starts by itself with your next session, at http://localhost:4747. Use this or the plugin, not both, or everything happens twice. `node scripts/setup.js --uninstall` takes it out again.

This way does not update by itself. To update, run `git pull` in the folder, or download the project again into the same place.

</details>

<details>
<summary>With Docker, instead of Node.js</summary>

If you have Docker Desktop, you can skip Node.js. Add the plugin as in step 2, download this project, and run this in its folder:

```bash
docker compose up -d
```

Then open http://localhost:4747. It starts again together with Docker. To update, download the new version and run `docker compose up -d --build`.

This is for the computer you use Claude Code on, not for a server: it shows what Claude does there, and only that computer can open the page. It can read your Claude chats, but not change them, to count tokens. **Notes** do not work this way, because Claude itself is not in the container.

</details>

<details>
<summary>Not sure? Let Claude help you</summary>

Paste this into Claude, in the app, a terminal or your editor:

```
Help me install Tinyfolk, which shows my Claude Code agents as little characters: https://github.com/Crecket/tinyfolk

Read "Getting started" in its README and "Helping someone install it" in its AGENTS.md first, with the warning about Windows and WSL. Then find out what I have: my system, how I use Claude Code (desktop app, terminal or editor), and whether I have Node.js 20 or newer, or Docker. Check it yourself if you can run commands here, and ask me if you can't.

On Windows, also find out whether my projects are in Windows folders, in WSL, or both, before you recommend anything. The plugin only starts Tinyfolk from a session in a Windows folder. In a WSL folder it does nothing and gives no message, so sessions there need the setup without the plugin, inside WSL.

Recommend the one way that fits my setup best and say why in a sentence or two.

Then take me through it one step at a time, in plain words. Ask me before you install or change anything. At the end, check that http://localhost:4747 opens and that a character walks in after I send a message in a new session, in the kind of folder you set it up for. Then help me turn on automatic updates, or tell me how to update if my way of installing has none.
```

</details>

## Looking around

- **Move:** drag, scroll to zoom, or use WASD. In 3D you can turn the view too. On a touch screen one finger moves the view and two zoom.
- **Follow someone:** click a character, and a box shows it up close with what it is doing. Esc lets go.
- **Only the world:** the U key hides everything around it, and brings it back.
- **Settings:** the button at the top left, or the `,` key. Pick a theme from its picture, choose how your projects are shown, and turn any effect on or off.
- **Try it without agents:** the **Demo** switch in the settings fills the world with made-up ones.

## Make your own theme

In the settings, click **Make or add a theme** and paste the prompt you get into Claude Code. Claude tells you what it will cost, asks what you want, and makes it. You need no drawing or coding.

Your themes are kept apart from Tinyfolk itself, so updates never touch them. To use a theme someone gave you, put its folder in the place that same window shows.

## Browser extension

For Chrome, Edge and Firefox. It is not in their stores yet, so you load it yourself. It takes about two minutes, and Tinyfolk has to be running.

First get the files: on [the project's page](https://github.com/Crecket/tinyfolk), click **Code** > **Download ZIP**, and unpack it somewhere it can stay.

**Chrome or Edge**

1. Type `chrome://extensions` in the address bar (`edge://extensions` in Edge) and press Enter.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and pick the `extension` folder inside the folder you unpacked.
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
- **Update:** download the project again into the same folder. Then click the reload arrow on Tinyfolk's card in `chrome://extensions`, or **Reload** in Firefox, and reload the website.
- **"Read and change all your data on all websites":** it needs this to draw on the websites you turn on. It never reads what is on the page.

</details>

Or let Claude help you, with this prompt:

```text
Help me load the Tinyfolk browser extension: https://github.com/Crecket/tinyfolk
Follow "Helping someone load the extension" in its AGENTS.md. Take me through it one step at a time.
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

- **Nothing happens?** Start a new session and send a message; a chat only shows up after its first one. When Tinyfolk cannot start, for example without Node.js, Claude says why.
- **How do I update?** With automatic updates on (step 4 of [Getting started](#getting-started)), the plugin updates by itself, and a new version loads in the next session you start. To do it by hand, run `claude plugin update tinyfolk@tinyfolk` in a terminal. Your settings and themes stay.
- **What are the numbers under the characters?** The tokens each one used. The settings can show dollars or how full its memory is instead. Dollars are API prices, not what you pay on a subscription.
- **It feels slow.** Lower **Quality** in the settings, or use 2D.

## Helping out

Ideas and bugs are welcome as [issues](https://github.com/Crecket/tinyfolk/issues). To change the code, start with [CONTRIBUTING.md](CONTRIBUTING.md). How everything works inside is in [AGENTS.md](AGENTS.md), written for Claude and other AI tools, but readable for people too.

[MIT license](LICENSE). The included copy of Three.js is MIT too, by its own authors.
