import { useEffect, useState } from "react";
import { gameSession, type SessionSnapshot } from "../lib/session";

export function useSession(): SessionSnapshot {
  const [snapshot, setSnapshot] = useState(gameSession.getSnapshot());
  useEffect(() => gameSession.subscribe(setSnapshot), []);
  return snapshot;
}
