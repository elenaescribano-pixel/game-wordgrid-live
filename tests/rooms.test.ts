import { describe, expect, it } from "vitest";
import { BUILTIN_PACKS } from "../shared/packs";
import { RoomManager } from "../server/src/rooms";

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
});
