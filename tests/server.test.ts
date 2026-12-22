import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { BUILTIN_PACKS } from "../shared/packs";
import type { ClientMessage, ServerMessage } from "../shared/types";

type Welcome = Extract<ServerMessage, { type: "welcome" }>;

let server: ChildProcess;
let port: number;

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() => resolve(typeof address === "object" && address ? address.port : 0));
    });
  });
}

class Client {
  private inbox: ServerMessage[] = [];
  private waiting: (() => void)[] = [];

  private constructor(readonly socket: WebSocket) {
    socket.on("message", (raw) => {
      this.inbox.push(JSON.parse(raw.toString()) as ServerMessage);
      for (const wake of this.waiting.splice(0)) wake();
    });
  }

  static open(): Promise<Client> {
    const client = new Client(new WebSocket(`ws://127.0.0.1:${port}/ws`));
    return new Promise((resolve, reject) => {
      client.socket.on("open", () => resolve(client));
      client.socket.on("error", reject);
    });
  }

  send(message: ClientMessage): void {
    this.socket.send(JSON.stringify(message));
  }

  async next(match: (message: ServerMessage) => boolean): Promise<ServerMessage> {
    for (;;) {
      const index = this.inbox.findIndex(match);
      if (index >= 0) return this.inbox.splice(0, index + 1).at(-1)!;
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    }
  }

  async welcome(message: ClientMessage): Promise<Welcome> {
    this.send(message);
    return (await this.next((reply) => reply.type === "welcome")) as Welcome;
  }
}

beforeAll(async () => {
  port = await freePort();
  server = spawn(process.execPath, ["--import", "tsx", path.resolve("server/src/index.ts")], {
    env: { ...process.env, PORT: String(port), HOST: "127.0.0.1" },
  });
  await new Promise<void>((resolve) => server.stdout!.once("data", () => resolve()));
}, 20_000);

afterAll(() => {
  server.kill();
});

describe("room server", () => {
  it("refuses an unknown room code", async () => {
    const client = await Client.open();
    client.send({ type: "join", roomCode: "ZZZZZ", name: "Lost" });
    expect(await client.next(() => true)).toMatchObject({ type: "error", message: expect.stringMatching(/not found/) });
    client.socket.close();
  });

  it("returns a dropped player to their team through a new connection", async () => {
    const host = await Client.open();
    const { roomCode } = await host.welcome({ type: "create", name: "Host", pack: BUILTIN_PACKS[0]! });
    const guest = await Client.open();
    const seat = await guest.welcome({ type: "join", roomCode, name: "Guest" });
    guest.send({ type: "setIdentity", name: "Guest", team: "blue", role: "operative" });
    await host.next((reply) => reply.type === "state" && reply.players.some((player) => player.team === "blue"));

    guest.socket.terminate();
    await host.next((reply) => reply.type === "state" && reply.players.some((player) => !player.connected));

    const back = await Client.open();
    const again = await back.welcome({ type: "rejoin", roomCode, token: seat.token });
    expect(again.playerId).toBe(seat.playerId);
    expect(again.players).toHaveLength(2);
    expect(again.players.find((player) => player.id === seat.playerId)).toMatchObject({
      team: "blue",
      connected: true,
    });
    host.socket.close();
    back.socket.close();
  });

  it("does not pile up rooms, and survives an oversized message", async () => {
    const rooms = async () => ((await (await fetch(`http://127.0.0.1:${port}/health`)).json()) as { rooms: number }).rooms;
    const before = await rooms();
    const client = await Client.open();
    for (let i = 0; i < 20; i += 1) {
      await client.welcome({ type: "create", name: "Busy", pack: BUILTIN_PACKS[0]! });
    }
    expect(await rooms()).toBe(before + 1);

    const closed = new Promise((resolve) => client.socket.once("close", resolve));
    client.socket.on("error", () => {});
    client.socket.send("x".repeat(100_000));
    await closed;
    expect(await rooms()).toBe(before + 1);
  });
});
