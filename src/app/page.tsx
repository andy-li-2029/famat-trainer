import Link from "next/link";
import { Suspense } from "react";
import { getAmcLevel, getDivisions, requireMember } from "@/lib/account";
import { getDailyCount, getDailyProblem } from "@/lib/daily";
import { hasLibrary } from "@/lib/lessons";
import { getMyProgress } from "@/lib/progress";
import { getTopicProgress } from "@/lib/topic-progress";
import { ENOUGH_ANSWERS, sortTopics } from "@/lib/topic-stats";
import { DailyCard } from "./DailyCard";
import { ProgressCards } from "./ProgressCards";

// Home: the daily problem, your streak and points, a nudge to practice today, and your lowest topic.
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
  const [daily, dailyCount, amc, progress, topics, lessons] = await Promise.all([
    getDailyProblem(team.id),
    getDailyCount(team.id),
    getAmcDaily(team.id),
    getMyProgress(team.id),
    getTopicProgress(team.id, division.id),
    hasLibrary(team.id),
  ]);
  const weakest = sortTopics(topics).ranked.at(0);
  return (
    <>
      {daily && <DailyCard daily={daily} count={dailyCount} divisionName={division.name} />}
      {amc && (
        <DailyCard daily={amc.daily} count={amc.count} divisionName={amc.levelName} program="amc" />
      )}
      <ProgressCards progress={progress} />
      {topics.length > 0 && (
        <Link
          href="/topics"
          className="flex flex-col gap-1 rounded-lg border border-line bg-surface p-4"
        >
          <span className="text-sm font-semibold text-muted">Your topics</span>
          {weakest ? (
            <span className="break-words">
              Lowest: <span className="font-semibold">{weakest.name}</span>, {weakest.percent}%
            </span>
          ) : (
            <span>Answer {ENOUGH_ANSWERS} questions in a topic to see how you&apos;re doing.</span>
          )}
          <span className="font-semibold text-accent">See all topics</span>
        </Link>
      )}
      {lessons && (
        <Link href="/learn" className="flex flex-col gap-1 rounded-lg border border-line bg-surface p-4">
          <span className="text-sm font-semibold text-muted">Lessons</span>
          <span>Learn one idea at a time, with worked examples.</span>
          <span className="font-semibold text-accent">See all lessons</span>
        </Link>
      )}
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
