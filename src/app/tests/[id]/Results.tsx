import { TextLink } from "@/components/AuthForm";
import { OUTCOMES, ResultQuestion } from "@/components/ResultQuestion";
import { ResultsBrowser } from "@/components/ResultsBrowser";
import { WithSaved } from "@/components/WithSaved";
import { withSign } from "@/lib/points";
import { getPointsPaid, getResults, questionIds, type Outcome } from "@/lib/results";
import type { TimedSet } from "@/lib/timed-set";

// A graded test: the score, where the points came from, and every question with its answer.
// The math is drawn on the server; only the number grid and the switch run in the browser.
export async function Results({
  userId,
  id,
  test: { score, best, testName, isRetake },
}: {
  userId: string;
  id: string;
  test: Extract<TimedSet, { status: "submitted" }>;
}) {
  const [results, paid] = await Promise.all([
    getResults(userId, id),
    isRetake ? getPointsPaid(userId, id) : null,
  ]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">Your score</h1>
        <p className="text-4xl font-semibold">
          {score} <span className="text-lg text-muted">out of {best}</span>
        </p>
        {testName && <p className="wrap-anywhere">{testName}</p>}
        {paid !== null && (
          <p className="text-muted">
            This was a retake, so it added {pointsText(paid)} to the leaderboard: only questions
            you hadn&apos;t gotten right yet this season count.
          </p>
        )}
      </div>

      <dl className="grid grid-cols-3 gap-2 text-center">
        {(["correct", "wrong", "blank"] satisfies Outcome[]).map((outcome) => {
          const { label, color } = OUTCOMES[outcome];
          const these = results.filter((result) => result.outcome === outcome);
          const points = these.reduce((sum, result) => sum + result.points, 0);
          return (
            <div key={outcome} className="rounded-lg border border-line bg-surface p-2">
              <dt className={`text-sm font-semibold ${color}`}>{label}</dt>
              <dd>
                <span className="block text-2xl font-semibold">{these.length}</span>
                <span className="text-sm text-muted">{pointsText(points)}</span>
              </dd>
            </div>
          );
        })}
      </dl>

      <WithSaved questionIds={questionIds(results)}>
        <ResultsBrowser marks={results.map(({ position, outcome }) => ({ position, outcome }))}>
          {results.map((result) => (
            <ResultQuestion
              key={result.position}
              result={result}
              status={`${OUTCOMES[result.outcome].label} · ${pointsText(result.points)}`}
              learnParams={`test=${id}`}
            />
          ))}
        </ResultsBrowser>
      </WithSaved>

      <TextLink href="/tests">Back to Tests</TextLink>
    </div>
  );
}

const pointsText = (points: number) =>
  `${withSign(points)} ${Math.abs(points) === 1 ? "point" : "points"}`;
