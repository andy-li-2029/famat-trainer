import type { ReactNode } from "react";
import { MathText } from "@/components/MathText";
import { QuestionView } from "@/components/QuestionView";
import { TeachMeLink } from "@/components/TeachMeLink";
import type { PracticeSet } from "@/lib/practice";

const VERDICTS = {
  correct: { text: "✓ Correct!", color: "text-correct" },
  wrong: { text: "✗ Not quite", color: "text-wrong" },
  blank: { text: "Here's the answer", color: "text-ink" },
};

/** One question that's graded right away: the form to answer it, then how it went and why. */
export function PracticeQuestion({
  result,
  learnParams,
  points,
  blankText = VERDICTS.blank.text,
  children,
}: {
  /** Null, or not checked yet, shows the form. */
  result: PracticeSet["questions"][number] | null;
  /** Added to the lesson link, so its "Back" button returns here. */
  learnParams: string;
  /** Shown next to how it went, like "+12 points". */
  points?: string;
  /** Said when they didn't answer. */
  blankText?: string;
  /** The form. */
  children: ReactNode;
}) {
  const checked = result?.checked ? result : null;
  const { question, answer, steps } = checked ?? {};
  const verdict = checked && VERDICTS[checked.outcome];

  return (
    <>
      {!checked ? (
        children
      ) : question && answer ? (
        <QuestionView
          question={question}
          selected={checked.picked}
          answer={{ correct: answer.correct }}
        />
      ) : (
        <p>A coach took this question out.</p>
      )}

      {/* Always on the page, so screen readers say what appears inside it. */}
      <div role="status" className="empty:hidden">
        {verdict && question && answer && (
          <p className={`text-xl font-semibold ${verdict.color}`}>
            {checked.outcome === "blank" ? blankText : verdict.text}
            {points && ` ${points}`}
          </p>
        )}
      </div>

      {question && answer?.solution && (
        <section className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4">
          <h2 className="font-semibold">Solution</h2>
          <MathText text={answer.solution} />
        </section>
      )}
      {question && steps && (
        <TeachMeLink href={`/learn/${question.id}?${learnParams}`} lessonTitle={steps.lessonTitle} />
      )}
    </>
  );
}
