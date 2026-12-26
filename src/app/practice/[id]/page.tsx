import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { TextLink } from "@/components/AuthForm";
import { PracticeQuestion } from "@/components/PracticeQuestion";
import { QuestionView } from "@/components/QuestionView";
import { OUTCOMES, ResultQuestion } from "@/components/ResultQuestion";
import { ReportProblem } from "@/components/ReportProblem";
import { ResultsBrowser } from "@/components/ResultsBrowser";
import { SaveQuestion } from "@/components/SaveQuestion";
import { WithSaved } from "@/components/WithSaved";
import { requireMember } from "@/lib/account";
import { getPractice, type PracticeSet } from "@/lib/practice";
import { checkAnswer, checkTypedAnswer } from "@/lib/practice-actions";
import { questionIds } from "@/lib/results";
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
  const { position, checked, question } = current;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-semibold text-muted">
        Question {position}
        {!set.endless && ` of ${set.questions.length}`}
      </h1>

      <PracticeQuestion result={current} learnParams={`practice=${id}&n=${position}`}>
        <AnswerForm
          key={position}
          check={(question?.choices === null ? checkTypedAnswer : checkAnswer).bind(null, id, position)}
        >
          {question ? (
            <QuestionView question={question} />
          ) : (
            <p>A coach just took this question out. Tap “Show answer” to move on.</p>
          )}
        </AnswerForm>
      </PracticeQuestion>

      {checked && (
        <>
          <Link
            href={next ? `/practice/${id}?q=${next}` : `/practice/${id}`}
            prefetch={false} // loading it early could show old answers
            className="flex min-h-12 items-center justify-center rounded-lg bg-accent px-4 font-semibold text-on-accent"
          >
            {next ? "Next question" : "See how you did"}
          </Link>
          {question && (
            <>
              <WithSaved questionIds={[question.id]}>
                <SaveQuestion questionId={question.id} />
              </WithSaved>
              <ReportProblem key={question.id} questionId={question.id} />
            </>
          )}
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
      <WithSaved questionIds={questionIds(questions)}>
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
      </WithSaved>
    </div>
  );
}
