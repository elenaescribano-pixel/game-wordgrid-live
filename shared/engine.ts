import { generateBoard, remainingForTeam } from "./board";
import { WORD_CHARS, foldAccents, normalizeWord } from "./packs";
import type { Clue, GameSnapshot, GameState, LogEntry, Team, WordPack } from "./types";
import { MAX_UNDO } from "./types";

export interface EngineResult {
  ok: boolean;
  state: GameState;
  error?: string;
}

function nowId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function log(state: GameState, text: string): LogEntry[] {
  const entry: LogEntry = { id: nowId("log"), at: Date.now(), text };
  return [...state.log, entry].slice(-80);
}

function snapshot(state: GameState): GameSnapshot {
  return {
    roomCode: state.roomCode,
    round: state.round,
    packId: state.packId,
    packName: state.packName,
    cards: state.cards.map((card) => ({ ...card })),
    startingTeam: state.startingTeam,
    currentTeam: state.currentTeam,
    phase: state.phase,
    currentClue: state.currentClue ? { ...state.currentClue } : null,
    guessesRemaining: state.guessesRemaining,
    remaining: { ...state.remaining },
    winner: state.winner,
    hazardHit: state.hazardHit,
    log: state.log.map((entry) => ({ ...entry })),
  };
}

function withUndo(state: GameState): GameSnapshot[] {
  return [...state.undoStack, snapshot(state)].slice(-MAX_UNDO);
}

function refreshRemaining(state: GameState): GameState {
  return {
    ...state,
    remaining: {
      red: remainingForTeam(state.cards, "red"),
      blue: remainingForTeam(state.cards, "blue"),
    },
  };
}

function otherTeam(team: Team): Team {
  return team === "red" ? "blue" : "red";
}

function fail(state: GameState, error: string): EngineResult {
  return { ok: false, state, error };
}

export function createGame(
  roomCode: string,
  pack: WordPack,
  round = 1,
  keyRandom?: () => number,
): GameState {
  const board = generateBoard(roomCode, round, pack.id, pack.words, keyRandom);
  const remaining = {
    red: remainingForTeam(board.cards, "red"),
    blue: remainingForTeam(board.cards, "blue"),
  };
  return {
    roomCode: roomCode.trim().toUpperCase(),
    round,
    packId: pack.id,
    packName: pack.name,
    cards: board.cards,
    startingTeam: board.startingTeam,
    currentTeam: board.startingTeam,
    phase: "clue",
    currentClue: null,
    guessesRemaining: null,
    remaining,
    winner: null,
    hazardHit: false,
    log: [
      {
        id: nowId("log"),
        at: Date.now(),
        text: `Round ${round} starts. ${capitalize(board.startingTeam)} gives the first clue.`,
      },
    ],
    undoStack: [],
  };
}

const CLUE_PATTERN = new RegExp(`^[${WORD_CHARS}][${WORD_CHARS}'-]*$`);

export function validateClue(state: GameState, word: string, count: number): string | null {
  const clue = normalizeWord(word);
  if (!clue) return "Enter a clue word.";
  if (/\s/.test(clue)) return "A clue must be a single word.";
  if (clue.length > 24) return "Clue must be 24 characters or fewer.";
  if (!CLUE_PATTERN.test(clue)) {
    return "Clue may only contain letters, numbers, apostrophes, and hyphens.";
  }
  if (!Number.isInteger(count) || count < 0 || count > 9) {
    return "Clue number must be an integer from 0 to 9.";
  }
  const boardWords = new Set(state.cards.map((card) => foldAccents(card.word)));
  if (boardWords.has(foldAccents(clue))) return "Clue cannot be a word currently on the board.";
  return null;
}

export function submitClue(state: GameState, team: Team, word: string, count: number): EngineResult {
  if (state.phase === "ended") return fail(state, "This round is already over.");
  if (state.phase !== "clue") return fail(state, "Wait for the current guessing turn to finish.");
  if (team !== state.currentTeam) return fail(state, "It is not your team's turn to give a clue.");

  const error = validateClue(state, word, count);
  if (error) return fail(state, error);

  const clue: Clue = { word: normalizeWord(word), count, team };
  const guessesRemaining = count === 0 ? null : count + 1;
  const next: GameState = {
    ...state,
    undoStack: withUndo(state),
    phase: "guess",
    currentClue: clue,
    guessesRemaining,
    log: log(
      state,
      `${capitalize(team)} clue: ${clue.word} ${count === 0 ? "∞" : count}.`,
    ),
  };
  return { ok: true, state: next };
}

