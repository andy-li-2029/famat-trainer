import type { ReactNode } from "react";
import Link from "next/link";
import { LevelIcon } from "@/components/LevelIcon";
import { levelFor } from "@/lib/levels";
import { days, type Progress } from "@/lib/progress";

/** The Home page's streak, points and buttons. */
export function ProgressCards({ progress }: { progress: Progress }) {
  const streak = progress.streak_days;
  const { level, next, toGo } = levelFor(progress.points_total);
  return (
    <>
      <section className="flex flex-col gap-1 rounded-lg border border-line bg-surface p-4">
        <h2 className="text-sm font-semibold text-muted">Streak</h2>
        <p className="text-3xl font-semibold">{days(streak)}</p>
        <p className="text-muted">{streakMessage(streak, progress.practiced_today)}</p>
      </section>

      {/* Side by side, or stacked when the text is too large for that. */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-3">
        <Stat label="This week" value={progress.points_this_week} />
        <Stat label="All time" value={progress.points_total} icon={<LevelIcon level={level} />}>
          {/* Your level comes from the points right above it. */}
          <p className="font-semibold wrap-anywhere">{level.name}</p>
          <p className="text-sm text-muted">
            {next ? `${toGo.toLocaleString("en-US")} points to ${next.name}` : "The top level!"}
          </p>
        </Stat>
      </div>
      <p className="text-sm text-muted">
        A test earns its FAMAT score. In practice, a question earns 5 points
        the first time you get it right each season. The daily problem earns 5 points too.
      </p>

      <div className="flex flex-col gap-2 sm:flex-row">
        <Link
          href="/practice"
          className="flex min-h-11 items-center justify-center rounded-lg bg-accent px-4 font-semibold text-on-accent"
        >
          Practice
        </Link>
        <Link
          href="/tests"
          className="flex min-h-11 items-center justify-center rounded-lg border border-line bg-surface px-4 font-semibold"
        >
          Take a test
        </Link>
        <Link
          href="/leaderboard"
          className="flex min-h-11 items-center justify-center rounded-lg border border-line bg-surface px-4 font-semibold"
        >
          Leaderboard
        </Link>
      </div>
    </>
  );
}

function streakMessage(streak: number, practicedToday: boolean) {
  if (practicedToday) return "You practiced today. See you tomorrow!";
  if (streak > 0) return "Practice today to keep your streak going.";
  return "Answer a question or hand in a test to start a streak.";
}

function Stat({
  label,
  value,
  icon,
  children,
}: {
  label: string;
  value: number;
  icon?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-1 rounded-lg border border-line bg-surface p-4">
      <div className="flex min-h-6 items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-muted">{label}</h2>
        {icon}
      </div>
      <p className="text-2xl font-semibold">
        {value.toLocaleString("en-US")}{" "}
        <span className="text-base font-normal text-muted">points</span>
      </p>
      {children}
    </section>
  );
}
