import { useEffect, useMemo, useState } from "react";
import { Link, Route, Routes, useNavigate, useSearchParams } from "react-router-dom";
import { BUILTIN_PACKS, parsePackJson, serializePack, validatePack } from "@shared/packs";
import { isValidRoomCode, normalizeRoomCode } from "@shared/rooms";
import type { Role, Team, WordPack } from "@shared/types";
import { Board } from "./components/Board";
import { ConnectionBadge } from "./components/ConnectionBadge";
import { PeekModal } from "./components/PeekModal";
import { Scoreboard } from "./components/Scoreboard";
import { useSession } from "./hooks/useSession";
import { gameSession } from "./lib/session";
import {
  allPacks,
  deleteCustomPack,
  findPack,
  loadCustomPacks,
  loadPlayerName,
  loadSelectedPackId,
  savePlayerName,
  saveSelectedPackId,
  upsertCustomPack,
} from "./lib/storage";

export default function App() {
  return (
    <div className="mx-auto min-h-screen max-w-6xl px-4 py-5">
      <TopBar />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/play" element={<GamePage />} />
        <Route path="/studio" element={<StudioPage />} />
        <Route path="/rules" element={<RulesPage />} />
      </Routes>
    </div>
  );
}

function TopBar() {
  const session = useSession();
  return (
    <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <Link to="/" className="display text-5xl leading-none">
        WordGrid Live
      </Link>
      <nav className="flex flex-wrap items-center gap-2 text-sm font-bold">
        <Link className="rounded-full border-2 border-[var(--ink)] bg-white px-3 py-1" to="/rules">
          Rules
        </Link>
        <Link className="rounded-full border-2 border-[var(--ink)] bg-white px-3 py-1" to="/studio">
          Pack Studio
        </Link>
        {session.state && (
          <ConnectionBadge
            mode={session.mode}
            connected={session.connected}
            reconnecting={session.reconnecting}
          />
        )}
      </nav>
    </header>
  );
}

