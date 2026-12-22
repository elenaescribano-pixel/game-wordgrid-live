# WordGrid Live

WordGrid Live is a real-time multiplayer 5×5 word-association party game. Two teams race to find their words from one-word clues, with a shared room code, a spymaster key view, custom packs, and a printable A4 deck exporter.

This repository is a portfolio project: a deterministic TypeScript game engine, a lightweight WebSocket room server, and a React client that falls back to local pass-and-play when the server is offline.

## Screenshots

![Home screen](docs/home.png)

![Game board after reveals](docs/game-board.png)

![Spymaster key view](docs/spymaster-view.png)

![Pack Studio](docs/pack-studio.png)

![Local play fallback](docs/local-play.png)

## Features

- 5×5 boards that do not repeat a word until the pack runs out
- Full round state machine: clues, reveals, turn switches, hazard loss, win detection, undo, and new rounds
- Live rooms over WebSockets, with automatic reconnection to the same seat, plus a clearly marked local mode
- Spymaster view with an accidental-peek confirmation and colorblind symbols
- Four built-in packs and an in-app Pack Studio with JSON import/export, accents included
- Print-ready A4 PDF decks at Mini Euro card size, including backs, crop marks, sample keys, and a rules sheet

## Architecture

```mermaid
flowchart LR
  UI[React client] -->|intents| Session[Session layer]
  Session -->|WebSocket| Server[Room server]
  Session -->|offline| Engine[Shared game engine]
  Server --> Engine
  Engine --> Board[Seeded board generator]
  Engine --> Packs[Word packs]
  UI --> Studio[Pack Studio]
  Studio --> PDF[A4 PDF exporter]
```

The shared engine is a pure state machine. In a live room the server owns the state and runs every move.

### Keeping the key secret

The first version dealt the whole board, key included, from a seed built out of the room code, round, and pack. The server hid unrevealed cards, but every client had the same generator and the same inputs, so any player could rebuild the key.

Now only the words come from that public seed. The server shuffles the key with a cryptographic random source and never sends it to operatives. A spymaster who opens the key stays spymaster until the next round. `tests/rooms.test.ts` covers both.

This does not stop someone from joining a second time from another device to look at the key. That would need accounts, which a party game does not justify.

### Dropped connections

Each player gets a private seat token when they join. If the phone sleeps or the page reloads, the client reconnects with backoff and takes the same team and role back. Seats are held for 30 minutes. Rooms live in memory, so restarting the server closes them.

## Tech stack

- TypeScript, Vite, React, Tailwind CSS
- Node.js, Express, `ws`
- Vitest
- pdf-lib

## Setup

```bash
npm install
npm run dev
```

- Client: http://localhost:5173
- Server health: http://localhost:8787/health

Production:

```bash
npm run build
npm start
```

The production server serves the built client and the WebSocket endpoint on port `8787`.

## Deploy

The app needs one Node process that accepts WebSockets, so a static host is not enough. `render.yaml` sets it up on [Render](https://render.com): create a new Blueprint and pick this repository. Any host that runs `npm run build` and `npm start` and sets `PORT` works too.

## Private packs

Packs with private jokes should not be committed. Import the JSON file in Pack Studio, select it for the next room, and create the room. The pack stays in the host's browser and in the server's memory while the room is open. Other players only receive the 25 words on the board.

`private-packs/` and `*.private.json` are ignored by Git.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite client and WebSocket server |
| `npm run build` | Type-friendly production build of client and server |
| `npm start` | Serve the production build |
| `npm test` | Run unit tests |
| `npm run typecheck` | Typecheck client, shared engine, and server |
| `npm run lint` | Lint the TypeScript sources |

## Testing

```bash
npm test
```

The suite covers board dealing, clue validation, turn flow, hazard and win conditions, undo, pack validation, room permissions, and reconnection. `tests/server.test.ts` starts the real server and plays over WebSockets.

## Project layout

```
shared/     Deterministic engine, packs, and protocol types
server/     Express + WebSocket room server
src/        React client, Pack Studio, and PDF export
tests/      Vitest coverage for engine, packs, rooms, and the live server
```

## How it was built

Idea, game design, and direction by Elena Escribano. The code was written with AI coding assistants (Cursor and Claude).

## License

MIT
