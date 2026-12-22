import { createServer } from "node:http";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { WebSocketServer, type WebSocket } from "ws";
import type { ClientMessage, ServerMessage } from "../../shared/index";
import { RoomManager, type Room, type RoomResult } from "./rooms";

const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? "0.0.0.0";
const MAX_MESSAGE_BYTES = 64_000;
const HEARTBEAT_MS = 30_000;
const SWEEP_MS = 60_000;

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
const wss = new WebSocketServer({ server, path: "/ws", maxPayload: MAX_MESSAGE_BYTES });

/** A connection. `playerId` changes when it takes over a seat from a dropped one. */
interface Connection {
  socket: WebSocket;
  playerId: string;
  alive: boolean;
}

const connections = new Set<Connection>();

wss.on("connection", (socket) => {
  const connection: Connection = { socket, playerId: crypto.randomUUID(), alive: true };
  connections.add(connection);
  sockets.set(connection.playerId, socket);

  socket.on("pong", () => {
    connection.alive = true;
  });

  // An oversized message makes ws emit an error and close the socket. Without a listener it would crash the server.
  socket.on("error", () => socket.terminate());

  socket.on("message", (raw) => {
    let message: ClientMessage;
    try {
      message = JSON.parse(raw.toString()) as ClientMessage;
    } catch {
      send(socket, { type: "error", message: "Could not read that message." });
      return;
    }
    handleMessage(connection, message);
  });

  socket.on("close", () => {
    connections.delete(connection);
    // A newer connection may already hold this seat after a rejoin.
    if (sockets.get(connection.playerId) !== socket) return;
    sockets.delete(connection.playerId);
    const room = rooms.disconnect(connection.playerId);
    if (room) broadcast(room.code);
  });
});

/** Phones often vanish without closing the socket, so ask every client if it is still there. */
setInterval(() => {
  for (const connection of connections) {
    if (!connection.alive) {
      connection.socket.terminate();
      continue;
    }
    connection.alive = false;
    connection.socket.ping();
  }
}, HEARTBEAT_MS).unref();

setInterval(() => {
  for (const room of rooms.sweep()) broadcast(room.code);
}, SWEEP_MS).unref();

server.listen(PORT, HOST, () => {
  console.log(`WordGrid Live server listening on http://${HOST}:${PORT}`);
});

function handleMessage(connection: Connection, message: ClientMessage): void {
  const { socket, playerId } = connection;
  try {
    switch (message.type) {
      case "create": {
        const previous = rooms.leave(playerId);
        if (previous) broadcast(previous.code);
        welcome(connection, rooms.create(message.pack, { id: playerId, name: message.name }));
        return;
      }
      case "join": {
        const target = rooms.get(String(message.roomCode));
        if (target && !target.players.has(playerId)) {
          const previous = rooms.leave(playerId);
          if (previous) broadcast(previous.code);
        }
        const room = rooms.join(message.roomCode, { id: playerId, name: message.name });
        welcome(connection, room);
        broadcast(room.code, playerId);
        return;
      }
      case "rejoin": {
        const { room, player } = rooms.rejoin(message.roomCode, message.token);
        const stale = sockets.get(player.id);
        if (sockets.get(playerId) === socket) sockets.delete(playerId);
        connection.playerId = player.id;
        sockets.set(player.id, socket);
        if (stale && stale !== socket) stale.close();
        welcome(connection, room);
        broadcast(room.code, player.id);
        return;
      }
      case "leave": {
        const room = rooms.leave(playerId);
        if (room) broadcast(room.code);
        return;
      }
      case "setIdentity":
        applyAndBroadcast(connection, rooms.setIdentity(playerId, message.name, message.team, message.role));
        return;
      case "peek":
        broadcast(rooms.setPeek(playerId, message.enabled).code);
        return;
      case "submitClue":
        applyAndBroadcast(connection, rooms.submitClue(playerId, message.word, message.count));
        return;
      case "reveal":
        applyAndBroadcast(connection, rooms.reveal(playerId, message.index));
        return;
      case "endTurn":
        applyAndBroadcast(connection, rooms.endTurn(playerId));
        return;
      case "undo":
        applyAndBroadcast(connection, rooms.undo(playerId));
        return;
      case "newRound":
        applyAndBroadcast(connection, rooms.startNewRound(playerId));
        return;
      case "setPack":
        applyAndBroadcast(connection, rooms.setPack(playerId, message.pack));
        return;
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

function welcome({ socket, playerId }: Connection, room: Room): void {
  send(socket, {
    type: "welcome",
    playerId,
    roomCode: room.code,
    token: room.players.get(playerId)!.token,
    ...rooms.viewFor(room, playerId),
  });
}

function applyAndBroadcast({ socket, playerId }: Connection, { room, error }: RoomResult): void {
  if (error) {
    // Send the real state first, so a client that updated early goes back to it.
    send(socket, { type: "state", ...rooms.viewFor(room, playerId) });
    send(socket, { type: "error", message: error });
    return;
  }
  broadcast(room.code);
}

function broadcast(roomCode: string, exceptPlayerId?: string): void {
  const room = rooms.get(roomCode);
  if (!room) return;
  for (const player of room.players.values()) {
    if (!player.connected || player.id === exceptPlayerId) continue;
    const socket = sockets.get(player.id);
    if (socket) send(socket, { type: "state", ...rooms.viewFor(room, player.id) });
  }
}

function send(socket: WebSocket, message: ServerMessage): void {
  if (socket.readyState === socket.OPEN) {
    socket.send(JSON.stringify(message));
  }
}
