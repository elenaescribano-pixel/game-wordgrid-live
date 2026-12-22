export type Team = "red" | "blue";
export type CardKind = Team | "neutral" | "hazard";
export type Role = "operative" | "spymaster";
export type Phase = "clue" | "guess" | "ended";
export type ConnectionMode = "live" | "local";
export type JoinResult = "ok" | "rejected" | "offline";

export interface Card {
  index: number;
  word: string;
  kind: CardKind | "hidden";
  revealed: boolean;
}

export interface Clue {
  word: string;
  count: number;
  team: Team;
}

export interface LogEntry {
  id: string;
  at: number;
  text: string;
}

export interface GameSnapshot {
  roomCode: string;
  round: number;
  packId: string;
  packName: string;
  cards: Card[];
  startingTeam: Team;
  currentTeam: Team;
  phase: Phase;
  currentClue: Clue | null;
  guessesRemaining: number | null;
  remaining: Record<Team, number>;
  winner: Team | null;
  hazardHit: boolean;
  log: LogEntry[];
}

export interface GameState extends GameSnapshot {
  undoStack: GameSnapshot[];
}

export interface WordPack {
  id: string;
  name: string;
  description: string;
  words: string[];
  builtin: boolean;
}

export interface PlayerPresence {
  id: string;
  name: string;
  team: Team | null;
  role: Role;
  connected: boolean;
  host: boolean;
}

export type ClientMessage =
  | { type: "create"; name: string; pack: WordPack }
  | { type: "join"; roomCode: string; name: string }
  | { type: "rejoin"; roomCode: string; token: string }
  | { type: "leave" }
  | { type: "setIdentity"; name: string; team: Team | null; role: Role }
  | { type: "submitClue"; word: string; count: number }
  | { type: "reveal"; index: number }
  | { type: "endTurn" }
  | { type: "undo" }
  | { type: "newRound" }
  | { type: "setPack"; pack: WordPack }
  | { type: "peek"; enabled: boolean };

export type ServerMessage =
  | {
      type: "welcome";
      playerId: string;
      roomCode: string;
      /** Private to this player. Lets them take their seat back after a dropped connection. */
      token: string;
      state: GameState;
      players: PlayerPresence[];
      peek: boolean;
    }
  | { type: "state"; state: GameState; players: PlayerPresence[]; peek: boolean }
  | { type: "error"; message: string };

export const BOARD_SIZE = 25;
export const STARTING_TEAM_CARDS = 9;
export const SECOND_TEAM_CARDS = 8;
export const NEUTRAL_CARDS = 7;
export const HAZARD_CARDS = 1;
export const MIN_PACK_WORDS = 25;
export const MAX_UNDO = 40;