function HomePage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [name, setName] = useState(loadPlayerName());
  const [roomCode, setRoomCode] = useState(params.get("room") ?? "");
  const [packId, setPackId] = useState(loadSelectedPackId());
  const [busy, setBusy] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [offlineCode, setOfflineCode] = useState<string | null>(null);
  const session = useSession();
  const packs = allPacks();
  const error = codeError ?? session.error;

  async function create() {
    setBusy(true);
    savePlayerName(name);
    saveSelectedPackId(packId);
    setCodeError(null);
    const result = await gameSession.createRoom(name || "Player", findPack(packId));
    setBusy(false);
    if (result === "ok") navigate("/play");
  }

  async function join() {
    const code = normalizeRoomCode(roomCode);
    setCodeError(null);
    setOfflineCode(null);
    if (!isValidRoomCode(code)) {
      setCodeError("Room codes have 4 to 8 letters and numbers.");
      return;
    }
    setBusy(true);
    savePlayerName(name);
    saveSelectedPackId(packId);
    const result = await gameSession.joinRoom(code, name || "Player");
    setBusy(false);
    if (result === "ok") navigate("/play");
    if (result === "offline") setOfflineCode(code);
  }

  function playLocally(code: string) {
    gameSession.playLocally(code, name || "Player", findPack(packId));
    navigate("/play");
  }

  return (
    <main className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
      <section className="card-face rounded-3xl p-6">
        <p className="text-sm font-bold uppercase tracking-[0.2em]">Party word game</p>
        <h1 className="display mt-2 text-6xl leading-none">Find your team's words.</h1>
        <p className="mt-4 max-w-xl text-lg leading-relaxed">
          WordGrid Live is a 5×5 association game for two teams. Spymasters give one-word clues,
          operatives tap the board, and every room stays in sync.
        </p>
        <div className="mt-6 grid gap-3">
          <label className="grid gap-1 text-sm font-bold">
            Display name
            <input
              className="rounded-xl border-2 border-[var(--ink)] bg-white px-3 py-2"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Player"
            />
          </label>
          <label className="grid gap-1 text-sm font-bold">
            Word pack
            <select
              className="rounded-xl border-2 border-[var(--ink)] bg-white px-3 py-2"
              value={packId}
              onChange={(event) => setPackId(event.target.value)}
            >
              {packs.map((pack) => (
                <option key={pack.id} value={pack.id}>
                  {pack.name} ({pack.words.length})
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap gap-3">
            <button
              className="rounded-xl border-2 border-[var(--ink)] bg-[var(--ink)] px-5 py-3 font-bold text-white"
              onClick={() => void create()}
              disabled={busy}
            >
              Create room
            </button>
            <div className="flex min-w-56 flex-1 gap-2">
              <input
                className="w-full rounded-xl border-2 border-[var(--ink)] bg-white px-3 py-2 uppercase"
                value={roomCode}
                onChange={(event) => setRoomCode(event.target.value)}
                placeholder="Room code"
              />
              <button
                className="rounded-xl border-2 border-[var(--ink)] bg-white px-4 py-2 font-bold"
                onClick={() => void join()}
                disabled={busy}
              >
                Join
              </button>
            </div>
          </div>
          {error && (
            <p role="alert" className="font-bold text-[var(--red-deep)]">
              {error}
            </p>
          )}
          {offlineCode && (
            <div role="alert" className="grid gap-2 rounded-xl border-2 border-[var(--ink)] bg-[#f7e7b0] p-3">
              <p>
                <strong>The live server is not answering.</strong> Try again in a moment, or play on this device
                only. A local board will not match a live room.
              </p>
              <button
                className="justify-self-start rounded-xl border-2 border-[var(--ink)] bg-white px-4 py-2 font-bold"
                onClick={() => playLocally(offlineCode)}
              >
                Play locally with code {offlineCode}
              </button>
            </div>
          )}
        </div>
      </section>
      <aside className="card-face rounded-3xl p-6">
        <h2 className="display text-4xl">Built-in packs</h2>
        <ul className="mt-4 space-y-3">
          {BUILTIN_PACKS.map((pack) => (
            <li key={pack.id}>
              <div className="font-bold">{pack.name}</div>
              <div className="text-sm">{pack.description}</div>
            </li>
          ))}
        </ul>
        <p className="mt-6 text-sm leading-relaxed">
          If the live server is unavailable, you can still play locally. Devices that use the same room
          code and pack deal the same local board.
        </p>
      </aside>
    </main>
  );
}

function GamePage() {
  const session = useSession();
  const navigate = useNavigate();
  const [clue, setClue] = useState("");
  const [count, setCount] = useState(1);
  const [peekOpen, setPeekOpen] = useState(false);
  const [packId, setPackId] = useState(loadSelectedPackId());
  const hasGame = Boolean(session.state);

  useEffect(() => {
    if (hasGame) return;
    let active = true;
    void gameSession.resume().then((resumed) => {
      if (active && !resumed) navigate("/");
    });
    return () => {
      active = false;
    };
  }, [hasGame, navigate]);

  if (!session.state) return <p className="card-face rounded-2xl p-4 font-bold">Taking your seat back…</p>;
  const state = session.state;
  const shareUrl = `${window.location.origin}/?room=${session.roomCode}`;
  const myTurn = session.team === state.currentTeam;
  const canGuess = myTurn && session.role === "operative" && state.phase === "guess";
  const isHost = session.players.some((player) => player.id === session.playerId && player.host);
  const canDeal = isHost || (state.phase === "ended" && session.team !== null);
  const dealHint = canDeal ? undefined : "Only the host can deal again before the round ends.";
  const canClue = myTurn && session.role === "spymaster" && state.phase === "clue";

  return (
    <main className="space-y-4">
      <section className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-sm font-bold uppercase tracking-[0.18em]">
            Room {session.roomCode} · Round {state.round} · {state.packName}
          </div>
          <h1 className="display text-5xl leading-none">
            {state.phase === "ended"
              ? `${state.winner === "red" ? "Red" : "Blue"} wins`
              : `${state.currentTeam === "red" ? "Red" : "Blue"} ${
                  state.phase === "clue" ? "spymaster" : "operatives"
                }`}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className="rounded-xl border-2 border-[var(--ink)] bg-white px-3 py-2 text-sm font-bold"
            onClick={() => void navigator.clipboard.writeText(shareUrl)}
          >
            Copy link
          </button>
          <button
            className="rounded-xl border-2 border-[var(--ink)] bg-white px-3 py-2 text-sm font-bold"
            onClick={() => {
              gameSession.leave();
              navigate("/");
            }}
          >
            Leave
          </button>
        </div>
      </section>

      <Scoreboard
        remaining={state.remaining}
        currentTeam={state.currentTeam}
        startingTeam={state.startingTeam}
      />

      <section className="card-face rounded-2xl p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm font-bold">
          <span>
            {state.currentClue
              ? `Clue: ${state.currentClue.word} ${state.currentClue.count === 0 ? "∞" : state.currentClue.count}`
              : "Waiting for a clue"}
          </span>
          {state.guessesRemaining !== null && (
            <span>
              · {state.guessesRemaining} {state.guessesRemaining === 1 ? "guess" : "guesses"} left
            </span>
          )}
        </div>
        {session.error && (
          <div className="mb-3 rounded-xl border-2 border-[var(--red)] bg-white px-3 py-2 text-sm font-bold text-[var(--red)]">
            {session.error}
          </div>
        )}
        <Board
          cards={state.cards}
          role={session.role}
          peek={session.peek}
          canGuess={canGuess}
          onReveal={(index) => gameSession.reveal(index)}
        />
      </section>

      <section className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="card-face space-y-4 rounded-2xl p-4">
          <div className="flex flex-wrap gap-2">
            <IdentityControls
              name={session.name}
              team={session.team}
              role={session.role}
              onChange={(name, team, role) => gameSession.setIdentity(name, team, role)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              className="rounded-xl border-2 border-[var(--ink)] bg-white px-3 py-2 font-bold"
              onClick={() => {
                if (session.role !== "spymaster") {
                  gameSession.setIdentity(session.name, session.team, "spymaster");
                }
                if (session.peek) gameSession.setPeek(false);
                else setPeekOpen(true);
              }}
            >
              {session.peek ? "Hide key" : "Spymaster view"}
            </button>
            <button
              className="rounded-xl border-2 border-[var(--ink)] bg-white px-3 py-2 font-bold"
              onClick={() => gameSession.endTurn()}
            >
              End turn
            </button>
            <button
              className="rounded-xl border-2 border-[var(--ink)] bg-white px-3 py-2 font-bold"
              onClick={() => gameSession.undo()}
            >
              Undo
            </button>
            <button
              className="rounded-xl border-2 border-[var(--ink)] bg-white px-3 py-2 font-bold disabled:opacity-50"
              disabled={!canDeal}
              title={dealHint}
              onClick={() => gameSession.startNewRound()}
            >
              New round
            </button>
          </div>
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              gameSession.submitClue(clue, count);
              setClue("");
            }}
          >
            <input
              className="min-w-40 flex-1 rounded-xl border-2 border-[var(--ink)] bg-white px-3 py-2"
              value={clue}
              onChange={(event) => setClue(event.target.value)}
              placeholder="One-word clue"
              disabled={!canClue}
            />
            <input
              className="w-20 rounded-xl border-2 border-[var(--ink)] bg-white px-3 py-2"
              type="number"
              min={0}
              max={9}
              value={count}
              onChange={(event) => setCount(Number(event.target.value))}
              disabled={!canClue}
            />
            <button
              className="rounded-xl border-2 border-[var(--ink)] bg-[var(--ink)] px-4 py-2 font-bold text-white disabled:opacity-50"
              disabled={!canClue}
            >
              Give clue
            </button>
          </form>
          <label className="grid gap-1 text-sm font-bold">
            Switch pack
            <div className="flex gap-2">
              <select
                className="w-full rounded-xl border-2 border-[var(--ink)] bg-white px-3 py-2"
                value={packId}
                onChange={(event) => setPackId(event.target.value)}
              >
                {allPacks().map((pack) => (
                  <option key={pack.id} value={pack.id}>
                    {pack.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="rounded-xl border-2 border-[var(--ink)] bg-white px-3 py-2 font-bold disabled:opacity-50"
                disabled={!canDeal}
                title={dealHint}
                onClick={() => {
                  saveSelectedPackId(packId);
                  gameSession.setPack(findPack(packId));
                }}
              >
                Deal
              </button>
            </div>
          </label>
        </div>
        <div className="space-y-4">
          <div className="card-face rounded-2xl p-4">
            <h2 className="display text-3xl">Players</h2>
            <ul className="mt-2 space-y-2 text-sm">
              {session.players.map((player) => (
                <li key={player.id} className="flex items-center justify-between gap-2">
                  <span className="font-bold">
                    {player.name}
                    {player.id === session.playerId ? " (you)" : ""}
                    {player.host ? " · host" : ""}
                  </span>
                  <span>
                    {player.connected ? "online" : "away"} · {player.team ?? "no team"} · {player.role}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="card-face rounded-2xl p-4">
            <h2 className="display text-3xl">Turn log</h2>
            <ol className="mt-2 max-h-56 space-y-1 overflow-auto text-sm">
              {[...state.log].reverse().map((entry) => (
                <li key={entry.id}>{entry.text}</li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <PeekModal
        open={peekOpen}
        onCancel={() => setPeekOpen(false)}
        onConfirm={() => {
          setPeekOpen(false);
          gameSession.setIdentity(session.name, session.team, "spymaster");
          gameSession.setPeek(true);
        }}
      />
    </main>
  );
}

function IdentityControls({
  name,
  team,
  role,
  onChange,
}: {
  name: string;
  team: Team | null;
  role: Role;
  onChange: (name: string, team: Team | null, role: Role) => void;
}) {
  return (
    <>
      <button
        className={`rounded-xl border-2 border-[var(--ink)] px-3 py-2 font-bold ${
          team === "red" ? "bg-[var(--red)] text-white" : "bg-white"
        }`}
        onClick={() => onChange(name, "red", role)}
      >
        Join Red
      </button>
      <button
        className={`rounded-xl border-2 border-[var(--ink)] px-3 py-2 font-bold ${
          team === "blue" ? "bg-[var(--blue)] text-white" : "bg-white"
        }`}
        onClick={() => onChange(name, "blue", role)}
      >
        Join Blue
      </button>
      <button
        className={`rounded-xl border-2 border-[var(--ink)] px-3 py-2 font-bold ${
          role === "operative" ? "bg-[var(--ink)] text-white" : "bg-white"
        }`}
        onClick={() => onChange(name, team, "operative")}
      >
        Operative
      </button>
      <button
        className={`rounded-xl border-2 border-[var(--ink)] px-3 py-2 font-bold ${
          role === "spymaster" ? "bg-[var(--ink)] text-white" : "bg-white"
        }`}
        onClick={() => onChange(name, team, "spymaster")}
      >
        Spymaster
      </button>
    </>
  );
}

function StudioPage() {
  const [customPacks, setCustomPacks] = useState(loadCustomPacks());
  const [selectedId, setSelectedId] = useState(BUILTIN_PACKS[0]!.id);
  const packs = useMemo(() => [...BUILTIN_PACKS, ...customPacks], [customPacks]);
  const selected = packs.find((pack) => pack.id === selectedId) ?? packs[0]!;
  const [name, setName] = useState(selected.builtin ? `${selected.name} copy` : selected.name);
  const [description, setDescription] = useState(selected.description);
  const [wordsText, setWordsText] = useState(selected.words.join("\n"));
  const [message, setMessage] = useState<string | null>(null);

  function loadPack(pack: WordPack) {
    setSelectedId(pack.id);
    setName(pack.builtin ? `${pack.name} copy` : pack.name);
    setDescription(pack.description);
    setWordsText(pack.words.join("\n"));
    setMessage(null);
  }

  function currentDraft(): WordPack {
    return {
      id: selected.builtin ? `custom-${crypto.randomUUID()}` : selected.id,
      name,
      description,
      words: wordsText.split(/\n|,/),
      builtin: false,
    };
  }

  function save() {
    const draft = currentDraft();
    const validation = validatePack(draft);
    if (!validation.ok) {
      setMessage(validation.errors.join(" "));
      return;
    }
    const saved = { ...draft, words: validation.words };
    setCustomPacks(upsertCustomPack(saved));
    setSelectedId(saved.id);
    setMessage("Pack saved locally.");
  }

  async function exportPdf(pack: WordPack) {
    const { downloadPdf, exportPackPdf } = await import("./lib/pdf");
    const bytes = await exportPackPdf(pack);
    downloadPdf(bytes, `${pack.name.replace(/\s+/g, "-").toLowerCase()}-deck.pdf`);
  }

  function exportJson(pack: WordPack) {
    const blob = new Blob([serializePack(pack)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${pack.name.replace(/\s+/g, "-").toLowerCase()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function importJson(file: File) {
    const parsed = parsePackJson(await file.text());
    if (!parsed.ok) {
      setMessage(parsed.errors.join(" "));
      return;
    }
    const pack: WordPack = {
      id: `custom-${crypto.randomUUID()}`,
      name: parsed.name,
      description: parsed.description || "Imported pack",
      words: parsed.words,
      builtin: false,
    };
    setCustomPacks(upsertCustomPack(pack));
    loadPack(pack);
    setMessage("Pack imported.");
  }

  return (
    <main className="grid gap-4 lg:grid-cols-[0.8fr_1.2fr]">
      <aside className="card-face rounded-3xl p-5">
        <h1 className="display text-5xl">Pack Studio</h1>
        <p className="mt-2 text-sm">Create, import, export, and print word packs. Custom packs stay in this browser.</p>
        <ul className="mt-4 space-y-2">
          {packs.map((pack) => (
            <li key={pack.id}>
              <button
                className={`w-full rounded-xl border-2 border-[var(--ink)] px-3 py-2 text-left font-bold ${
                  pack.id === selectedId ? "bg-[var(--ink)] text-white" : "bg-white"
                }`}
                onClick={() => loadPack(pack)}
              >
                {pack.name} · {pack.words.length}
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <section className="card-face space-y-3 rounded-3xl p-5">
        <label className="grid gap-1 text-sm font-bold">
          Name
          <input
            className="rounded-xl border-2 border-[var(--ink)] bg-white px-3 py-2"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm font-bold">
          Description
          <input
            className="rounded-xl border-2 border-[var(--ink)] bg-white px-3 py-2"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm font-bold">
          Words, one per line
          <textarea
            className="min-h-72 rounded-xl border-2 border-[var(--ink)] bg-white px-3 py-2 font-mono text-sm"
            value={wordsText}
            onChange={(event) => setWordsText(event.target.value)}
          />
        </label>
        {message && <p className="text-sm font-bold">{message}</p>}
        <div className="flex flex-wrap gap-2">
          <button className="rounded-xl border-2 border-[var(--ink)] bg-[var(--ink)] px-4 py-2 font-bold text-white" onClick={save}>
            Save pack
          </button>
          <button className="rounded-xl border-2 border-[var(--ink)] bg-white px-4 py-2 font-bold" onClick={() => exportJson(selected)}>
            Export JSON
          </button>
          <label className="rounded-xl border-2 border-[var(--ink)] bg-white px-4 py-2 font-bold">
            Import JSON
            <input
              className="hidden"
              type="file"
              accept="application/json"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void importJson(file);
              }}
            />
          </label>
          <button
            className="rounded-xl border-2 border-[var(--ink)] bg-white px-4 py-2 font-bold"
            onClick={() => void exportPdf(selected)}
          >
            Export A4 PDF
          </button>
          {!selected.builtin && (
            <button
              className="rounded-xl border-2 border-[var(--ink)] bg-white px-4 py-2 font-bold"
              onClick={() => {
                setCustomPacks(deleteCustomPack(selected.id));
                loadPack(BUILTIN_PACKS[0]!);
              }}
            >
              Delete
            </button>
          )}
          <button
            className="rounded-xl border-2 border-[var(--ink)] bg-white px-4 py-2 font-bold"
            onClick={() => {
              saveSelectedPackId(selected.id);
              setMessage(`${selected.name} selected for the next room.`);
            }}
          >
            Use for next room
          </button>
        </div>
      </section>
    </main>
  );
}

function RulesPage() {
  return (
    <main className="card-face rounded-3xl p-6">
      <h1 className="display text-5xl">How to play</h1>
      <ol className="mt-4 list-decimal space-y-3 pl-5 text-lg leading-relaxed">
        <li>Split into Red and Blue. Each team picks a spymaster and operatives.</li>
        <li>The board shows 25 words. The starting team has 9 cards, the other team 8, plus 7 neutrals and 1 hazard.</li>
        <li>Spymasters give a one-word clue and a number. The clue cannot match a word on the board.</li>
        <li>Operatives may guess up to that number plus one extra card.</li>
        <li>A correct team card lets the turn continue. A neutral or opposing card ends the turn.</li>
        <li>The hazard card loses immediately. The first team to find all of its cards wins.</li>
      </ol>
    </main>
  );
}
