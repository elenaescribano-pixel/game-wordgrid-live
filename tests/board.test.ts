import { describe, expect, it } from "vitest";
import { countKinds, dealWords, generateBoard } from "../shared/board";
import { BUILTIN_PACKS } from "../shared/packs";

describe("seeded board generation", () => {
  const pack = BUILTIN_PACKS[0]!;

  it("is deterministic for the same room, round, and pack", () => {
    const a = generateBoard("KITE", 1, pack.id, pack.words);
    const b = generateBoard("KITE", 1, pack.id, pack.words);
    expect(a.cards.map((card) => card.word)).toEqual(b.cards.map((card) => card.word));
    expect(a.cards.map((card) => card.kind)).toEqual(b.cards.map((card) => card.kind));
    expect(a.startingTeam).toBe(b.startingTeam);
    expect(a.seed).toBe(b.seed);
  });

  it("changes when the round or room changes", () => {
    const base = generateBoard("KITE", 1, pack.id, pack.words);
    const nextRound = generateBoard("KITE", 2, pack.id, pack.words);
    const otherRoom = generateBoard("MOON", 1, pack.id, pack.words);
    expect(nextRound.cards.map((card) => card.word).join()).not.toBe(base.cards.map((card) => card.word).join());
    expect(otherRoom.seed).not.toBe(base.seed);
  });

  it("does not repeat a word until the pack runs out", () => {
    const seen = [1, 2, 3].flatMap((round) => dealWords("KITE", round, pack.id, pack.words));
    expect(new Set(seen).size).toBe(75);
  });

  it("never repeats a word from one round to the next, even after a reshuffle", () => {
    for (let round = 1; round <= 30; round += 1) {
      const current = new Set(dealWords("KITE", round, pack.id, pack.words));
      const next = dealWords("KITE", round + 1, pack.id, pack.words);
      expect(next.filter((word) => current.has(word))).toEqual([]);
    }
  });

  it("deals 25 unique words with a 9/8/7/1 key", () => {
    const board = generateBoard("ROOM", 3, pack.id, pack.words);
    expect(board.cards).toHaveLength(25);
    expect(new Set(board.cards.map((card) => card.word)).size).toBe(25);
    const counts = countKinds(board.cards);
    expect(counts.hazard).toBe(1);
    expect(counts.neutral).toBe(7);
    expect(counts[board.startingTeam]).toBe(9);
    expect(counts[board.startingTeam === "red" ? "blue" : "red"]).toBe(8);
  });
});
