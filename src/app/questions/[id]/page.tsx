import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { CheckButton } from "@/components/CheckButton";
import { QuestionView } from "@/components/QuestionView";
import { TeachMeLink } from "@/components/TeachMeLink";
import { requireEditor } from "@/lib/account";
import { forDisplay, getQuestion, teachMe } from "@/lib/question-bank";
import { setVerified } from "@/lib/question-bank-actions";

export const metadata: Metadata = { title: "Question" };

// One question with its answer, for coaches and site admins.
export default function QuestionPage({ params }: PageProps<"/questions/[id]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Question params={params} />
    </Suspense>
  );
}

async function Question({ params }: Pick<PageProps<"/questions/[id]">, "params">) {
  const [{ team }, { id }] = await Promise.all([requireEditor(), params]);
  const row = await getQuestion(team.id, id);
  if (!row) {
    return (
      <>
        <p>This question isn&apos;t in the bank anymore.</p>
        <TextLink href="/questions">Back to question bank</TextLink>
      </>
    );
  }

  const lesson = teachMe(row);
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Question {row.source_detail}</h1>
        <p className="text-muted">
          {row.source.name} · {row.division.name} ·{" "}
          {row.difficulty ? `Difficulty ${row.difficulty}` : "Difficulty not rated"}
        </p>
        <p className={row.verified ? "text-correct" : "text-muted"}>
          {row.verified ? "✓ Verified. Students can see it." : "Not verified. Students can't see it."}
        </p>
      </div>
      {!row.answer && (
        <p className="rounded-lg border border-wrong bg-surface p-3 text-wrong">
          This question has no answer yet. Tap Edit to add one.
        </p>
      )}
      <QuestionView {...forDisplay(row)} />
      {lesson && <TeachMeLink {...lesson} />}
      <div className="flex flex-wrap gap-2">
        <CheckButton
          key={row.id}
          save={setVerified.bind(null, row.id, !row.verified)}
          checked={row.verified}
          checkLabel="Verify"
          uncheckLabel="Unverify"
        />
        <Link
          href={`/questions/${row.id}/edit`}
          className="flex min-h-11 flex-1 items-center justify-center rounded-lg border border-muted bg-surface px-4 font-semibold"
        >
          Edit
        </Link>
      </div>
      <TextLink href={`/questions?source=${row.source.id}`}>All questions on this test</TextLink>
    </div>
  );
}
