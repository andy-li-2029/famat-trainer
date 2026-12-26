import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { requireMember } from "@/lib/account";
import { getLeaderboard } from "@/lib/progress";
import { LeaderboardList } from "./LeaderboardList";

export const metadata: Metadata = { title: "Leaderboard" };

// The team leaderboard (task 1.16): This week (from Monday) and All time.
// Only teammates can see it, and only names and points (the database function checks).
export default function LeaderboardPage({ searchParams }: PageProps<"/leaderboard">) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Leaderboard</h1>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Board searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Board({ searchParams }: { searchParams: PageProps<"/leaderboard">["searchParams"] }) {
  const { team } = await requireMember();
  // ?period=all shows all time. Anything else shows this week.
  const allTime = (await searchParams).period === "all";
  const rows = await getLeaderboard(team.id, !allTime);

  return (
    <>
      <nav aria-label="Time period" className="grid grid-cols-2 gap-2">
        <Tab href="/leaderboard" label="This week" active={!allTime} />
        <Tab href="/leaderboard?period=all" label="All time" active={allTime} />
      </nav>
      <p className="text-sm text-muted">
        {team.name}. Tests and ciphering earn their FAMAT score, and practice earns 5 for each
        right answer. A practice or ciphering question only counts the first time you get it right.{" "}
        {allTime ? "Every point since joining." : "The week starts Monday."}
      </p>

      <LeaderboardList rows={rows} />
    </>
  );
}

function Tab({ href, label, active }: { href: string; label: string; active: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-11 items-center justify-center rounded-lg border px-3 font-semibold ${
        active ? "border-accent bg-accent text-on-accent" : "border-line bg-surface text-muted"
      }`}
    >
      {label}
    </Link>
  );
}
