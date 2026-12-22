import type { ConnectionMode } from "@shared/types";

export function ConnectionBadge({
  mode,
  connected,
  reconnecting,
}: {
  mode: ConnectionMode;
  connected: boolean;
  reconnecting: boolean;
}) {
  const live = mode === "live" && connected;
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border-2 border-[var(--ink)] px-3 py-1 text-xs font-bold uppercase tracking-wide ${
        live ? "bg-white" : "bg-[#f7e7b0]"
      }`}
    >
      <span className={`h-2.5 w-2.5 rounded-full ${live ? "bg-emerald-600" : "bg-amber-700"}`} />
      {live ? "Live sync" : reconnecting ? "Reconnecting…" : "Local play"}
    </span>
  );
}
