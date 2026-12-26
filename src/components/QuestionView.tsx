import { ChoiceList } from "@/components/ChoiceList";
import { MathText } from "@/components/MathText";
import { TypedAnswerBox } from "@/components/TypedAnswerBox";
import { TypedResult } from "@/components/TypedResult";
import type {
  ChoiceLetter,
  QuestionAnswer,
  QuestionForDisplay,
} from "@/lib/question";

// One whole question: shared setup text, prompt, images, A–E choices or a box to
// type in, and (in show-answer mode) the solution. A server component: the math is rendered here
// on the server and only ChoiceList or TypedAnswerBox runs in the browser.
//
// Show-answer mode is on when `answer` is passed. Only pass it after the
// student has submitted (results screen) or for coaches/admins (upload
// preview), never while a student is still answering.

type Props = {
  question: QuestionForDisplay;
  /** Shown as "Question 3". Leave out to hide the heading. */
  number?: number;
  /** The student's current answer, if any: a letter, or what they typed. */
  selected?: string | null;
  /** Called when the student picks or clears an answer. Must be a server
   *  action when QuestionView is rendered by a server component. */
  onSelect?: (letter: ChoiceLetter | null) => void | Promise<void>;
  answer?: QuestionAnswer;
};

export function QuestionView({
  question,
  number,
  selected = null,
  onSelect,
  answer,
}: Props) {
  return (
    <article className="flex flex-col gap-4">
      {number !== undefined && (
        <h2 className="text-sm font-semibold text-muted">Question {number}</h2>
      )}

      {question.sharedStem && (
        <div className="border-l-4 border-line pl-3 text-lg">
          <MathText text={question.sharedStem} />
        </div>
      )}

      <div className="text-lg">
        <MathText text={question.prompt} />
      </div>

      {question.images.map((image, i) => (
        // A plain <img> instead of Next's <Image>: Next's version resizes
        // images through Vercel, which has a small free-plan limit, and our
        // diagrams are already small. The "figure" background stays light in
        // every theme because diagrams are drawn in dark ink for paper.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={image.src}
          src={image.src}
          alt={image.alt ?? `Figure ${i + 1} for this question`}
          loading="lazy"
          className="h-auto max-h-80 w-auto max-w-full self-start rounded-lg border border-line bg-figure p-2"
        />
      ))}

      {question.choices ? (
        <ChoiceList
          name={`question-${question.id}`}
          defaultSelected={selected}
          onSelect={onSelect}
          reveal={typeof answer?.correct === "string" ? { correct: answer.correct, selected } : undefined}
          choices={question.choices.map((choice) => ({
            letter: choice.letter,
            content: <MathText text={choice.text} inline />,
          }))}
        />
      ) : typeof answer?.correct === "object" ? (
        <TypedResult typed={selected} answer={answer.correct} />
      ) : (
        <TypedAnswerBox />
      )}

      {answer?.solution && (
        <section className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4">
          <h3 className="font-semibold">Solution</h3>
          <MathText text={answer.solution} />
        </section>
      )}
    </article>
  );
}
