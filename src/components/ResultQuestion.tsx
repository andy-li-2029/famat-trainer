import { MathText } from "@/components/MathText";
import { QuestionView } from "@/components/QuestionView";
import { ReportProblem } from "@/components/ReportProblem";
import { SaveQuestion } from "@/components/SaveQuestion";
import { TeachMeLink } from "@/components/TeachMeLink";
import type { Outcome, QuestionResult } from "@/lib/results";

export const OUTCOMES: Record<Outcome, { label: string; color: string }> = {
  correct: { label: "✓ Correct", color: "text-correct" },
  wrong: { label: "✗ Wrong", color: "text-wrong" },
  blank: { label: "– Blank", color: "text-muted" },
};

/** One graded question on a results screen. Goes inside ResultsBrowser and WithSaved. */
export function ResultQuestion({
  result,
  status,
  learnParams,
}: {
  result: QuestionResult;
  /** Shown next to the question number, like "✓ Correct · +5 points". */
  status: string;
  /** Tells the lesson page where its "Back" link goes. */
  learnParams: string;
}) {
  const { position, picked, outcome, question, answer, steps } = result;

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
        <p className={`text-sm font-semibold ${OUTCOMES[outcome].color}`}>{status}</p>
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
              href={`/learn/${question.id}?${learnParams}&n=${position}`}
              lessonTitle={steps.lessonTitle}
            />
          )}
          <SaveQuestion questionId={question.id} />
          <ReportProblem questionId={question.id} />
        </>
      ) : (
        <p className="text-muted">
          A coach took this question out.{picked && ` Your answer was ${picked}.`}
        </p>
      )}
    </section>
  );
}
