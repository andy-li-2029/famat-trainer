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
import { resolveReports } from "@/lib/report-actions";
import { getReports, reasonName, type Report } from "@/lib/reports";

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

  const reports = await getReports(row.id);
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
      {reports.length > 0 && <Reports reports={reports} />}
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

/** What students said is wrong with this question, until someone marks it done. */
function Reports({ reports }: { reports: Report[] }) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-wrong bg-surface p-4">
      <h2 className="font-semibold">Reported by students</h2>
      <ul className="flex flex-col gap-2">
        {reports.map(({ id, reason, note, reporter }) => (
          <li key={id}>
            <p className="break-words">
              <span className="font-semibold text-wrong">{reasonName(reason)}</span>
              <span className="text-muted"> from {reporter?.display_name ?? "a student"}</span>
            </p>
            {note && <p className="break-words whitespace-pre-wrap">{note}</p>}
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted">
        Edit fixes the question and Unverify hides it from students. When you&apos;re finished, or
        if nothing is wrong, mark it done.
      </p>
      <div className="flex">
        <CheckButton
          save={resolveReports.bind(null, reports.map(({ id }) => id))}
          checked={false}
          checkLabel="Mark as done"
          uncheckLabel=""
        />
      </div>
      <TextLink href="/questions/reports">All reported questions</TextLink>
    </section>
  );
}
