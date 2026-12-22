import { describe, expect, it } from "vitest";
import { createGame, endTurn, newRound, revealCard, submitClue, undo, validateClue } from "../shared/engine";
import { BUILTIN_PACKS } from "../shared/packs";
import type { GameState, Team } from "../shared/types";

const pack = BUILTIN_PACKS[0]!;

function game(): GameState {
  return createGame("TEST", pack, 1);
}

function firstIndex(state: GameState, kind: string): number {
  return state.cards.findIndex((card) => card.kind === kind && !card.revealed);
}

describe("game state machine", () => {
  it("rejects clues that appear on the board or are multi-word", () => {
    const state = game();
    expect(validateClue(state, state.cards[0]!.word, 2)).toMatch(/board/);
    expect(validateClue(state, "two words", 2)).toMatch(/single word/);
    expect(validateClue(state, "orbit", 12)).toMatch(/0 to 9/);
    expect(validateClue(state, "zephyr", 2)).toBeNull();
  });

  it("treats a clue as a board word even without its accent", () => {
    const words = ["Malasaña", ...Array.from({ length: 24 }, (_, i) => `WORD${i}`)];
    const state = createGame("TEST", { ...pack, id: "madrid", words });
    expect(validateClue(state, "malasana", 1)).toMatch(/board/);
    expect(validateClue(state, "corazón", 1)).toBeNull();
  });

  it("accepts a clue and opens the guessing phase", () => {
    const state = game();
    const result = submitClue(state, state.currentTeam, "zephyr", 2);
    expect(result.ok).toBe(true);
    expect(result.state.phase).toBe("guess");
    expect(result.state.currentClue?.word).toBe("ZEPHYR");
    expect(result.state.guessesRemaining).toBe(3);
  });

  it("keeps the turn after a correct team card", () => {
    let state = game();
    const team = state.currentTeam;
    state = submitClue(state, team, "zephyr", 2).state;
    const index = firstIndex(state, team);
    const result = revealCard(state, team, index);
    expect(result.ok).toBe(true);
    expect(result.state.currentTeam).toBe(team);
    expect(result.state.phase).toBe("guess");
    expect(result.state.cards[index]!.revealed).toBe(true);
  });

  it("switches turns after a neutral or opposing card", () => {
    let state = game();
    const team = state.currentTeam;
    state = submitClue(state, team, "zephyr", 2).state;
    const neutral = revealCard(state, team, firstIndex(state, "neutral"));
    expect(neutral.state.currentTeam).not.toBe(team);
    expect(neutral.state.phase).toBe("clue");

    state = submitClue(neutral.state, neutral.state.currentTeam, "quokka", 1).state;
    const opponent: Team = state.currentTeam === "red" ? "blue" : "red";
    const miss = revealCard(state, state.currentTeam, firstIndex(state, opponent));
    expect(miss.state.phase).toBe("clue");
    expect(miss.state.currentTeam).toBe(opponent);
  });

  it("ends the round immediately when the hazard card is revealed", () => {
    let state = game();
    const team = state.currentTeam;
    state = submitClue(state, team, "zephyr", 1).state;
    const result = revealCard(state, team, firstIndex(state, "hazard"));
    expect(result.state.phase).toBe("ended");
    expect(result.state.hazardHit).toBe(true);
    expect(result.state.winner).toBe(team === "red" ? "blue" : "red");
  });

  it("detects a win when a team reveals its last card", () => {
    let state = game();
    const team = state.currentTeam;
    const own = state.cards.filter((card) => card.kind === team);
    for (const card of own) {
      if (state.phase === "clue") {
        state = submitClue(state, team, `clue${card.index}`, 9).state;
      }
      state = revealCard(state, team, card.index).state;
    }
    expect(state.phase).toBe("ended");
    expect(state.winner).toBe(team);
  });

  it("undoes the last action and can start a new round", () => {
    let state = game();
    const team = state.currentTeam;
    state = submitClue(state, team, "zephyr", 1).state;
    const revealed = revealCard(state, team, firstIndex(state, team)).state;
    const restored = undo(revealed);
    expect(restored.ok).toBe(true);
    expect(restored.state.cards.every((card) => !card.revealed)).toBe(true);
    expect(restored.state.phase).toBe("guess");

    const ended = endTurn(restored.state, team);
    expect(ended.state.phase).toBe("clue");

    const next = newRound(ended.state, pack);
    expect(next.state.round).toBe(2);
    expect(next.state.cards.every((card) => !card.revealed)).toBe(true);
  });
});
