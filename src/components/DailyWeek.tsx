import type { DailyCount } from "@/lib/daily";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** Your daily problems: how many you've solved, and how each day of this week went. */
export function DailyWeek({ count }: { count: DailyCount }) {
  return (
    <div className="flex flex-col gap-2">
      <p>
        <span className="text-2xl font-semibold">{count.solved.toLocaleString("en-US")}</span>{" "}
        <span className="text-muted">solved so far</span>
      </p>
      <ol aria-label="This week" className="grid grid-cols-7 text-center">
        {DAYS.map((day, i) => {
          const gotIt = count.week[i] ?? null;
          return (
            <li key={day} className="flex flex-col items-center gap-1">
              <span aria-hidden className="text-sm text-muted">
                {day[0]}
              </span>
              <Mark gotIt={gotIt} />
              <span className="sr-only">
                {day}: {gotIt === null ? "not answered" : gotIt ? "solved" : "tried"}
              </span>
            </li>
          );
        })}
      </ol>
      {count.week.includes(false) && (
        // Only needed once there's an empty circle to explain.
        <p aria-hidden className="flex items-center justify-center gap-1 text-sm text-muted">
          <Mark gotIt small /> solved
          <span className="ml-2" />
          <Mark gotIt={false} small /> tried
        </p>
      )}
    </div>
  );
}

/** A filled circle with a check for right, an empty one for tried, and a dash for nothing. */
function Mark({ gotIt, small = false }: { gotIt: boolean | null; small?: boolean }) {
  const circle = `flex items-center justify-center rounded-full font-semibold ${
    small ? "size-4 text-xs" : "size-6 text-sm"
  }`;
  if (gotIt === null) return <span aria-hidden className={`${circle} text-muted`}>–</span>;
  return gotIt ? (
    <span aria-hidden className={`${circle} bg-accent text-on-accent`}>✓</span>
  ) : (
    <span aria-hidden className={`${circle} border-2 border-accent`} />
  );
}
