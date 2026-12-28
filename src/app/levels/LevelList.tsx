import { LevelIcon } from "@/components/LevelIcon";
import { LEVELS, levelFor } from "@/lib/levels";

const format = (n: number) => n.toLocaleString("en-US");

/** Every level in order. Yours has an accent border and shows how far it is to the next one. */
export function LevelList({ points }: { points: number }) {
  const { level: mine, next, toGo } = levelFor(points);
  return (
    <ol className="flex flex-col gap-2">
      {LEVELS.map((level) => {
        const isMine = level === mine;
        const reached = level.from <= mine.from;
        return (
          <li
            key={level.name}
            aria-current={isMine ? "true" : undefined}
            className={`flex flex-col gap-3 rounded-lg border-2 bg-surface px-4 py-3 ${
              isMine ? "border-accent" : "border-line"
            }`}
          >
            <div className="flex items-center gap-3">
              <LevelIcon level={level} className={`size-8 ${reached ? "text-accent" : "text-muted"}`} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-semibold wrap-anywhere">{level.name}</span>
                {/* Said in words too, so it doesn't depend on seeing the colors. */}
                <span className="text-sm text-muted">
                  {isMine ? "You're here" : reached ? "Reached" : `${format(level.from - points)} to go`}
                </span>
              </span>
              <span className="shrink-0 text-right font-semibold">
                {format(level.from)} <span className="text-sm font-normal text-muted">points</span>
              </span>
            </div>
            {isMine && (
              <div className="flex flex-col gap-1">
                {next && (
                  <div aria-hidden className="h-2 overflow-hidden rounded-full bg-line">
                    <div
                      className="h-full rounded-full bg-accent"
                      style={{ width: `${((points - mine.from) / (next.from - mine.from)) * 100}%` }}
                    />
                  </div>
                )}
                <p className="text-sm text-muted">
                  You have {format(points)} points.{" "}
                  {next ? `${format(toGo)} more to reach ${next.name}.` : "That's the top level!"}
                </p>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
