# Canopy Tag server

The multiplayer server for Canopy Tag. Plain Node.js, no packages to install.

## Put it on Render (free)

1. Make a new GitHub repository (it can be private) and upload these files to it: `server.js`, `package.json`, `README.md`.
2. Go to https://dashboard.render.com, sign in with GitHub, then **New → Web Service** and pick that repository.
3. Fill in:
   - **Language:** Node
   - **Build Command:** `npm install` (there is nothing to install; this just satisfies Render)
   - **Start Command:** `node server.js`
   - **Instance Type:** Free
4. Click **Deploy**. When it says *Live*, your address appears at the top, like `https://canopy-tag-abcd.onrender.com`.
5. Open that address in a browser. You should see `Canopy Tag server OK`.

## Connect the game

In the game menu under **Play online**, paste your address with `wss://` instead of `https://`:

```
wss://canopy-tag-abcd.onrender.com
```

Everyone types the same **room** name, then presses **Connect**, then **Play**. In the lobby, anyone slaps **Infection** and a round starts for everyone in the room. The game remembers the address.

## Things to know about the free plan

- The server **falls asleep after 15 minutes** with nobody connected. The first person to connect wakes it up, which takes about a minute. Press Connect and wait, or open the `https://` address in a browser first to wake it.
- Up to 10 players per room, as many rooms as you like.
- Free instances get 750 hours a month, enough to stay on all month.

## Check that multiplayer works

Open `https://YOUR-SERVER.onrender.com/test` in any browser (phone, PC or the Quest browser) and press **Run test**.
Two test players join a private room and check joining, movement, map votes, rounds, punches, knockouts and leaving.

## Problem reports from the Quest app

If the native Quest app can't start, it sends its startup log here. Read them at `https://YOUR-SERVER.onrender.com/logs`.

## Run it on your own PC (for testing)

```
node server.js
```

Then connect the game to `ws://localhost:8080` (or `ws://YOUR-PC-IP:8080` from a Quest on the same Wi-Fi).

## The store version of the game (/play)

The `play/` folder is the web app version of Canopy Tag used for the Meta Horizon Store. It is served at
`https://<your-server>/play/` along with its privacy policy at `/play/privacy.html`.
After you package the app with Bubblewrap, set the `ASSETLINKS_JSON` environment variable on Render to the
contents of the `assetlinks.json` file it makes; the server publishes it at `/.well-known/assetlinks.json`.

## Owner codes (secret)

Owner-only codes are NOT in the game's files. Set them in Render → your service → Environment:

- `ADMIN_CODE`  – gives Super Ape (laser eyes, rip in half) + 1590 coins once
- `STRONG_CODE` – gives 5x strength

Use letters and numbers only (up to 13). Type the code on the lobby keyboard and press REDEEM.
The server checks it, and it refuses Super Ape / 5x strength from anyone who hasn't typed the right code,
even with a hacked game. Change a code any time: everyone who used the old one loses it on their next connect.
