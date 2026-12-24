import { TextLink } from "@/components/AuthForm";
import { MathText } from "@/components/MathText";
import { QuestionView } from "@/components/QuestionView";
import { TeachMeLink } from "@/components/TeachMeLink";
import { withSign } from "@/lib/points";
import { getResults, type Outcome, type QuestionResult } from "@/lib/results";
import { ResultsBrowser } from "./ResultsBrowser";

const OUTCOMES: { outcome: Outcome; label: string; color: string }[] = [
  { outcome: "correct", label: "✓ Correct", color: "text-correct" },
  { outcome: "wrong", label: "✗ Wrong", color: "text-wrong" },
  { outcome: "blank", label: "– Blank", color: "text-muted" },
];

// A graded test: the score, where the points came from, and every question with its answer.
// The math is drawn on the server; only the number grid and the switch run in the browser.
export async function Results({
  userId,
  id,
  score,
  best,
}: {
  userId: string;
  id: string;
  score: number;
  best: number;
}) {
  const results = await getResults(userId, id);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">Your score</h1>
        <p className="text-4xl font-semibold">
          {score} <span className="text-lg text-muted">out of {best}</span>
        </p>
      </div>

      <dl className="grid grid-cols-3 gap-2 text-center">
        {OUTCOMES.map(({ outcome, label, color }) => {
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

      <ResultsBrowser marks={results.map(({ position, outcome }) => ({ position, outcome }))}>
        {results.map((result) => (
          <Question key={result.position} testId={id} result={result} />
        ))}
      </ResultsBrowser>

      <TextLink href="/tests">Back to Tests</TextLink>
    </div>
  );
}

const pointsText = (points: number) =>
  `${withSign(points)} ${Math.abs(points) === 1 ? "point" : "points"}`;

function Question({ testId, result }: { testId: string; result: QuestionResult }) {
  const { position, picked, outcome, points, question, answer, steps } = result;
  const { label, color } = OUTCOMES.find((o) => o.outcome === outcome)!;

  return (
    <section
      id={`question-${position}`}
      // Lets the number grid move the keyboard and screen reader here too.
      tabIndex={-1}
      // The switch in ResultsBrowser hides the ones they got right. The margin leaves room
      // for the app's header when jumping here.
      className={`flex scroll-mt-20 flex-col gap-3 outline-none ${
        outcome === "correct" ? "group-data-missed/results:hidden" : ""
      }`}
    >
      <div className="flex items-baseline justify-between gap-3 border-b border-line pb-1">
        <h2 className="font-semibold">Question {position}</h2>
        <p className={`text-sm font-semibold ${color}`}>
          {label} · {pointsText(points)}
        </p>
      </div>

      {question && answer ? (
        <>
          <QuestionView
            question={question}
            selected={picked}
            answer={{ correct: answer.correct }}
          />
          {answer.solution && (
            <details className="group/solution rounded-lg border border-line bg-surface">
              <summary className="flex min-h-11 cursor-pointer items-center px-4 font-semibold text-accent">
                <span className="group-open/solution:hidden">Show solution</span>
                <span className="hidden group-open/solution:inline">Hide solution</span>
              </summary>
              <div className="px-4 pb-4">
                <MathText text={answer.solution} />
              </div>
            </details>
          )}
          {steps && (
            <TeachMeLink
              href={`/learn/${question.id}?test=${testId}&n=${position}`}
              lessonTitle={steps.lessonTitle}
            />
          )}
        </>
      ) : (
        <p className="text-muted">
          A coach took this question out.{picked && ` You picked ${picked}.`}
        </p>
      )}
    </section>
  );
}
