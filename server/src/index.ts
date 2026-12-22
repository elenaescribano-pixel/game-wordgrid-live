import { createServer } from "node:http";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { WebSocketServer, type WebSocket } from "ws";
import type { ClientMessage, ServerMessage, WordPack } from "../../shared/index";
import { RoomManager } from "./rooms";

const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? "0.0.0.0";
const MAX_MESSAGE_BYTES = 64_000;

const rooms = new RoomManager();
const sockets = new Map<string, WebSocket>();

const app = express();
app.get("/health", (_req, res) => {
  res.json({ ok: true, rooms: rooms.listCodes().length });
});

const here = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(here, "../../dist");
if (existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get("/{*path}", (_req, res) => {
    res.sendFile(path.join(clientDist, "index.html"));
  });
}

const server = createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });

wss.on("connection", (socket) => {
  const playerId = crypto.randomUUID();
  sockets.set(playerId, socket);

  socket.on("message", (raw) => {
    if (typeof raw !== "string" && !Buffer.isBuffer(raw)) return;
    const text = raw.toString();
    if (text.length > MAX_MESSAGE_BYTES) {
      send(socket, { type: "error", message: "Message is too large." });
      return;
    }
    let message: ClientMessage;
    try {
      message = JSON.parse(text) as ClientMessage;
    } catch {
      send(socket, { type: "error", message: "Could not read that message." });
      return;
    }
    handleMessage(playerId, socket, message);
  });

  socket.on("close", () => {
    sockets.delete(playerId);
    const room = rooms.disconnect(playerId);
    if (room) broadcast(room.code);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`WordGrid Live server listening on http://${HOST}:${PORT}`);
});

function handleMessage(playerId: string, socket: WebSocket, message: ClientMessage): void {
  try {
    switch (message.type) {
      case "create": {
        const room = rooms.create(message.pack, { id: playerId, name: message.name });
        const view = rooms.viewFor(room, playerId);
        send(socket, {
          type: "welcome",
          playerId,
          roomCode: room.code,
          state: view.state,
          players: view.players,
        });
        return;
      }
      case "join": {
        const room = rooms.join(message.roomCode, { id: playerId, name: message.name });
        const view = rooms.viewFor(room, playerId);
        send(socket, {
          type: "welcome",
          playerId,
          roomCode: room.code,
          state: view.state,
          players: view.players,
        });
        broadcast(room.code, playerId);
        return;
      }
      case "setIdentity": {
        const room = rooms.setIdentity(playerId, message.name, message.team, message.role);
        broadcast(room.code);
        return;
      }
      case "peek": {
        const room = rooms.setPeek(playerId, message.enabled);
        broadcast(room.code);
        return;
      }
      case "submitClue": {
        applyAndBroadcast(socket, rooms.submitClue(playerId, message.word, message.count));
        return;
      }
      case "reveal": {
        applyAndBroadcast(socket, rooms.reveal(playerId, message.index));
        return;
      }
      case "endTurn": {
        applyAndBroadcast(socket, rooms.endTurn(playerId));
        return;
      }
      case "undo": {
        applyAndBroadcast(socket, rooms.undo(playerId));
        return;
      }
      case "newRound": {
        applyAndBroadcast(socket, rooms.startNewRound(playerId));
        return;
      }
      case "setPack": {
        applyAndBroadcast(socket, rooms.setPack(playerId, message.pack as WordPack));
        return;
      }
      default:
        send(socket, { type: "error", message: "Unknown action." });
    }
  } catch (error) {
    send(socket, {
      type: "error",
      message: error instanceof Error ? error.message : "Something went wrong.",
    });
  }
}

function applyAndBroadcast(
  socket: WebSocket,
  result: { room: { code: string }; error?: string },
): void {
  if (result.error) {
    send(socket, { type: "error", message: result.error });
    return;
  }
  broadcast(result.room.code);
}

function broadcast(roomCode: string, exceptPlayerId?: string): void {
  const room = rooms.get(roomCode);
  if (!room) return;
  for (const player of room.players.values()) {
    if (!player.connected || player.id === exceptPlayerId) continue;
    const socket = sockets.get(player.id);
    if (!socket) continue;
    const view = rooms.viewFor(room, player.id);
    send(socket, { type: "state", state: view.state, players: view.players });
  }
}

function send(socket: WebSocket, message: ServerMessage): void {
  if (socket.readyState === socket.OPEN) {
    socket.send(JSON.stringify(message));
  }
}
