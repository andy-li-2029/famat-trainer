import { LevelIcon } from "@/components/LevelIcon";
import { PARTS, type Board } from "@/lib/boards";
import { levelFor } from "@/lib/levels";
import type { LeaderboardRow } from "@/lib/progress";

/**
 * The ranked list. Your own row has an accent border and "(you)". Tapping a row opens it to show
 * where that person's points came from. <details> does that without any code of ours.
 */
export function LeaderboardList({
  rows,
  board,
  hasAmc,
}: {
  rows: LeaderboardRow[];
  board: Board;
  hasAmc: boolean;
}) {
  return (
    <ol className="flex flex-col gap-2">
      {rows.map((row, i) => {
        const { level } = levelFor(row.points_ever);
        return (
          <li
            // Names can repeat, so the position keeps keys unique.
            key={i}
            aria-current={row.is_me ? "true" : undefined}
            className={`rounded-lg border-2 bg-surface ${row.is_me ? "border-accent" : "border-line"}`}
          >
            {/* On slow Wi-Fi a row can be tapped open before React is ready. That's fine, not a bug. */}
            <details className="group" suppressHydrationWarning>
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
                <span className="min-w-6 shrink-0 text-lg font-semibold text-muted">{row.place}</span>
                <LevelIcon level={level} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="wrap-anywhere">
                    {row.display_name}
                    {row.is_me && <span className="font-semibold"> (you)</span>}
                  </span>
                  <span className="text-sm text-muted">{level.name}</span>
                </span>
                <span className="shrink-0 font-semibold">
                  {row[board.column].toLocaleString("en-US")}
                  <span className="sr-only">{board.isCount ? " solved" : " points"}</span>
                </span>
                <span aria-hidden className="shrink-0 text-2xl leading-none text-muted group-open:rotate-180">
                  ▾
                </span>
              </summary>
              <Split row={row} hasAmc={hasAmc} />
            </details>
          </li>
        );
      })}
    </ol>
  );
}

function Split({ row, hasAmc }: { row: LeaderboardRow; hasAmc: boolean }) {
  const parts = PARTS.map(({ label, column }) => ({ label, points: row[column] })).filter(
    ({ points }) => points !== 0,
  );
  const most = Math.max(...parts.map(({ points }) => points), 1);
  return (
    <div className="flex flex-col gap-3 border-t border-line px-4 py-3">
      {parts.length === 0 && <p className="text-muted">No points to show.</p>}
      {parts.length > 0 && (
        <ul className="flex flex-col gap-3">
          {parts.map(({ label, points }) => (
            <li key={label} className="flex flex-col gap-1">
              <span className="flex justify-between gap-3">
                <span>{label}</span>
                <span className="font-semibold">
                  {points.toLocaleString("en-US")}
                  <span className="sr-only"> points</span>
                </span>
              </span>
              <span
                aria-hidden
                className="h-2 rounded-full bg-accent"
                // The longest bar is their biggest part. A tiny part still shows a little.
                style={{ width: `${Math.max((points / most) * 100, 2)}%` }}
              />
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-muted">
        Daily FAMAT Problems solved: {row.daily_solved.toLocaleString("en-US")}
        {hasAmc && `. Daily AMC Problems solved: ${row.amc_daily_solved.toLocaleString("en-US")}`}
      </p>
    </div>
  );
}