export function revealCard(state: GameState, team: Team, index: number): EngineResult {
  if (state.phase === "ended") return fail(state, "This round is already over.");
  if (state.phase !== "guess") return fail(state, "A clue must be given before revealing cards.");
  if (team !== state.currentTeam) return fail(state, "It is not your team's turn to guess.");
  if (!Number.isInteger(index) || index < 0 || index >= state.cards.length) {
    return fail(state, "That card is not on the board.");
  }

  const card = state.cards[index]!;
  if (card.revealed) return fail(state, "That card is already revealed.");
  if (card.kind === "hidden") return fail(state, "Card identity is not available.");

  const cards = state.cards.map((item) => (item.index === index ? { ...item, revealed: true } : item));
  let next: GameState = refreshRemaining({
    ...state,
    undoStack: withUndo(state),
    cards,
  });

  if (card.kind === "hazard") {
    const winner = otherTeam(team);
    next = {
      ...next,
      phase: "ended",
      winner,
      hazardHit: true,
      guessesRemaining: null,
      log: log(next, `${capitalize(team)} revealed the hazard card. ${capitalize(winner)} wins.`),
    };
    return { ok: true, state: next };
  }

  if (next.remaining.red === 0 || next.remaining.blue === 0) {
    const winner: Team = next.remaining.red === 0 ? "red" : "blue";
    next = {
      ...next,
      phase: "ended",
      winner,
      guessesRemaining: null,
      log: log(next, `${capitalize(winner)} found every team card and wins.`),
    };
    return { ok: true, state: next };
  }

  if (card.kind === team) {
    const remainingGuesses =
      next.guessesRemaining === null ? null : next.guessesRemaining - 1;
    if (remainingGuesses === 0) {
      next = endGuessing(next, `${capitalize(team)} used every allowed guess.`);
    } else {
      next = {
        ...next,
        guessesRemaining: remainingGuesses,
        log: log(next, `${capitalize(team)} found ${card.word}.`),
      };
    }
    return { ok: true, state: next };
  }

  const reason =
    card.kind === "neutral"
      ? `${card.word} is neutral.`
      : `${card.word} belongs to ${capitalize(card.kind)}.`;
  next = endGuessing(next, `${capitalize(team)} revealed ${card.word}. ${reason} Turn passes.`);
  return { ok: true, state: next };
}

export function endTurn(state: GameState, team: Team): EngineResult {
  if (state.phase === "ended") return fail(state, "This round is already over.");
  if (state.phase !== "guess") return fail(state, "There is no guessing turn to end.");
  if (team !== state.currentTeam) return fail(state, "Only the active team can end the turn.");
  return {
    ok: true,
    state: endGuessing(
      { ...state, undoStack: withUndo(state) },
      `${capitalize(team)} ended the turn.`,
    ),
  };
}

export function undo(state: GameState): EngineResult {
  const previous = state.undoStack[state.undoStack.length - 1];
  if (!previous) return fail(state, "There is nothing to undo.");
  return {
    ok: true,
    state: {
      ...previous,
      cards: previous.cards.map((card) => ({ ...card })),
      remaining: { ...previous.remaining },
      log: [...previous.log, { id: nowId("log"), at: Date.now(), text: "Last action undone." }],
      undoStack: state.undoStack.slice(0, -1),
    },
  };
}

export function newRound(state: GameState, pack: WordPack, keyRandom?: () => number): EngineResult {
  const next = createGame(state.roomCode, pack, state.round + 1, keyRandom);
  return {
    ok: true,
    state: {
      ...next,
      log: [
        {
          id: nowId("log"),
          at: Date.now(),
          text: `Round ${next.round} dealt from ${pack.name}.`,
        },
        ...next.log,
      ],
    },
  };
}

function redactCards(cards: GameState["cards"]): GameState["cards"] {
  return cards.map((card) => (card.revealed ? card : { ...card, kind: "hidden" as const }));
}

export function redactForRole(state: GameState, spymaster: boolean): GameState {
  if (spymaster) return state;
  return {
    ...state,
    cards: redactCards(state.cards),
    undoStack: state.undoStack.map((entry) => ({
      ...entry,
      cards: redactCards(entry.cards),
    })),
  };
}

function endGuessing(state: GameState, text: string): GameState {
  return {
    ...state,
    currentTeam: otherTeam(state.currentTeam),
    phase: "clue",
    currentClue: null,
    guessesRemaining: null,
    log: log(state, text),
  };
}

function capitalize(team: Team | string): string {
  return team.charAt(0).toUpperCase() + team.slice(1);
}

export function publicState(state: GameState): GameState {
  return {
    ...state,
    undoStack: state.undoStack.map((entry) => ({
      ...entry,
      cards: entry.cards.map((card) => ({ ...card })),
    })),
  };
}
