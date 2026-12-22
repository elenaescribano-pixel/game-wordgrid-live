import {
  createGame,
  endTurn,
  generateRoomCode,
  isValidRoomCode,
  newRound,
  normalizeRoomCode,
  redactForRole,
  revealCard,
  secureRandom,
  submitClue,
  undo,
  validatePack,
  type GameState,
  type PlayerPresence,
  type Role,
  type Team,
  type WordPack,
} from "../../shared/index";

/** How long a dropped player keeps their seat, and an empty room stays open. */
export const SEAT_TTL_MS = 30 * 60 * 1000;

export interface RoomPlayer {
  id: string;
  token: string;
  name: string;
  team: Team | null;
  role: Role;
  connected: boolean;
  lastSeen: number;
  peek: boolean;
  /** Has looked at this round's key, so cannot go back to guessing until the next one. */
  sawKey: boolean;
}

export interface Room {
  code: string;
  hostId: string;
  pack: WordPack;
  state: GameState;
  players: Map<string, RoomPlayer>;
}

export interface RoomView {
  state: GameState;
  players: PlayerPresence[];
  peek: boolean;
}

export interface RoomResult {
  room: Room;
  error?: string;
}

export class RoomManager {
  private rooms = new Map<string, Room>();

  constructor(
    private readonly random: () => number = secureRandom,
    private readonly now: () => number = Date.now,
  ) {}

  listCodes(): string[] {
    return [...this.rooms.keys()];
  }

  get(code: string): Room | undefined {
    return this.rooms.get(normalizeRoomCode(code));
  }

  create(pack: WordPack, host: { id: string; name: string }): Room {
    const checked = checkPack(pack);
    let code = generateRoomCode(this.random);
    while (this.rooms.has(code)) code = generateRoomCode(this.random);

    const room: Room = {
      code,
      hostId: host.id,
      pack: checked,
      state: createGame(code, checked, 1, this.random),
      players: new Map(),
    };
    room.players.set(host.id, this.newPlayer(host));
    this.rooms.set(code, room);
    return room;
  }

  join(code: string, player: { id: string; name: string }): Room {
    const room = this.requireRoom(code);
    room.players.set(player.id, this.newPlayer(player));
    return room;
  }

  /** Gives a dropped player their seat back, with the same id, team, and role. */
  rejoin(code: string, token: string): { room: Room; player: RoomPlayer } {
    const room = this.requireRoom(code);
    const player = [...room.players.values()].find((item) => item.token === token);
    if (!player) throw new Error("Your seat in that room has expired. Join again with the room code.");
    player.connected = true;
    player.lastSeen = this.now();
    return { room, player };
  }

  /** The connection dropped. The seat is kept so the player can rejoin. */
  disconnect(playerId: string): Room | undefined {
    const room = this.findPlayerRoom(playerId);
    const player = room?.players.get(playerId);
    if (!room || !player) return undefined;
    player.connected = false;
    player.peek = false;
    player.lastSeen = this.now();
    return room;
  }

  /** The player chose to go. Their seat is freed, and an empty room closes. */
  leave(playerId: string): Room | undefined {
    const room = this.findPlayerRoom(playerId);
    if (!room) return undefined;
    this.removePlayer(room, playerId);
    return this.rooms.get(room.code);
  }

  /** Frees seats that have been away too long. Returns the rooms that changed and are still open. */
  sweep(): Room[] {
    const changed: Room[] = [];
    for (const room of [...this.rooms.values()]) {
      const expired = [...room.players.values()].filter(
        (player) => !player.connected && this.now() - player.lastSeen > SEAT_TTL_MS,
      );
      for (const player of expired) this.removePlayer(room, player.id);
      if (expired.length > 0 && this.rooms.has(room.code)) changed.push(room);
    }
    return changed;
  }

  setIdentity(playerId: string, name: string, team: Team | null, role: Role): RoomResult {
    const { room, player } = this.requirePlayer(playerId);
    const nextTeam = team === "red" || team === "blue" ? team : null;
    const nextRole: Role = role === "spymaster" ? "spymaster" : "operative";
    if (player.sawKey && room.state.phase !== "ended") {
      if (nextRole !== "spymaster") {
        return { room, error: "You have seen the key, so you stay spymaster until the next round." };
      }
    }
    player.name = sanitizeName(name);
    player.team = nextTeam;
    player.role = nextRole;
    if (nextRole !== "spymaster") player.peek = false;
    return { room };
  }

  setPeek(playerId: string, enabled: boolean): Room {
    const { room, player } = this.requirePlayer(playerId);
    player.peek = Boolean(enabled) && player.role === "spymaster";
    if (player.peek) player.sawKey = true;
    return room;
  }

