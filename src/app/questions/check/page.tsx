import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { QuestionView } from "@/components/QuestionView";
import { TeachMeLink } from "@/components/TeachMeLink";
import { requireEditor } from "@/lib/account";
import { findQuestions, forDisplay, getTests, teachMe } from "@/lib/question-bank";
import { Checker } from "./Checker";

export const metadata: Metadata = { title: "Check questions" };

// For coaches and site admins. Without ?source=... in the address you pick a test. With it,
// you go through that test's unverified questions one at a time.
export default function CheckPage({ searchParams }: PageProps<"/questions/check">) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Check questions</h1>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Check searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Check({ searchParams }: Pick<PageProps<"/questions/check">, "searchParams">) {
  const [{ userId, team }, { source }] = await Promise.all([requireEditor(), searchParams]);
  const tests = await getTests(team.id);
  const test = tests.find(({ id }) => id === source);
  if (!test) return <TestPicker tests={tests.filter(({ unchecked }) => unchecked > 0)} />;

  const { questions } = await findQuestions(team.id, { sourceId: test.id, verified: false });
  return (
    <>
      <p className="text-muted">{test.name}</p>
      <Checker
        key={userId + test.id} // start over for another person or test (see setup/page.tsx)
        total={test.total}
        // All of them at once, already drawn, so the next one shows without any waiting.
        items={questions.map((row) => {
          const lesson = teachMe(row);
          return {
            id: row.id,
            label: row.source_detail ?? "Question",
            difficulty: row.difficulty,
            hasAnswer: row.answer !== null,
            content: (
              <div className="flex flex-col gap-4">
                <QuestionView {...forDisplay(row)} />
                {lesson && <TeachMeLink {...lesson} />}
              </div>
            ),
          };
        })}
      />
    </>
  );
}

function TestPicker({ tests }: { tests: Awaited<ReturnType<typeof getTests>> }) {
  return (
    <>
      {tests.length === 0 ? (
        <p>Every question has been checked. Nice work!</p>
      ) : (
        <>
          <p className="text-muted">Students see a question only after you verify it. Pick a test.</p>
          <ul className="flex flex-col gap-2">
            {tests.map((test) => (
              <li key={test.id}>
                <Link
                  href={`/questions/check?source=${test.id}`}
                  className="flex min-h-14 items-center justify-between gap-4 rounded-lg border border-line bg-surface px-4 py-2"
                >
                  <span className="min-w-0 font-semibold break-words">{test.name}</span>
                  <span className="shrink-0 text-sm text-muted">
                    {test.unchecked} of {test.total} left
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      <TextLink href="/questions">Back to question bank</TextLink>
    </>
  );
}
