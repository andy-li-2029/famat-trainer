import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { TextLink } from "@/components/AuthForm";
import { MathText } from "@/components/MathText";
import { QuestionView } from "@/components/QuestionView";
import { SaveQuestion } from "@/components/SaveQuestion";
import { TeachMeLink } from "@/components/TeachMeLink";
import { TypedResult } from "@/components/TypedResult";
import { WithSaved } from "@/components/WithSaved";
import { requireMember } from "@/lib/account";
import { getFolders, getSavedPage, SAVED_PER_PAGE, type SavedQuestion } from "@/lib/saved";
import { getUnfinished } from "@/lib/timed-set";
import { LockedNotice } from "../practice/LockedNotice";
import { EditFolder, NewFolder } from "./FolderForms";

export const metadata: Metadata = { title: "Saved questions" };

// "?folder=..." shows one folder, and "?page=2" the next 20.
export default function SavedPage({ searchParams }: PageProps<"/saved">) {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Saved questions</h1>
        <p className="text-muted">Only you can see these.</p>
      </div>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Saved searchParams={searchParams} />
      </Suspense>
      <TextLink href="/practice">Back to Practice</TextLink>
    </div>
  );
}

const address = (folderId: string | null, page = 1) => {
  const params = new URLSearchParams();
  if (folderId) params.set("folder", folderId);
  if (page > 1) params.set("page", String(page));
  return params.size > 0 ? `/saved?${params}` : "/saved";
};

async function Saved({ searchParams }: Pick<PageProps<"/saved">, "searchParams">) {
  const [params, { userId, team }] = await Promise.all([searchParams, requireMember()]);
  const test = await getUnfinished(userId, team.id);
  if (test && !test.timeRanOut) {
    return <LockedNotice testId={test.id} what="Saved questions are" />;
  }

  const page = /^[1-9]\d{0,3}$/.test(String(params.page)) ? Number(params.page) : 1;
  const wanted = typeof params.folder === "string" ? params.folder : null;
  const [folders, { questions, count }] = await Promise.all([
    getFolders(),
    getSavedPage(wanted, page),
  ]);
  const folder = folders.find(({ id }) => id === wanted) ?? null;
  if (wanted && !folder) {
    return (
      <>
        <p>That folder isn&apos;t here anymore.</p>
        <TextLink href="/saved">See all saved questions</TextLink>
      </>
    );
  }

  const first = (page - 1) * SAVED_PER_PAGE;
  return (
    <>
      {folders.length > 0 && (
        <nav aria-label="Folders" className="flex flex-wrap gap-2">
          {[{ id: null, name: "All" }, ...folders].map(({ id, name }) => (
            <Link
              key={id}
              href={address(id)}
              prefetch={false} // there can be 30 of these
              aria-current={id === (folder?.id ?? null) ? "page" : undefined}
              className="flex min-h-11 max-w-full items-center rounded-lg border border-line bg-surface px-4 aria-[current=page]:border-accent aria-[current=page]:bg-accent aria-[current=page]:font-semibold aria-[current=page]:text-on-accent"
            >
              <span className="min-w-0 break-words">{name}</span>
            </Link>
          ))}
        </nav>
      )}
      {folder ? <EditFolder key={folder.id} folder={folder} /> : <NewFolder />}

      {questions.length === 0 ? (
        <p>
          {count > 0 || page > 1
            ? "There's nothing on this page."
            : folder
              ? "Nothing in this folder yet. Open “Folders” under any saved question to add it."
              : "Nothing saved yet. After you answer a question in practice, a test or the daily problem, tap “Save” under it."}
        </p>
      ) : (
        <>
          <p className="text-muted">
            {count === 1 ? "1 question" : `${count} questions`}, newest first
          </p>
          <WithSaved questionIds={questions.map(({ question }) => question.id)}>
            <ol className="flex flex-col gap-10">
              {questions.map((saved, i) => (
                <li key={saved.question.id} className="flex flex-col gap-3">
                  <h2 className="border-b border-line pb-1 font-semibold">
                    {first + i + 1} of {count}
                  </h2>
                  <SavedCard saved={saved} />
                </li>
              ))}
            </ol>
          </WithSaved>
        </>
      )}

      {(page > 1 || first + questions.length < count) && (
        <nav aria-label="Pages" className="flex justify-between gap-4">
          {page > 1 ? <TextLink href={address(wanted, page - 1)}>Newer</TextLink> : <span />}
          {first + questions.length < count && (
            <TextLink href={address(wanted, page + 1)}>Older</TextLink>
          )}
        </nav>
      )}
    </>
  );
}

function SavedCard({ saved: { question, answer, steps } }: { saved: SavedQuestion }) {
  const correct = answer?.correct;
  const choice = question.choices?.find(({ letter }) => letter === correct);
  return (
    <>
      <QuestionView question={question} />
      {answer && correct && (choice || typeof correct === "object") && (
        <details className="group/answer rounded-lg border border-line bg-surface">
          <summary className="flex min-h-11 cursor-pointer items-center px-4 font-semibold text-accent">
            <span className="group-open/answer:hidden">Show answer</span>
            <span className="hidden group-open/answer:inline">Hide answer</span>
          </summary>
          <div className="flex flex-col gap-3 px-4 pb-4">
            {typeof correct === "object" ? (
              <TypedResult typed={null} answer={correct} />
            ) : (
              choice && (
                <p className="font-semibold text-correct">
                  {choice.letter}. <MathText text={choice.text} inline />
                </p>
              )
            )}
            {answer.solution && <MathText text={answer.solution} />}
          </div>
        </details>
      )}
      {steps && (
        <TeachMeLink href={`/learn/${question.id}?saved=1`} lessonTitle={steps.lessonTitle} />
      )}
      <SaveQuestion questionId={question.id} />
    </>
  );
}
