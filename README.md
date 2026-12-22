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

- Deterministic 5×5 boards from room code, round number, and word pack
- Full round state machine: clues, reveals, turn switches, hazard loss, win detection, undo, and new rounds
- Live rooms over WebSockets, plus a clearly marked local fallback
- Spymaster view with an accidental-peek confirmation and colorblind symbols
- Four built-in packs and an in-app Pack Studio with JSON import/export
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

The shared engine is pure and deterministic. The server owns room state and redacts unrevealed cards for operatives. Spymasters receive the key only after they confirm the peek modal. If the socket cannot connect, the client runs the same engine locally.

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

The suite covers seeded board generation, clue validation, turn flow, hazard and win conditions, undo, pack validation, and room synchronization.

## Project layout

```
shared/     Deterministic engine, packs, and protocol types
server/     Express + WebSocket room server
src/        React client, Pack Studio, and PDF export
tests/      Vitest coverage for engine, packs, and rooms
```

## License

MIT
