import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { requireMember } from "@/lib/account";
import { BOARDS, rankFor } from "@/lib/boards";
import { getLeaderboard } from "@/lib/progress";
import { LeaderboardList } from "./LeaderboardList";

export const metadata: Metadata = { title: "Leaderboard" };

// The team leaderboard (tasks 1.16 and 2.16): one board for all points and one for each kind, for
// this week (from Monday) or all time. Only teammates can see it (the database function checks).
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
  // ?period=all shows all time, and ?board=mock shows one kind. Anything else is the usual one.
  const params = await searchParams;
  const allTime = params.period === "all";
  const board = BOARDS.find(({ id }) => id === params.board) ?? BOARDS[0];
  const everyone = await getLeaderboard(team.id, !allTime);
  const rows = rankFor(board, everyone);

  const linkTo = (boardId: string, all: boolean) => {
    const query = new URLSearchParams();
    if (all) query.set("period", "all");
    if (boardId !== "all") query.set("board", boardId);
    return query.size > 0 ? `/leaderboard?${query}` : "/leaderboard";
  };

  return (
    <>
      <nav aria-label="Time period" className="grid grid-cols-2 gap-2">
        <Tab href={linkTo(board.id, false)} label="This week" active={!allTime} />
        <Tab href={linkTo(board.id, true)} label="All time" active={allTime} />
      </nav>
      <nav aria-label="Board" className="grid grid-cols-3 gap-2 md:grid-cols-6">
        {BOARDS.map(({ id, label }) => (
          <Tab key={id} href={linkTo(id, allTime)} label={label} active={id === board.id} small />
        ))}
      </nav>
      <p className="text-sm text-muted">
        {team.name}. {board.about}{" "}
        {allTime ? "Everything since joining." : "The week starts Monday."}
        {rows.length > 0 && " Tap a name to see where their points came from."}
      </p>

      {rows.length > 0 ? (
        // A new list for each board, so a row left open doesn't stay open on someone else.
        <LeaderboardList key={linkTo(board.id, allTime)} rows={rows} board={board} />
      ) : (
        <p className="text-muted">
          {everyone.length === 0
            ? "No students on the team yet."
            : `Nobody's on this board yet${allTime ? "" : " this week"}.`}
        </p>
      )}
    </>
  );
}

function Tab({
  href,
  label,
  active,
  small = false,
}: {
  href: string;
  label: string;
  active: boolean;
  small?: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-11 items-center justify-center rounded-lg border text-center font-semibold ${
        small ? "px-1 text-sm" : "px-3"
      } ${active ? "border-accent bg-accent text-on-accent" : "border-line bg-surface text-muted"}`}
    >
      {label}
    </Link>
  );
}
