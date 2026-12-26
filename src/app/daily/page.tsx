import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { TextLink } from "@/components/AuthForm";
import { DailyWeek } from "@/components/DailyWeek";
import { PracticeQuestion } from "@/components/PracticeQuestion";
import { QuestionView } from "@/components/QuestionView";
import { ReportProblem } from "@/components/ReportProblem";
import { SaveQuestion } from "@/components/SaveQuestion";
import { WithSaved } from "@/components/WithSaved";
import { requireMember } from "@/lib/account";
import { getDailyCount, getDailyProblem, getDailyQuestion, getDailyResult } from "@/lib/daily";
import { answerDailyProblem } from "@/lib/daily-actions";
import { getUnfinished } from "@/lib/timed-set";
import { AnswerForm } from "../practice/[id]/AnswerForm";
import { LockedNotice } from "../practice/LockedNotice";

export const metadata: Metadata = { title: "Daily problem" };

// Today's question for your division: first to answer, then with its answer until midnight.
export default function DailyPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Daily problem</h1>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Daily />
      </Suspense>
    </div>
  );
}

async function Daily() {
  const { userId, team, division } = await requireMember();
  const daily = await getDailyProblem(team.id);
  if (!daily) {
    return (
      <>
        <p>
          {division.name} doesn&apos;t have a daily problem yet. It starts once enough{" "}
          {division.name} questions have been checked.
        </p>
        <TextLink href="/">Back to Home</TextLink>
      </>
    );
  }

  const { questionId, done } = daily;
  if (!done) {
    const test = await getUnfinished(userId, team.id);
    if (test && !test.timeRanOut) return <LockedNotice testId={test.id} />;
  }
  const [question, result, count] = await Promise.all([
    done ? null : getDailyQuestion(questionId),
    done ? getDailyResult(userId, done.attemptId) : null,
    done ? getDailyCount(team.id) : null,
  ]);

  return (
    <>
      <p className="text-muted">
        {done
          ? `${done.isCorrect ? `You earned ${result?.points ?? 0} points. ` : ""}A new one comes at midnight.`
          : "Everyone in your division gets this question today. You get one try."}
      </p>
      <PracticeQuestion result={result} learnParams="daily=1">
        {question ? (
          <AnswerForm key={questionId} check={answerDailyProblem.bind(null, questionId)} oneTry>
            <QuestionView question={question} />
          </AnswerForm>
        ) : (
          <p>A coach just took this question out. Reload the page for a new one.</p>
        )}
      </PracticeQuestion>

      {done && (
        <>
          {count && (
            <section className="rounded-lg border border-line bg-surface p-4">
              <DailyWeek count={count} />
            </section>
          )}
          <Link
            href="/practice"
            className="flex min-h-12 items-center justify-center rounded-lg bg-accent px-4 font-semibold text-on-accent"
          >
            Practice more
          </Link>
          {result?.question && (
            <>
              <WithSaved questionIds={[questionId]}>
                <SaveQuestion questionId={questionId} />
              </WithSaved>
              <ReportProblem key={questionId} questionId={questionId} />
            </>
          )}
        </>
      )}
    </>
  );
}
