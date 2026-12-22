import { describe, expect, it } from "vitest";
import { BUILTIN_PACKS } from "../shared/packs";
import { createGame } from "../shared/engine";
import { RoomManager, SEAT_TTL_MS } from "../server/src/rooms";

describe("room synchronization", () => {
  it("creates a room, hides the key from operatives, and syncs reveals", () => {
    const rooms = new RoomManager();
    const pack = BUILTIN_PACKS[1]!;
    const room = rooms.create(pack, { id: "host", name: "Host" });
    rooms.join(room.code, { id: "guest", name: "Guest" });

    rooms.setIdentity("host", "Host", "red", "spymaster");
    rooms.setPeek("host", true);
    rooms.setIdentity("guest", "Guest", "red", "operative");

    const spyView = rooms.viewFor(rooms.get(room.code)!, "host");
    const opView = rooms.viewFor(rooms.get(room.code)!, "guest");
    expect(spyView.state.cards.some((card) => card.kind !== "hidden")).toBe(true);
    expect(opView.state.cards.every((card) => card.kind === "hidden")).toBe(true);

    const team = spyView.state.currentTeam;
    rooms.setIdentity("host", "Host", team, "spymaster");
    rooms.setPeek("host", true);
    rooms.setIdentity("guest", "Guest", team, "operative");

    const clue = rooms.submitClue("host", "zephyr", 2);
    expect(clue.error).toBeUndefined();

    const live = rooms.get(room.code)!;
    const target = live.state.cards.findIndex((card) => card.kind === team);
    const reveal = rooms.reveal("guest", target);
    expect(reveal.error).toBeUndefined();

    const hostAfter = rooms.viewFor(rooms.get(room.code)!, "host");
    const guestAfter = rooms.viewFor(rooms.get(room.code)!, "guest");
    expect(hostAfter.state.cards[target]!.revealed).toBe(true);
    expect(guestAfter.state.cards[target]!.revealed).toBe(true);
    expect(guestAfter.state.cards[target]!.kind).toBe(team);
  });

  it("supports undo and a new round for everyone in the room", () => {
    const rooms = new RoomManager();
    const room = rooms.create(BUILTIN_PACKS[0]!, { id: "host", name: "Host" });
    const team = room.state.currentTeam;
    rooms.setIdentity("host", "Host", team, "spymaster");
    rooms.submitClue("host", "zephyr", 1);
    rooms.setIdentity("host", "Host", team, "operative");
    const index = rooms.get(room.code)!.state.cards.findIndex((card) => !card.revealed);
    rooms.reveal("host", index);
    expect(rooms.get(room.code)!.state.cards[index]!.revealed).toBe(true);

    rooms.undo("host");
    expect(rooms.get(room.code)!.state.cards[index]!.revealed).toBe(false);

    rooms.startNewRound("host");
    expect(rooms.get(room.code)!.state.round).toBe(2);
    expect(rooms.get(room.code)!.state.cards.every((card) => !card.revealed)).toBe(true);
  });

  it("deals a key that cannot be recomputed from the public room details", () => {
    const rooms = new RoomManager();
    const pack = BUILTIN_PACKS[0]!;
    const matches = Array.from({ length: 5 }, () => {
      const { code, state } = rooms.create(pack, { id: crypto.randomUUID(), name: "Host" });
      const guess = createGame(code, pack, 1);
      expect(state.cards.map((card) => card.word)).toEqual(guess.cards.map((card) => card.word));
      return state.cards.every((card, i) => card.kind === guess.cards[i]!.kind);
    });
    expect(matches).not.toContain(true);
  });

  it("keeps a player who has seen the key as spymaster until the next round", () => {
    const rooms = new RoomManager();
    const room = rooms.create(BUILTIN_PACKS[0]!, { id: "host", name: "Host" });
    rooms.setIdentity("host", "Host", "red", "spymaster");
    rooms.setPeek("host", true);
    expect(rooms.setIdentity("host", "Host", "red", "operative").error).toMatch(/seen the key/);
    rooms.startNewRound("host");
    expect(rooms.setIdentity("host", "Host", "red", "operative").error).toBeUndefined();
    expect(room.players.get("host")!.role).toBe("operative");
  });

  it("gives a dropped player the same seat back and never shows tokens to others", () => {
    const rooms = new RoomManager();
    const room = rooms.create(BUILTIN_PACKS[0]!, { id: "host", name: "Host" });
    rooms.join(room.code, { id: "guest", name: "Guest" });
    rooms.setIdentity("guest", "Guest", "blue", "operative");
    const token = room.players.get("guest")!.token;
    expect(JSON.stringify(rooms.viewFor(room, "host"))).not.toContain(token);

    rooms.disconnect("guest");
    const { player } = rooms.rejoin(room.code, token);
    expect(player).toMatchObject({ id: "guest", team: "blue", connected: true });
    expect(room.players.size).toBe(2);
    expect(() => rooms.rejoin(room.code, "wrong")).toThrow(/expired/);
  });

  it("lets only the host deal mid-round, and passes the role on while they are away", () => {
    const rooms = new RoomManager();
    const room = rooms.create(BUILTIN_PACKS[0]!, { id: "host", name: "Host" });
    rooms.join(room.code, { id: "guest", name: "Guest" });
    expect(rooms.startNewRound("guest").error).toMatch(/host/);
    expect(rooms.setPack("guest", BUILTIN_PACKS[1]!).error).toMatch(/host/);
    expect(room.state.round).toBe(1);
    rooms.disconnect("host");
    expect(rooms.startNewRound("guest").error).toBeUndefined();
    expect(room.state.round).toBe(2);
  });

  it("closes empty rooms at once when players leave, and after a while when they drop", () => {
    let now = 0;
    const rooms = new RoomManager(Math.random, () => now);
    const left = rooms.create(BUILTIN_PACKS[0]!, { id: "a", name: "A" });
    rooms.leave("a");
    expect(rooms.get(left.code)).toBeUndefined();

    const dropped = rooms.create(BUILTIN_PACKS[0]!, { id: "b", name: "B" });
    rooms.disconnect("b");
    now = SEAT_TTL_MS;
    rooms.sweep();
    expect(rooms.get(dropped.code)).toBeDefined();
    now += 1;
    rooms.sweep();
    expect(rooms.listCodes()).toEqual([]);
  });
});
