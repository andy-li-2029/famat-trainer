import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { MathText } from "@/components/MathText";
import { requireEditor } from "@/lib/account";
import { getReportedQuestions, reasonName, type ReportedQuestion } from "@/lib/reports";

export const metadata: Metadata = { title: "Reported questions" };

// For coaches and site admins: questions that students said have a problem.
export default function ReportsPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Reported questions</h1>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Reports />
      </Suspense>
      <TextLink href="/questions">Back to question bank</TextLink>
    </div>
  );
}

async function Reports() {
  const { team } = await requireEditor();
  const questions = await getReportedQuestions(team.id);
  if (questions.length === 0) return <p>No open reports.</p>;
  return (
    <>
      <p className="text-muted">Tap a question to see its answer, fix it, or hide it.</p>
      <ul className="flex flex-col gap-3">
        {questions.map((question) => (
          <li key={question.id}>
            <Reported question={question} />
          </li>
        ))}
      </ul>
    </>
  );
}

/** One question in the list. The link's invisible "after" layer makes the whole card tappable. */
function Reported({ question }: { question: ReportedQuestion }) {
  const { id, source_detail, source, verified, prompt, reports } = question;
  const reasons = [...new Set(reports.map(({ reason }) => reasonName(reason)))];
  return (
    <article className="relative flex flex-col gap-2 rounded-lg border border-line bg-surface p-4 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent">
      <div className="flex items-start justify-between gap-3">
        <h2 className="min-w-0 font-semibold break-words">
          <Link
            href={`/questions/${id}`}
            className="outline-none after:absolute after:inset-0 after:content-['']"
          >
            {source_detail} {source.name}
          </Link>
        </h2>
        <span className="shrink-0 text-sm text-muted">
          {reports.length === 1 ? "1 report" : `${reports.length} reports`}
        </span>
      </div>
      <p className="font-semibold text-wrong">{reasons.join(", ")}</p>
      <div className="max-h-24 overflow-hidden">
        <MathText text={prompt} />
      </div>
      {!verified && <p className="text-sm text-muted">Hidden from students right now</p>}
    </article>
  );
}
