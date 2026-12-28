import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { TextLink } from "@/components/AuthForm";
import { PracticeQuestion } from "@/components/PracticeQuestion";
import { QuestionView } from "@/components/QuestionView";
import { ReportProblem } from "@/components/ReportProblem";
import { OUTCOMES, ResultQuestion } from "@/components/ResultQuestion";
import { ResultsBrowser } from "@/components/ResultsBrowser";
import { SaveQuestion } from "@/components/SaveQuestion";
import { WithSaved } from "@/components/WithSaved";
import { requireMember } from "@/lib/account";
import { getRound, type CipheringRound } from "@/lib/ciphering";
import { withSign } from "@/lib/points";
import { questionIds } from "@/lib/results";
import { CipheringRunner, ReadyButton, StopRound } from "./CipheringRunner";

export const metadata: Metadata = { title: "Ciphering" };

// One ciphering round. While it's going, this shows the open question, or else how the last one
// went. Once it's over, it's the recap. "?q=10" is only for the last question's result, because
// the round is already over by then.
export default function CipheringPage(props: PageProps<"/tests/ciphering/[id]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Round {...props} />
    </Suspense>
  );
}

async function Round({ params, searchParams }: PageProps<"/tests/ciphering/[id]">) {
  const [{ userId }, { id }, { q }] = await Promise.all([requireMember(), params, searchParams]);
  const round = await getRound(userId, id);

  if (!round) {
    return (
      <>
        <p>There&apos;s no ciphering round here.</p>
        <TextLink href="/tests">Back to Tests</TextLink>
      </>
    );
  }
  if (round.status === "quit") {
    return (
      <>
        <p>You stopped before doing any questions, so this round doesn&apos;t count.</p>
        <TextLink href="/tests">Back to Tests</TextLink>
      </>
    );
  }

  const { questions, usedMs, total, scoring } = round;
  const last = questions.at(-1);
  if (last && !last.checked && usedMs !== null) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="font-semibold text-muted">
          Question {last.position} of {total}
        </h1>
        <CipheringRunner
          key={last.position}
          id={id}
          position={last.position}
          isLast={last.position === total}
          usedMs={usedMs}
          scoring={scoring}
        >
          {last.question && <QuestionView question={last.question} />}
        </CipheringRunner>
      </div>
    );
  }
  if (round.status === "in_progress") {
    return last ? <Result id={id} round={round} result={last} /> : <Start id={id} round={round} />;
  }
  const asked = questions.find(({ position }) => position === Number(q));
  return asked ? <Result id={id} round={round} result={asked} /> : <Recap id={id} round={round} />;
}

/** Before the first question: the rules, and the button that starts the clock. */
function Start({ id, round }: { id: string; round: CipheringRound }) {
  const { points, seconds_each: each } = round.scoring;
  const minutes = Math.round((points.length * each) / 60);
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Ciphering</h1>
        {round.testName && <p className="text-muted wrap-anywhere">{round.testName}</p>}
      </div>
      <ul className="flex list-disc flex-col gap-2 pl-5">
        <li>
          {round.total} questions, one at a time, {minutes} minutes each.
        </li>
        <li>
          A right answer is worth {points.join(", then ")} points, going down each minute.
        </li>
        <li>You get one try on each question, and then you see the answer.</li>
        <li>The clock doesn&apos;t stop if you leave or refresh. Take a break between questions instead.</li>
        <li>Leaderboard points only count the first time you get a question right each season.</li>
      </ul>
      <ReadyButton id={id} position={1} label="I'm ready" />
      <StopRound id={id} points={null} />
    </div>
  );
}

/** How one question went, with its answer. */
function Result({
  id,
  round,
  result,
}: {
  id: string;
  round: CipheringRound;
  result: CipheringRound["questions"][number];
}) {
  const { position, question, points } = result;
  const isOver = round.status !== "in_progress";
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between gap-3 text-muted">
        <h1 className="font-semibold">
          Question {position} of {round.total}
        </h1>
        <p>
          Score: <span className="font-semibold text-ink">{round.score}</span>
        </p>
      </div>
      <PracticeQuestion
        result={result}
        learnParams={`ciphering=${id}&n=${position}`}
        points={points ? `${withSign(points)} points` : undefined}
        blankText="Time ran out."
      >
        {null}
      </PracticeQuestion>
      {isOver ? (
        <Link
          href={`/tests/ciphering/${id}`}
          prefetch={false} // loading it early could show old answers
          className="flex min-h-12 items-center justify-center rounded-lg bg-accent px-4 font-semibold text-on-accent"
        >
          See how you did
        </Link>
      ) : (
        <ReadyButton
          key={position}
          id={id}
          position={position + 1}
          label={`I'm ready for question ${position + 1}`}
        />
      )}
      {question && (
        <>
          <WithSaved questionIds={[question.id]}>
            <SaveQuestion questionId={question.id} />
          </WithSaved>
          <ReportProblem key={question.id} questionId={question.id} />
        </>
      )}
      {!isOver && <StopRound id={id} points={round.score} />}
    </div>
  );
}

function Recap({ id, round }: { id: string; round: CipheringRound }) {
  const { questions, score, scoring } = round;
  // One box for each number of points, and one for the misses.
  const boxes = [...scoring.points, 0].map((worth) => ({
    worth,
    count: questions.filter(({ points }) => points === worth).length,
  }));
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">Your ciphering score</h1>
        <p className="text-4xl font-semibold">
          {score}{" "}
          <span className="text-lg text-muted">
            out of {questions.length * Math.max(...scoring.points)}
          </span>
        </p>
        {round.testName && <p className="wrap-anywhere">{round.testName}</p>}
      </div>
      <dl className="flex gap-2 text-center">
        {boxes.map(({ worth, count }) => (
          <div key={worth} className="min-w-0 flex-1 rounded-lg border border-line bg-surface p-2">
            <dt className={`text-sm font-semibold ${worth ? "text-correct" : "text-wrong"}`}>
              {worth ? `${withSign(worth)} each` : "Missed"}
            </dt>
            <dd className="text-2xl font-semibold">{count}</dd>
          </div>
        ))}
      </dl>
      <WithSaved questionIds={questionIds(questions)}>
        <ResultsBrowser marks={questions.map(({ position, outcome }) => ({ position, outcome }))}>
          {questions.map((result) => (
            <ResultQuestion
              key={result.position}
              result={result}
              status={`${result.outcome === "blank" ? "– Time ran out" : OUTCOMES[result.outcome].label} · ${withSign(result.points)} points`}
              learnParams={`ciphering=${id}`}
            />
          ))}
        </ResultsBrowser>
      </WithSaved>
      <TextLink href="/tests">Back to Tests</TextLink>
    </div>
  );
}