  submitClue(playerId: string, word: string, count: number): RoomResult {
    const { room, player } = this.requirePlayer(playerId);
    if (!player.team) return { room, error: "Join a team before giving a clue." };
    if (player.role !== "spymaster") return { room, error: "Only a spymaster can submit a clue." };
    return this.apply(room, submitClue(room.state, player.team, word, count));
  }

  reveal(playerId: string, index: number): RoomResult {
    const { room, player } = this.requirePlayer(playerId);
    if (!player.team) return { room, error: "Join a team before revealing a card." };
    if (player.role !== "operative") return { room, error: "Spymasters cannot reveal cards." };
    return this.apply(room, revealCard(room.state, player.team, index));
  }

  endTurn(playerId: string): RoomResult {
    const { room, player } = this.requirePlayer(playerId);
    if (!player.team) return { room, error: "Join a team before ending a turn." };
    return this.apply(room, endTurn(room.state, player.team));
  }

  undo(playerId: string): RoomResult {
    const { room, player } = this.requirePlayer(playerId);
    if (!player.team) return { room, error: "Join a team before undoing a move." };
    return this.apply(room, undo(room.state));
  }

  startNewRound(playerId: string): RoomResult {
    const { room, player } = this.requirePlayer(playerId);
    const error = this.dealError(room, player);
    if (error) return { room, error };
    const result = this.apply(room, newRound(room.state, room.pack, this.random));
    this.forgetKey(room);
    return result;
  }

  setPack(playerId: string, pack: WordPack): RoomResult {
    const { room, player } = this.requirePlayer(playerId);
    const error = this.dealError(room, player);
    if (error) return { room, error };
    room.pack = checkPack(pack);
    room.state = createGame(room.code, room.pack, room.state.round + 1, this.random);
    this.forgetKey(room);
    return { room };
  }

  viewFor(room: Room, playerId: string): RoomView {
    const viewer = room.players.get(playerId);
    const canSeeKey = Boolean(viewer?.role === "spymaster" && viewer.peek);
    const hostId = currentHostId(room);
    return {
      state: redactForRole(room.state, canSeeKey),
      // Listed field by field so a private one, such as the token, is never sent by accident.
      players: [...room.players.values()].map(({ id, name, team, role, connected }) => ({
        id,
        name,
        team,
        role,
        connected,
        host: id === hostId,
      })),
      peek: canSeeKey,
    };
  }

  /** The host can deal at any time. Anyone on a team can once the round is over. */
  private dealError(room: Room, player: RoomPlayer): string | undefined {
    if (player.id === currentHostId(room)) return undefined;
    if (room.state.phase !== "ended") return "Only the host can deal again before the round ends.";
    if (!player.team) return "Join a team before dealing a new round.";
    return undefined;
  }

  private apply(room: Room, result: { ok: boolean; state: GameState; error?: string }): RoomResult {
    if (!result.ok) return { room, error: result.error };
    room.state = result.state;
    return { room };
  }

  private forgetKey(room: Room): void {
    for (const player of room.players.values()) {
      player.peek = false;
      player.sawKey = false;
    }
  }

  private newPlayer({ id, name }: { id: string; name: string }): RoomPlayer {
    return {
      id,
      token: crypto.randomUUID(),
      name: sanitizeName(name),
      team: null,
      role: "operative",
      connected: true,
      lastSeen: this.now(),
      peek: false,
      sawKey: false,
    };
  }

  private removePlayer(room: Room, playerId: string): void {
    room.players.delete(playerId);
    if (room.players.size === 0) this.rooms.delete(room.code);
  }

  private requireRoom(code: string): Room {
    const normalized = normalizeRoomCode(String(code));
    if (!isValidRoomCode(normalized)) throw new Error("Enter a valid room code.");
    const room = this.rooms.get(normalized);
    if (!room) throw new Error("That room was not found. Check the code and try again.");
    return room;
  }

  private findPlayerRoom(playerId: string): Room | undefined {
    return [...this.rooms.values()].find((room) => room.players.has(playerId));
  }

  private requirePlayer(playerId: string): { room: Room; player: RoomPlayer } {
    const room = this.findPlayerRoom(playerId);
    const player = room?.players.get(playerId);
    if (!room || !player) throw new Error("You are not in a room.");
    return { room, player };
  }
}

/** The room creator, or the longest-standing connected player while they are away. */
function currentHostId(room: Room): string | undefined {
  if (room.players.get(room.hostId)?.connected) return room.hostId;
  return [...room.players.values()].find((player) => player.connected)?.id;
}

function checkPack(pack: WordPack): WordPack {
  const validation = validatePack(pack);
  if (!validation.ok) throw new Error(validation.errors[0] ?? "Invalid word pack.");
  return { ...pack, words: validation.words, builtin: Boolean(pack.builtin) };
}

function sanitizeName(name: unknown): string {
  const cleaned = String(name ?? "").trim().replace(/\s+/g, " ").slice(0, 24);
  return cleaned || "Player";
}
