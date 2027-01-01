import type { Metadata } from "next";
import { Suspense } from "react";
import { getDivisions, requireMember } from "@/lib/account";
import { getLeaderboard } from "@/lib/progress";
import { Leaderboard } from "./Leaderboard";

export const metadata: Metadata = { title: "Leaderboard" };

// The team leaderboard (tasks 1.16, 2.16 and 2.17), with everyone's level next to their name.
// Only teammates can see it (the database function checks).
export default function LeaderboardPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Leaderboard</h1>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Loaded />
      </Suspense>
    </div>
  );
}

async function Loaded() {
  const { team } = await requireMember();
  const [week, season, divisions, amcLevels] = await Promise.all([
    getLeaderboard(team.id, true),
    getLeaderboard(team.id, false),
    getDivisions(),
    getDivisions("amc"),
  ]);
  return (
    <Leaderboard
      teamName={team.name}
      week={week}
      season={season}
      hasAmc={amcLevels.length > 0}
      // Only divisions someone on the team is in, so no button leads to an empty list.
      divisions={divisions
        .filter(({ id }) => season.some((row) => row.division_id === id))
        .map(({ id, name }) => ({ id, name }))}
    />
  );
}
