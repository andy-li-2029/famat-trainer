"use client";

import { useState, type ReactNode } from "react";
import { TextLink } from "@/components/AuthForm";
import { BOARDS, rankFor } from "@/lib/boards";
import type { LeaderboardRow } from "@/lib/progress";
import { LeaderboardList } from "./LeaderboardList";

/**
 * The leaderboard and its three choices: when, which divisions, and which points. Both time
 * periods are already loaded, so changing any of them is instant, even on slow Wi-Fi.
 */
export function Leaderboard({
  teamName,
  week,
  season,
  divisions,
  hasAmc,
}: {
  teamName: string;
  week: LeaderboardRow[];
  season: LeaderboardRow[];
  divisions: { id: string; name: string }[];
  hasAmc: boolean;
}) {
  const [period, setPeriod] = useState<"week" | "season">("week");
  const [boardId, setBoardId] = useState(BOARDS[0].id);
  // The divisions that are switched on. None means the whole team.
  const [picked, setPicked] = useState<string[]>([]);

  const board = BOARDS.find(({ id }) => id === boardId) ?? BOARDS[0];
  const everyone = period === "week" ? week : season;
  const rows = rankFor(board, everyone, picked);

  const toggle = (id: string) =>
    setPicked(picked.includes(id) ? picked.filter((other) => other !== id) : [...picked, id]);

  return (
    <>
      <div role="group" aria-label="Time period" className="grid grid-cols-2 gap-2">
        <Choice on={period === "week"} onClick={() => setPeriod("week")}>
          This week
        </Choice>
        <Choice on={period === "season"} onClick={() => setPeriod("season")}>
          This season
        </Choice>
      </div>

      {/* With one division, everyone is already in it. */}
      {divisions.length > 1 && (
        <div role="group" aria-label="Divisions" className="flex flex-wrap gap-2">
          <Choice on={picked.length === 0} onClick={() => setPicked([])}>
            Everyone
          </Choice>
          {divisions.map(({ id, name }) => (
            <Choice key={id} on={picked.includes(id)} onClick={() => toggle(id)}>
              {name}
            </Choice>
          ))}
        </div>
      )}

      <label className="flex items-center gap-3">
        <span className="shrink-0 font-semibold">Points from</span>
        <select
          value={board.id}
          onChange={(event) => setBoardId(event.target.value)}
          className="min-h-11 w-full min-w-0 rounded-lg border border-muted bg-surface px-3 text-base"
        >
          {BOARDS.filter(({ isAmc }) => hasAmc || !isAmc).map(({ id, label }) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>

      <p className="text-sm text-muted">
        {teamName}. {board.about}{" "}
        {period === "week" ? "Weeks start Monday." : "Seasons start August 1."} Levels count every
        point ever, so they never start over.
        {rows.length > 0 && " Tap a name to see more."}
      </p>
      <TextLink href="/levels">See all levels</TextLink>

      {rows.length > 0 ? (
        // A new list for each choice, so a row left open doesn't stay open on someone else.
        <LeaderboardList key={[period, board.id, ...picked].join()} rows={rows} board={board} hasAmc={hasAmc} />
      ) : (
        <p className="text-muted">
          {everyone.length === 0
            ? "No students on the team yet."
            : `Nobody's on this board yet this ${period}.`}
        </p>
      )}
    </>
  );
}

function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`min-h-11 rounded-lg border px-3 font-semibold ${
        on ? "border-accent bg-accent text-on-accent" : "border-line bg-surface text-muted"
      }`}
    >
      {children}
    </button>
  );
}
