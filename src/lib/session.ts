import {
  createGame,
  endTurn,
  generateRoomCode,
  newRound,
  redactForRole,
  revealCard,
  submitClue,
  undo,
  type ClientMessage,
  type ConnectionMode,
  type GameState,
  type PlayerPresence,
  type Role,
  type ServerMessage,
  type Team,
  type WordPack,
} from "@shared/index";

export interface SessionSnapshot {
  mode: ConnectionMode;
  connected: boolean;
  playerId: string;
  roomCode: string;
  state: GameState | null;
  players: PlayerPresence[];
  error: string | null;
  name: string;
  team: Team | null;
  role: Role;
  peek: boolean;
}

type Listener = (snapshot: SessionSnapshot) => void;

export class GameSession {
  private socket: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private localState: GameState | null = null;
  private localPack: WordPack | null = null;
  private snapshot: SessionSnapshot = {
    mode: "local",
    connected: false,
    playerId: "local-player",
    roomCode: "",
    state: null,
    players: [],
    error: null,
    name: "Player",
    team: null,
    role: "operative",
    peek: false,
  };

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => this.listeners.delete(listener);
  }

  getSnapshot(): SessionSnapshot {
    return this.snapshot;
  }

  async createRoom(name: string, pack: WordPack): Promise<void> {
    this.patch({ name, error: null, team: null, role: "operative", peek: false });
    const live = await this.tryLive({ type: "create", name, pack });
    if (live) return;
    const roomCode = generateRoomCode();
    this.startLocal(roomCode, pack, name);
  }

  async joinRoom(roomCode: string, name: string, pack: WordPack): Promise<void> {
    this.patch({ name, error: null, team: null, role: "operative", peek: false });
    const live = await this.tryLive({ type: "join", roomCode, name });
    if (live) return;
    this.startLocal(roomCode, pack, name);
  }

  setIdentity(name: string, team: Team | null, role: Role): void {
    this.patch({ name, team, role, peek: role === "spymaster" ? this.snapshot.peek : false });
    if (this.snapshot.mode === "live") {
      this.send({ type: "setIdentity", name, team, role });
      if (role !== "spymaster") this.send({ type: "peek", enabled: false });
    } else {
      this.refreshLocalPlayers();
    }
  }

  setPeek(enabled: boolean): void {
    this.patch({ peek: enabled });
    if (this.snapshot.mode === "live") {
      this.send({ type: "peek", enabled });
    } else if (this.localState) {
      this.patch({ state: redactForRole(this.localState, enabled && this.snapshot.role === "spymaster") });
    }
  }

  submitClue(word: string, count: number): void {
    if (this.snapshot.mode === "live") {
      this.send({ type: "submitClue", word, count });
      return;
    }
    if (!this.localState || !this.snapshot.team) {
      this.patch({ error: "Join a team before giving a clue." });
      return;
    }
    if (this.snapshot.role !== "spymaster") {
      this.patch({ error: "Only a spymaster can submit a clue." });
      return;
    }
    const result = submitClue(this.localState, this.snapshot.team, word, count);
    this.applyLocal(result.ok ? result.state : this.localState, result.error);
  }

  reveal(index: number): void {
    if (this.snapshot.mode === "live") {
      this.send({ type: "reveal", index });
      return;
    }
    if (!this.localState || !this.snapshot.team) {
      this.patch({ error: "Join a team before revealing a card." });
      return;
    }
    if (this.snapshot.role !== "operative") {
      this.patch({ error: "Spymasters cannot reveal cards." });
      return;
    }
    const result = revealCard(this.localState, this.snapshot.team, index);
    this.applyLocal(result.ok ? result.state : this.localState, result.error);
  }

  endTurn(): void {
    if (this.snapshot.mode === "live") {
      this.send({ type: "endTurn" });
      return;
    }
    if (!this.localState || !this.snapshot.team) return;
    const result = endTurn(this.localState, this.snapshot.team);
    this.applyLocal(result.ok ? result.state : this.localState, result.error);
  }

  undo(): void {
    if (this.snapshot.mode === "live") {
      this.send({ type: "undo" });
      return;
    }
    if (!this.localState) return;
    const result = undo(this.localState);
    this.applyLocal(result.ok ? result.state : this.localState, result.error);
  }

  startNewRound(): void {
    if (this.snapshot.mode === "live") {
      this.send({ type: "newRound" });
      return;
    }
    if (!this.localState || !this.localPack) return;
    const result = newRound(this.localState, this.localPack);
    this.patch({ peek: false });
    this.applyLocal(result.state);
  }

  setPack(pack: WordPack): void {
    if (this.snapshot.mode === "live") {
      this.send({ type: "setPack", pack });
      return;
    }
    if (!this.localState) return;
    this.localPack = pack;
    this.localState = createGame(this.localState.roomCode, pack, this.localState.round + 1);
    this.patch({ peek: false });
    this.applyLocal(this.localState);
  }

  leave(): void {
    this.socket?.close();
    this.socket = null;
    this.localState = null;
    this.localPack = null;
    this.patch({
      connected: false,
      roomCode: "",
      state: null,
      players: [],
      error: null,
      peek: false,
    });
  }

  private async tryLive(message: ClientMessage): Promise<boolean> {
    try {
      const socket = await connectSocket();
      this.socket = socket;
      this.patch({ mode: "live", connected: true });
      socket.addEventListener("message", (event) => this.onServerMessage(String(event.data)));
      socket.addEventListener("close", () => {
        if (this.snapshot.mode === "live") {
          this.patch({ connected: false, error: "Live connection closed. Refresh to play locally." });
        }
      });
      this.send(message);
      return await waitForWelcome(this);
    } catch {
      this.socket?.close();
      this.socket = null;
      this.patch({ mode: "local", connected: false });
      return false;
    }
  }

  private startLocal(roomCode: string, pack: WordPack, name: string): void {
    this.localPack = pack;
    this.localState = createGame(roomCode, pack, 1);
    this.patch({
      mode: "local",
      connected: false,
      playerId: "local-player",
      roomCode: this.localState.roomCode,
      name,
      state: redactForRole(this.localState, false),
      players: [{ id: "local-player", name, team: null, role: "operative", connected: true }],
    });
  }

  private applyLocal(state: GameState, error?: string): void {
    this.localState = state;
    const canSee = this.snapshot.peek && this.snapshot.role === "spymaster";
    this.patch({
      state: redactForRole(state, canSee),
      error: error ?? null,
    });
    this.refreshLocalPlayers();
  }

  private refreshLocalPlayers(): void {
    this.patch({
      players: [
        {
          id: "local-player",
          name: this.snapshot.name,
          team: this.snapshot.team,
          role: this.snapshot.role,
          connected: true,
        },
      ],
    });
  }

  private onServerMessage(raw: string): void {
    const message = JSON.parse(raw) as ServerMessage;
    if (message.type === "welcome") {
      this.patch({
        playerId: message.playerId,
        roomCode: message.roomCode,
        state: message.state,
        players: message.players,
        mode: "live",
        connected: true,
        error: null,
      });
      return;
    }
    if (message.type === "state") {
      this.patch({ state: message.state, players: message.players, error: null });
      return;
    }
    if (message.type === "error") {
      this.patch({ error: message.message });
    }
  }

  private send(message: ClientMessage): void {
    this.socket?.send(JSON.stringify(message));
  }

  private patch(partial: Partial<SessionSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...partial };
    for (const listener of this.listeners) listener(this.snapshot);
  }
}

function socketUrl(): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/ws`;
}

function connectSocket(): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(socketUrl());
    const timer = window.setTimeout(() => {
      socket.close();
      reject(new Error("timeout"));
    }, 1500);
    socket.addEventListener("open", () => {
      window.clearTimeout(timer);
      resolve(socket);
    });
    socket.addEventListener("error", () => {
      window.clearTimeout(timer);
      reject(new Error("socket error"));
    });
  });
}

function waitForWelcome(session: GameSession): Promise<boolean> {
  return new Promise((resolve) => {
    const started = Date.now();
    const timer = window.setInterval(() => {
      const snap = session.getSnapshot();
      if (snap.state && snap.mode === "live" && snap.roomCode) {
        window.clearInterval(timer);
        resolve(true);
      } else if (Date.now() - started > 2000) {
        window.clearInterval(timer);
        resolve(false);
      }
    }, 40);
  });
}

export const gameSession = new GameSession();
