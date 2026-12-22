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
  type JoinResult,
  type PlayerPresence,
  type Role,
  type ServerMessage,
  type Team,
  type WordPack,
} from "@shared/index";

export interface SessionSnapshot {
  mode: ConnectionMode;
  connected: boolean;
  reconnecting: boolean;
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

/** Kept per tab, so a refresh or a dropped connection can take the same seat back. */
interface Seat {
  roomCode: string;
  token: string;
}

const SEAT_KEY = "wordgrid.seat";
const CONNECT_TIMEOUT_MS = 4000;
const RECONNECT_DELAYS_MS = [0, 1000, 2000, 4000, 8000, 15000, 30000];

export class GameSession {
  private socket: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private localState: GameState | null = null;
  private localPack: WordPack | null = null;
  private seat: Seat | null = null;
  private reconnectAttempt = 0;
  private reconnectTimer: number | undefined;
  private snapshot: SessionSnapshot = {
    mode: "local",
    connected: false,
    reconnecting: false,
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

  /** Opens a live room, or a local one if the server cannot be reached. */
  async createRoom(name: string, pack: WordPack): Promise<JoinResult> {
    this.reset(name);
    const result = await this.connect({ type: "create", name, pack });
    if (result === "offline") {
      this.startLocal(generateRoomCode(), pack, name);
      return "ok";
    }
    return result;
  }

  /** Never falls back to local play by itself: the player would be alone on a different board. */
  async joinRoom(roomCode: string, name: string): Promise<JoinResult> {
    this.reset(name);
    return this.connect({ type: "join", roomCode, name });
  }

  playLocally(roomCode: string, name: string, pack: WordPack): void {
    this.reset(name);
    this.startLocal(roomCode, pack, name);
  }

  /** Takes the seat back after a page refresh. */
  async resume(): Promise<boolean> {
    if (this.snapshot.state) return true;
    const seat = readSeat();
    if (!seat) return false;
    const result = await this.connect({ type: "rejoin", ...seat });
    if (result === "rejected") this.storeSeat(null);
    if (result === "offline") {
      this.patch({ error: `The live server is not answering. Join room ${seat.roomCode} again in a moment.` });
    }
    return result === "ok";
  }

  setIdentity(name: string, team: Team | null, role: Role): void {
    if (this.snapshot.mode === "live") {
      this.send({ type: "setIdentity", name, team, role });
      return;
    }
    this.patch({ name, team, role, peek: role === "spymaster" ? this.snapshot.peek : false });
    this.refreshLocalPlayers();
    this.refreshLocalView();
  }

  setPeek(enabled: boolean): void {
    if (this.snapshot.mode === "live") {
      this.send({ type: "peek", enabled });
      return;
    }
    this.patch({ peek: enabled });
    this.refreshLocalView();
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
    if (this.snapshot.mode === "live") this.send({ type: "leave" });
    this.reset(this.snapshot.name);
  }

  private reset(name: string): void {
    window.clearTimeout(this.reconnectTimer);
    this.reconnectAttempt = 0;
    this.dropSocket();
    this.storeSeat(null);
    this.localState = null;
    this.localPack = null;
    this.patch({
      mode: "local",
      connected: false,
      reconnecting: false,
      roomCode: "",
      state: null,
      players: [],
      error: null,
      name,
      team: null,
      role: "operative",
      peek: false,
    });
  }

  /** Sends the first message and waits for the server to accept or refuse it. */
  private async connect(message: ClientMessage): Promise<JoinResult> {
    let socket: WebSocket;
    try {
      socket = await openSocket();
    } catch {
      return "offline";
    }
    this.dropSocket();
    this.socket = socket;
    const reply = await requestWelcome(socket, message);
    if (this.socket !== socket) {
      socket.close();
      return "offline";
    }
    if (!reply) {
      this.dropSocket();
      return "offline";
    }
    if (reply.type === "error") {
      this.dropSocket();
      this.patch({ error: reply.message });
      return "rejected";
    }
    this.reconnectAttempt = 0;
    this.onServerMessage(reply);
    socket.addEventListener("message", (event) => {
      if (this.socket === socket) this.onServerMessage(JSON.parse(String(event.data)) as ServerMessage);
    });
    socket.addEventListener("close", () => {
      if (this.socket === socket) this.onConnectionLost();
    });
    if (socket.readyState !== WebSocket.OPEN) this.onConnectionLost();
    return "ok";
  }

  private onConnectionLost(): void {
    this.socket = null;
    this.patch({ connected: false, reconnecting: true, error: null });
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    window.clearTimeout(this.reconnectTimer);
    const delay = RECONNECT_DELAYS_MS[Math.min(this.reconnectAttempt, RECONNECT_DELAYS_MS.length - 1)]!;
    this.reconnectAttempt += 1;
    this.reconnectTimer = window.setTimeout(() => void this.reconnect(), delay);
  }

  /** Called when the phone wakes up or the network returns, to skip the remaining wait. */
  reconnectNow(): void {
    if (!this.snapshot.reconnecting) return;
    this.reconnectAttempt = 0;
    this.scheduleReconnect();
  }

  private async reconnect(): Promise<void> {
    const seat = this.seat;
    if (!seat || !this.snapshot.reconnecting) return;
    const result = await this.connect({ type: "rejoin", ...seat });
    if (this.seat !== seat) return;
    if (result === "offline") {
      this.scheduleReconnect();
    } else if (result === "rejected") {
      const reason = this.snapshot.error;
      this.reset(this.snapshot.name);
      this.patch({ error: reason });
    }
  }

  private dropSocket(): void {
    const socket = this.socket;
    this.socket = null;
    socket?.close();
  }

  private storeSeat(seat: Seat | null): void {
    this.seat = seat;
    try {
      if (seat) sessionStorage.setItem(SEAT_KEY, JSON.stringify(seat));
      else sessionStorage.removeItem(SEAT_KEY);
    } catch {
      // Private browsing can block storage. Reconnecting still works until the page reloads.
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
      players: [{ id: "local-player", name, team: null, role: "operative", connected: true, host: true }],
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

  private refreshLocalView(): void {
    if (!this.localState) return;
    const canSee = this.snapshot.peek && this.snapshot.role === "spymaster";
    this.patch({ state: redactForRole(this.localState, canSee) });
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
          host: true,
        },
      ],
    });
  }

