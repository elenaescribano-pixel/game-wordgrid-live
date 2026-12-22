import {
  createGame,
  endTurn,
  generateRoomCode,
  isValidRoomCode,
  newRound,
  normalizeRoomCode,
  redactForRole,
  revealCard,
  submitClue,
  undo,
  validatePack,
  type GameState,
  type PlayerPresence,
  type Role,
  type Team,
  type WordPack,
} from "../../shared/index";

export interface RoomPlayer extends PlayerPresence {
  peek: boolean;
}

export interface Room {
  code: string;
  pack: WordPack;
  state: GameState;
  players: Map<string, RoomPlayer>;
}

export class RoomManager {
  private rooms = new Map<string, Room>();

  listCodes(): string[] {
    return [...this.rooms.keys()];
  }

  get(code: string): Room | undefined {
    return this.rooms.get(normalizeRoomCode(code));
  }

  create(pack: WordPack, host: { id: string; name: string }): Room {
    const validation = validatePack(pack);
    if (!validation.ok) {
      throw new Error(validation.errors[0] ?? "Invalid word pack.");
    }
    let code = generateRoomCode();
    while (this.rooms.has(code)) code = generateRoomCode();

    const room: Room = {
      code,
      pack: { ...pack, words: validation.words, builtin: Boolean(pack.builtin) },
      state: createGame(code, { ...pack, words: validation.words }),
      players: new Map(),
    };
    room.players.set(host.id, {
      id: host.id,
      name: sanitizeName(host.name),
      team: null,
      role: "operative",
      connected: true,
      peek: false,
    });
    this.rooms.set(code, room);
    return room;
  }

  join(code: string, player: { id: string; name: string }): Room {
    const room = this.requireRoom(code);
    room.players.set(player.id, {
      id: player.id,
      name: sanitizeName(player.name),
      team: null,
      role: "operative",
      connected: true,
      peek: false,
    });
    return room;
  }

  disconnect(playerId: string): Room | undefined {
    for (const room of this.rooms.values()) {
      const player = room.players.get(playerId);
      if (!player) continue;
      player.connected = false;
      player.peek = false;
      const anyoneConnected = [...room.players.values()].some((item) => item.connected);
      if (!anyoneConnected) {
        this.rooms.delete(room.code);
        return undefined;
      }
      return room;
    }
    return undefined;
  }

  setIdentity(playerId: string, name: string, team: Team | null, role: Role): Room {
    const room = this.requirePlayerRoom(playerId);
    const player = room.players.get(playerId)!;
    player.name = sanitizeName(name);
    player.team = team;
    player.role = role;
    if (role !== "spymaster") player.peek = false;
    return room;
  }

  setPeek(playerId: string, enabled: boolean): Room {
    const room = this.requirePlayerRoom(playerId);
    const player = room.players.get(playerId)!;
    player.peek = enabled && player.role === "spymaster";
    return room;
  }

  submitClue(playerId: string, word: string, count: number): { room: Room; error?: string } {
    const room = this.requirePlayerRoom(playerId);
    const player = room.players.get(playerId)!;
    if (!player.team) return { room, error: "Join a team before giving a clue." };
    if (player.role !== "spymaster") return { room, error: "Only a spymaster can submit a clue." };
    const result = submitClue(room.state, player.team, word, count);
    if (!result.ok) return { room, error: result.error };
    room.state = result.state;
    return { room };
  }

  reveal(playerId: string, index: number): { room: Room; error?: string } {
    const room = this.requirePlayerRoom(playerId);
    const player = room.players.get(playerId)!;
    if (!player.team) return { room, error: "Join a team before revealing a card." };
    if (player.role !== "operative") return { room, error: "Spymasters cannot reveal cards." };
    const result = revealCard(room.state, player.team, index);
    if (!result.ok) return { room, error: result.error };
    room.state = result.state;
    return { room };
  }

  endTurn(playerId: string): { room: Room; error?: string } {
    const room = this.requirePlayerRoom(playerId);
    const player = room.players.get(playerId)!;
    if (!player.team) return { room, error: "Join a team before ending a turn." };
    const result = endTurn(room.state, player.team);
    if (!result.ok) return { room, error: result.error };
    room.state = result.state;
    return { room };
  }

  undo(playerId: string): { room: Room; error?: string } {
    const room = this.requirePlayerRoom(playerId);
    const result = undo(room.state);
    if (!result.ok) return { room, error: result.error };
    room.state = result.state;
    return { room };
  }

  startNewRound(playerId: string): { room: Room; error?: string } {
    const room = this.requirePlayerRoom(playerId);
    const result = newRound(room.state, room.pack);
    if (!result.ok) return { room, error: result.error };
    room.state = result.state;
    for (const player of room.players.values()) player.peek = false;
    return { room };
  }

  setPack(playerId: string, pack: WordPack): { room: Room; error?: string } {
    const room = this.requirePlayerRoom(playerId);
    const validation = validatePack(pack);
    if (!validation.ok) return { room, error: validation.errors[0] };
    room.pack = { ...pack, words: validation.words };
    room.state = createGame(room.code, room.pack, room.state.round + 1);
    for (const player of room.players.values()) player.peek = false;
    return { room };
  }

  viewFor(room: Room, playerId: string): { state: GameState; players: PlayerPresence[] } {
    const player = room.players.get(playerId);
    const canSeeKey = Boolean(player?.role === "spymaster" && player.peek);
    return {
      state: redactForRole(room.state, canSeeKey),
      players: [...room.players.values()].map(({ peek: _peek, ...presence }) => presence),
    };
  }

  private requireRoom(code: string): Room {
    const normalized = normalizeRoomCode(code);
    if (!isValidRoomCode(normalized)) throw new Error("Enter a valid room code.");
    const room = this.rooms.get(normalized);
    if (!room) throw new Error("That room was not found.");
    return room;
  }

  private requirePlayerRoom(playerId: string): Room {
    for (const room of this.rooms.values()) {
      if (room.players.has(playerId)) return room;
    }
    throw new Error("You are not in a room.");
  }
}

function sanitizeName(name: string): string {
  const cleaned = name.trim().replace(/\s+/g, " ").slice(0, 24);
  return cleaned || "Player";
}
