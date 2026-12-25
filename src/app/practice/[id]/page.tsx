import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { TextLink } from "@/components/AuthForm";
import { MathText } from "@/components/MathText";
import { QuestionView } from "@/components/QuestionView";
import { OUTCOMES, ResultQuestion } from "@/components/ResultQuestion";
import { ReportProblem } from "@/components/ReportProblem";
import { ResultsBrowser } from "@/components/ResultsBrowser";
import { TeachMeLink } from "@/components/TeachMeLink";
import { requireMember } from "@/lib/account";
import { getPractice, type PracticeSet } from "@/lib/practice";
import { getUnfinished } from "@/lib/timed-set";
import { LockedNotice } from "../LockedNotice";
import { AnswerForm, StopButton } from "./AnswerForm";

export const metadata: Metadata = { title: "Practice" };

// One practice set. "?q=3" shows question 3: first to answer, then with its answer. Without
// that, it's the next question to do, or how they did once the set is over.
export default function PracticeSetPage(props: PageProps<"/practice/[id]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <PracticeSetView {...props} />
    </Suspense>
  );
}

async function PracticeSetView({ params, searchParams }: PageProps<"/practice/[id]">) {
  const [{ userId, team }, { id }, { q }] = await Promise.all([
    requireMember(),
    params,
    searchParams,
  ]);
  const set = await getPractice(userId, id);

  if (!set) {
    return (
      <>
        <p>There&apos;s no practice set here.</p>
        <TextLink href="/practice">Back to Practice</TextLink>
      </>
    );
  }
  if (set.status === "quit") {
    return (
      <>
        <p>You stopped before checking any questions, so this set doesn&apos;t count.</p>
        <TextLink href="/practice">Back to Practice</TextLink>
      </>
    );
  }

  const next = set.questions.find((question) => !question.checked)?.position;
  const current = set.questions.find((question) => question.position === Number(q));
  if (!current) {
    if (next) redirect(`/practice/${id}?q=${next}`);
    return <Summary id={id} set={set} />;
  }

  if (!current.checked) {
    const test = await getUnfinished(userId, team.id);
    if (test && !test.timeRanOut) return <LockedNotice testId={test.id} />;
  }
  return <Question id={id} set={set} current={current} next={next} />;
}

const VERDICTS = {
  correct: { text: "✓ Correct!", color: "text-correct" },
  wrong: { text: "✗ Not quite", color: "text-wrong" },
  blank: { text: "Here's the answer", color: "text-ink" },
};

function Question({
  id,
  set,
  current,
  next,
}: {
  id: string;
  set: PracticeSet;
  current: PracticeSet["questions"][number];
  /** The next question to do, if there is one. */
  next?: number;
}) {
  const { position, checked, picked, outcome, question, answer, steps } = current;
  const verdict = VERDICTS[outcome];

  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-semibold text-muted">
        Question {position}
        {!set.endless && ` of ${set.questions.length}`}
      </h1>

      {!checked ? (
        <AnswerForm key={position} id={id} position={position}>
          {question ? (
            <QuestionView question={question} />
          ) : (
            <p>A coach just took this question out. Tap “Show answer” to move on.</p>
          )}
        </AnswerForm>
      ) : question && answer ? (
        <QuestionView question={question} selected={picked} answer={{ correct: answer.correct }} />
      ) : (
        <p>A coach took this question out.</p>
      )}

      {/* Always on the page, so screen readers say what appears inside it. */}
      <div role="status" className="empty:hidden">
        {checked && question && answer && (
          <p className={`text-xl font-semibold ${verdict.color}`}>{verdict.text}</p>
        )}
      </div>

      {checked && (
        <>
          {question && answer?.solution && (
            <section className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4">
              <h2 className="font-semibold">Solution</h2>
              <MathText text={answer.solution} />
            </section>
          )}
          {question && steps && (
            <TeachMeLink
              href={`/learn/${question.id}?practice=${id}&n=${position}`}
              lessonTitle={steps.lessonTitle}
            />
          )}
          <Link
            href={next ? `/practice/${id}?q=${next}` : `/practice/${id}`}
            prefetch={false} // loading it early could show old answers
            className="flex min-h-12 items-center justify-center rounded-lg bg-accent px-4 font-semibold text-on-accent"
          >
            {next ? "Next question" : "See how you did"}
          </Link>
          {question && <ReportProblem key={question.id} questionId={question.id} />}
        </>
      )}
      {next && <StopButton id={id} />}
    </div>
  );
}

function Summary({ id, set }: { id: string; set: PracticeSet }) {
  const { questions } = set;
  const right = questions.filter((question) => question.outcome === "correct").length;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">Practice done</h1>
        <p className="text-4xl font-semibold">
          {right} <span className="text-lg text-muted">of {questions.length} right</span>
        </p>
      </div>
      <Link
        href="/practice"
        className="flex min-h-12 items-center justify-center rounded-lg bg-accent px-4 font-semibold text-on-accent"
      >
        Practice more
      </Link>
      <ResultsBrowser
        marks={questions.map(({ position, outcome }) => ({ position, outcome }))}
        startWithMissed
      >
        {questions.map((result) => (
          <ResultQuestion
            key={result.position}
            result={result}
            status={result.outcome === "blank" ? "– Answer shown" : OUTCOMES[result.outcome].label}
            learnParams={`summary=${id}`}
          />
        ))}
      </ResultsBrowser>
    </div>
  );
}
