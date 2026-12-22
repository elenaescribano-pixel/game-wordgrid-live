import type { Team } from "@shared/types";

export function Scoreboard({
  remaining,
  currentTeam,
  startingTeam,
}: {
  remaining: Record<Team, number>;
  currentTeam: Team;
  startingTeam: Team;
}) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <TeamBar team="red" remaining={remaining.red} active={currentTeam === "red"} starts={startingTeam === "red"} />
      <TeamBar team="blue" remaining={remaining.blue} active={currentTeam === "blue"} starts={startingTeam === "blue"} />
    </div>
  );
}

function TeamBar({
  team,
  remaining,
  active,
  starts,
}: {
  team: Team;
  remaining: number;
  active: boolean;
  starts: boolean;
}) {
  const bg = team === "red" ? "bg-[var(--red)]" : "bg-[var(--blue)]";
  return (
    <div className={`flex items-center justify-between rounded-2xl border-2 border-[var(--ink)] px-4 py-3 text-white ${bg}`}>
      <div>
        <div className="display text-3xl leading-none">{team === "red" ? "Red Team" : "Blue Team"}</div>
        <div className="text-sm font-semibold opacity-90">
          {starts ? "Starts this round" : "Second team"}
          {active ? " · current turn" : ""}
        </div>
      </div>
      <div className="display text-5xl leading-none">{remaining}</div>
    </div>
  );
}
