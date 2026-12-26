# Housie

**Online housie (tambola) for you and your friends.** Open a table, share a 5-letter code, and race to Full House. No sign-up, nothing to install. It runs in the browser on desktop and mobile.

![Housie home screen](docs/home.png)

## Features

- **Real-time multiplayer:** up to 8 players per table. Open tables are listed in the lobby; private tables need the code.
- **Bots** fill empty seats, so you can play solo or top up a small group.
- **Scrambled tickets:** 15 numbers anywhere on a 3×9 ticket, so you have to actually scan for each call.
- **A live caller:** a new number every few seconds, read aloud with a few meme calls (69? *Nice.*). The calls speed up a little in the final stretch.
- **Six prizes, all checked by the server:** claim too early and you pay a fine and go to jail.
- **Board-game look:** property colours, banknotes, sold stamps, houses dropping onto your ticket, and confetti when you win.
- **Chat with a swear filter** covering English and Hinglish.
- **Refresh-proof:** reload the page and you keep your seat, ticket and money.

![A game in progress](docs/game.png)

## How to play

1. **Open a table** on the home page (or join one with a code). The host picks the calling speed, number of seats and bots.
2. **Deal tickets.** Each player gets their own ticket. Nobody else can see it.
3. **Mark your numbers.** When a called number is on your ticket, tap it to drop a house on it. You can only mark numbers that have been called.
4. **Claim prizes.** Hit *Claim* as soon as your ticket qualifies. The first valid claim wins.
5. **Don't bluff.** A false claim (a *bogey*) costs ₹50 and freezes your ticket in jail for 10 seconds.

The round ends on Full House, or when all 90 numbers are out. The richest player wins the table.

| Prize | Win it by marking | Pays |
|---|---|---|
| Early Five | Any 5 numbers | ₹100 |
| Top Line | All 5 numbers in the top row | ₹150 |
| Middle Line | All 5 numbers in the middle row | ₹150 |
| Bottom Line | All 5 numbers in the bottom row | ₹150 |
| Four Corners | First and last numbers of the top and bottom rows | ₹200 |
| Full House | All 15 numbers | ₹500 |

![Waiting for players](docs/lobby.png)

## Run it locally

Requires Node.js 20.9 or newer.

```bash
npm install
npm run dev        # http://localhost:3000
```

Production build:

```bash
npm run build
npm start          # set PORT to change the port (default 3000)
```

Friends on the same Wi-Fi can join at `http://<your-computer's-IP>:3000`.

Other scripts: `npm test` runs the game-rule tests, and `npm run typecheck` checks types.

## Deploy for free

The game needs one long-running server for its live connections, so serverless hosts such as Vercel or Netlify won't work. [Render](https://render.com)'s free web service does, and this repo includes a `render.yaml` for it.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/HuNTer8272/housie)

Or, in the Render dashboard, choose **New → Blueprint** and pick this repo.

On the free plan the server sleeps after about 15 minutes with no visitors. The next visitor waits up to a minute while it wakes, and tables in progress are lost.

## How it works

- **Next.js** (App Router, React, TypeScript) serves the pages. **Socket.io** runs in the same Node process ([`server.ts`](server.ts)).
- **The server is the authority.** It shuffles the numbers, calls them on a timer, deals tickets, checks every mark and claim, and runs the bots. Each client only ever receives its own ticket.
- **Tables live in memory** and close a minute after the last player leaves. There's no database.

```
server.ts               HTTP server: Next.js + Socket.io
src/game/               rules shared by server and browser: tickets, prizes, calls, tokens, types
src/server/room.ts      a single table: seating, caller timer, claims, jail, bots
src/server/io.ts        socket events and the table registry
src/server/filter.ts    chat and name filter
src/app/                pages: home and /room/[code]
src/components/         ticket, caller, called board, prize cards, players, chat
src/app/globals.css     the visual system and animations
```