  private onServerMessage(message: ServerMessage): void {
    if (message.type === "error") {
      this.patch({ error: message.message });
      return;
    }
    const playerId = message.type === "welcome" ? message.playerId : this.snapshot.playerId;
    if (message.type === "welcome") {
      this.storeSeat({ roomCode: message.roomCode, token: message.token });
      this.patch({ playerId, roomCode: message.roomCode, mode: "live", connected: true, reconnecting: false, error: null });
    }
    // The server decides team, role, and key access, so always show what it says.
    const me = message.players.find((player) => player.id === playerId);
    this.patch({
      state: message.state,
      players: message.players,
      peek: message.peek,
      ...(me && { name: me.name, team: me.team, role: me.role }),
    });
  }

  /** An error stays on screen until the player does something else, even if others keep playing. */
  private send(message: ClientMessage): void {
    this.patch({ error: null });
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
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

function openSocket(): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(socketUrl());
    const timer = window.setTimeout(() => {
      socket.close();
      reject(new Error("timeout"));
    }, CONNECT_TIMEOUT_MS);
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

type FirstReply = Extract<ServerMessage, { type: "welcome" | "error" }>;

function requestWelcome(socket: WebSocket, message: ClientMessage): Promise<FirstReply | null> {
  return new Promise((resolve) => {
    const finish = (reply: FirstReply | null) => {
      window.clearTimeout(timer);
      socket.removeEventListener("message", onMessage);
      socket.removeEventListener("close", onClose);
      resolve(reply);
    };
    const onMessage = (event: MessageEvent) => {
      const reply = JSON.parse(String(event.data)) as ServerMessage;
      if (reply.type !== "state") finish(reply);
    };
    const onClose = () => finish(null);
    const timer = window.setTimeout(() => finish(null), CONNECT_TIMEOUT_MS);
    socket.addEventListener("message", onMessage);
    socket.addEventListener("close", onClose);
    socket.send(JSON.stringify(message));
  });
}

function readSeat(): Seat | null {
  try {
    const seat = JSON.parse(sessionStorage.getItem(SEAT_KEY) ?? "null") as Seat | null;
    return seat?.roomCode && seat.token ? seat : null;
  } catch {
    return null;
  }
}

export const gameSession = new GameSession();

window.addEventListener("online", () => gameSession.reconnectNow());
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") gameSession.reconnectNow();
});
