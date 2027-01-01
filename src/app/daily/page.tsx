import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { TextLink } from "@/components/AuthForm";
import { AmcCredit } from "@/components/AmcCredit";
import { DailyWeek } from "@/components/DailyWeek";
import { PracticeQuestion } from "@/components/PracticeQuestion";
import { QuestionView } from "@/components/QuestionView";
import { ReportProblem } from "@/components/ReportProblem";
import { SaveQuestion } from "@/components/SaveQuestion";
import { WithSaved } from "@/components/WithSaved";
import { getAmcLevel, getDivisions, requireMember } from "@/lib/account";
import { getDailyCount, getDailyProblem, getDailyQuestion, getDailyResult } from "@/lib/daily";
import { answerDailyProblem } from "@/lib/daily-actions";
import { programFrom } from "@/lib/programs";
import { getUnfinished } from "@/lib/timed-set";
import { AnswerForm } from "../practice/[id]/AnswerForm";
import { LockedNotice } from "../practice/LockedNotice";

export const metadata: Metadata = { title: "Daily problems" };

// Today's question for your division: first to answer, then with its answer until midnight.
// "?contest=amc" is the AMC one, for your AMC level.
export default function DailyPage({ searchParams }: PageProps<"/daily">) {
  return (
    <div className="flex flex-col gap-4">
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Daily searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Daily({ searchParams }: Pick<PageProps<"/daily">, "searchParams">) {
  const [{ userId, team, division }, { contest }] = await Promise.all([requireMember(), searchParams]);
  const program = programFrom(contest);
  const isAmc = program === "amc";
  const heading = (
    <h1 className="text-2xl font-semibold">{isAmc ? "Daily AMC Problem" : "Daily FAMAT Problem"}</h1>
  );
  const daily = await getDailyProblem(team.id, program);
  if (!daily) {
    const name = isAmc ? await amcLevelName(team.id) : division.name;
    return (
      <>
        {heading}
        <p>
          {name} doesn&apos;t have a {isAmc ? "Daily AMC Problem" : "Daily FAMAT Problem"} yet. It starts once enough {name} questions have
          been checked.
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
    done ? getDailyCount(team.id, program) : null,
  ]);

  return (
    <>
      {heading}
      <p className="text-muted">
        {done
          ? `${done.isCorrect ? `You earned ${result?.points ?? 0} points. ` : ""}A new one comes at midnight.`
          : isAmc
            ? "Everyone at your AMC level gets this question today. You get one try."
            : "Everyone in your division gets this question today. You get one try."}
      </p>
      <PracticeQuestion result={result} learnParams={isAmc ? "daily=amc" : "daily=1"}>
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
            href={isAmc ? "/practice?contest=amc" : "/practice"}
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
      {isAmc && <AmcCredit />}
    </>
  );
}

async function amcLevelName(teamId: string) {
  const [levels, { levelId }] = await Promise.all([getDivisions("amc"), getAmcLevel(teamId)]);
  return levels.find(({ id }) => id === levelId)?.name ?? "The AMC";
}
