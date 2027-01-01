import Link from "next/link";
import { DailyWeek } from "@/components/DailyWeek";
import type { Program } from "@/lib/programs";
import type { DailyCount, DailyProblem } from "@/lib/daily";

/** The Home page's link to today's problem, or how it went. */
export function DailyCard({
  daily,
  count,
  divisionName,
  program = "famat",
}: {
  daily: DailyProblem;
  count: DailyCount;
  /** Or the AMC level. */
  divisionName: string;
  program?: Program;
}) {
  const { done } = daily;
  const isAmc = program === "amc";
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-semibold text-muted">{isAmc ? "Daily AMC Problem" : "Daily FAMAT Problem"}</h2>
        {!done ? (
          <p>Today&apos;s {divisionName} question is ready. You get one try.</p>
        ) : (
          <p>
            {done.isCorrect ? (
              <span className="font-semibold text-correct">✓ You got it right.</span>
            ) : (
              <span className="font-semibold text-wrong">✗ You missed this one.</span>
            )}{" "}
            A new one comes at midnight.
          </p>
        )}
      </div>
      <DailyWeek count={count} />
      <Link
        href={isAmc ? "/daily?contest=amc" : "/daily"}
        prefetch={false} // loading it early could show an old question
        className={`flex min-h-11 items-center justify-center rounded-lg px-4 font-semibold ${
          done ? "border border-line" : "bg-accent text-on-accent"
        }`}
      >
        {done ? "See the solution" : isAmc ? "Do today's AMC problem" : "Do today's FAMAT problem"}
      </Link>
    </section>
  );
}
