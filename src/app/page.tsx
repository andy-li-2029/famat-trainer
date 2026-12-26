import Link from "next/link";
import { Suspense } from "react";
import { requireMember } from "@/lib/account";
import { getDailyProblem } from "@/lib/daily";
import { getMyProgress } from "@/lib/progress";
import { getTopicProgress } from "@/lib/topic-progress";
import { ENOUGH_ANSWERS, percent, sortTopics } from "@/lib/topic-stats";
import { DailyCard } from "./DailyCard";
import { ProgressCards } from "./ProgressCards";

// Home: the daily problem, your streak and points, a nudge to practice today, and your weakest topic.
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
  const [daily, progress, topics] = await Promise.all([
    getDailyProblem(team.id),
    getMyProgress(team.id),
    getTopicProgress(team.id, division.id),
  ]);
  const weakest = sortTopics(topics).ranked.at(0);
  return (
    <>
      {daily && <DailyCard daily={daily} divisionName={division.name} />}
      <ProgressCards progress={progress} />
      {topics.length > 0 && (
        <Link
          href="/topics"
          className="flex flex-col gap-1 rounded-lg border border-line bg-surface p-4"
        >
          <span className="text-sm font-semibold text-muted">Your topics</span>
          {weakest ? (
            <span className="break-words">
              Weakest: <span className="font-semibold">{weakest.name}</span>, {percent(weakest)}%
              right
            </span>
          ) : (
            <span>Answer {ENOUGH_ANSWERS} questions in a topic to see how you&apos;re doing.</span>
          )}
          <span className="font-semibold text-accent">See all topics</span>
        </Link>
      )}
    </>
  );
}
