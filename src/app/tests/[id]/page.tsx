import type { Metadata } from "next";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { ComingSoon } from "@/components/ComingSoon";
import { QuestionView } from "@/components/QuestionView";
import { requireMember } from "@/lib/account";
import { getTimedSet } from "@/lib/timed-set";
import { AnswerSlot, TestRunner } from "./TestRunner";

export const metadata: Metadata = { title: "Mock test" };

// One test: the questions while it's going, then the score.
export default function TestPage({ params }: PageProps<"/tests/[id]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Test params={params} />
    </Suspense>
  );
}

async function Test({ params }: Pick<PageProps<"/tests/[id]">, "params">) {
  const [{ userId }, { id }] = await Promise.all([requireMember(), params]);
  const test = await getTimedSet(userId, id);

  if (!test) {
    return (
      <>
        <p>There&apos;s no test here.</p>
        <TextLink href="/tests">Back to Tests</TextLink>
      </>
    );
  }

  if (test.status === "quit") {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-semibold">You quit this test</h1>
        <p className="text-muted">It wasn&apos;t scored, and it won&apos;t count.</p>
        <TextLink href="/tests">Back to Tests</TextLink>
      </div>
    );
  }

  if (test.status === "submitted") {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-semibold">Your score</h1>
        <p className="text-4xl font-semibold">
          {test.score} <span className="text-lg text-muted">out of {test.best}</span>
        </p>
        <p className="text-muted">You&apos;ll be able to go over each question here.</p>
        <ComingSoon task="1.14" />
        <TextLink href="/tests">Back to Tests</TextLink>
      </div>
    );
  }

  return (
    <TestRunner
      key={id}
      id={id}
      secondsLeft={test.secondsLeft}
      saved={Object.fromEntries(test.questions.map((q) => [q.position, q.answer]))}
    >
      {test.questions.map(({ position, question }) => (
        <AnswerSlot key={position} position={position}>
          {question ? (
            <QuestionView number={position} question={question} />
          ) : (
            <p className="text-muted">
              Question {position} was just taken out by a coach. Leave it blank.
            </p>
          )}
        </AnswerSlot>
      ))}
    </TestRunner>
  );
}
