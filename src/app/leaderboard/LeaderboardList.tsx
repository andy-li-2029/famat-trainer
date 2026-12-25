import type { LeaderboardRow } from "@/lib/progress";

/** The ranked list. Your own row has an accent border and "(you)". */
export function LeaderboardList({ rows }: { rows: LeaderboardRow[] }) {
  if (rows.length === 0) return <p className="text-muted">No students on the team yet.</p>;
  return (
    <ol className="flex flex-col gap-2">
      {rows.map((row, i) => (
        <li
          // Names can repeat, so the position keeps keys unique.
          key={i}
          aria-current={row.is_me ? "true" : undefined}
          className={`flex min-h-11 items-center gap-3 rounded-lg border-2 bg-surface px-4 py-2 ${
            row.is_me ? "border-accent" : "border-line"
          }`}
        >
          <span className="w-8 shrink-0 text-lg font-semibold text-muted">{row.place}</span>
          <span className="min-w-0 flex-1 wrap-anywhere">
            {row.display_name}
            {row.is_me && <span className="font-semibold"> (you)</span>}
          </span>
          <span className="shrink-0 font-semibold">
            {row.points.toLocaleString("en-US")}
            <span className="sr-only"> points</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
