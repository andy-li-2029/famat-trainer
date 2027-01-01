import { Suspense } from "react";
import { getAmcLevel, getDivisions, requireMember } from "@/lib/account";
import { getDailyCount, getDailyProblem } from "@/lib/daily";
import { getMyProgress } from "@/lib/progress";
import { DailyCard } from "./DailyCard";
import { ProgressCards } from "./ProgressCards";

// Home: the daily problem, your streak and points, and a nudge to practice today.
export default function Home() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Welcome to FAMAT Trainer</h1>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Progress />
      </Suspense>
    </div>
  );
}

async function Progress() {
  // Also sends anyone who hasn't finished setup to the setup page.
  const { team, division } = await requireMember();
  const [daily, dailyCount, amc, progress] = await Promise.all([
    getDailyProblem(team.id),
    getDailyCount(team.id),
    getAmcDaily(team.id),
    getMyProgress(team.id),
  ]);
  return (
    <>
      {daily && <DailyCard daily={daily} count={dailyCount} divisionName={division.name} />}
      {amc && (
        <DailyCard daily={amc.daily} count={amc.count} divisionName={amc.levelName} program="amc" />
      )}
      <ProgressCards progress={progress} />
    </>
  );
}

/** Today's AMC problem, or null while AMC is switched off or their level has too few questions. */
async function getAmcDaily(teamId: string) {
  const levels = await getDivisions("amc");
  if (levels.length === 0) return null;
  const [daily, count, { levelId }] = await Promise.all([
    getDailyProblem(teamId, "amc"),
    getDailyCount(teamId, "amc"),
    getAmcLevel(teamId),
  ]);
  const levelName = levels.find(({ id }) => id === levelId)?.name;
  return daily && levelName ? { daily, count, levelName } : null;
}
