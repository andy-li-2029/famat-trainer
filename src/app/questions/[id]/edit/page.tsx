import type { Metadata } from "next";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { requireEditor } from "@/lib/account";
import { getQuestion } from "@/lib/question-bank";
import { EditForm } from "./EditForm";
import { PictureEditor } from "./PictureEditor";

export const metadata: Metadata = { title: "Edit question" };

// For coaches and site admins. ?from=check in the address means they came from checking a
// test, so they go back there afterwards.
export default function EditPage(props: PageProps<"/questions/[id]/edit">) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Edit question</h1>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Edit {...props} />
      </Suspense>
    </div>
  );
}

async function Edit({ params, searchParams }: PageProps<"/questions/[id]/edit">) {
  const [{ userId, team }, { id }, { from }] = await Promise.all([
    requireEditor(),
    params,
    searchParams,
  ]);
  const question = await getQuestion(team.id, id);
  if (!question) {
    return (
      <>
        <p>This question isn&apos;t in the bank anymore.</p>
        <TextLink href="/questions">Back to question bank</TextLink>
      </>
    );
  }
  return (
    <>
      <p className="text-muted">
        {question.source_detail} · {question.source.name}
      </p>
      <PictureEditor
        key={userId + question.id}
        questionId={question.id}
        saved={question.images}
        verified={question.verified}
      />
      <EditForm
        // A fresh form for each person (see setup/page.tsx), and whenever the saved question
        // changes, so old typing can't overwrite a newer version. Pictures save by themselves
        // (and unverify the question), and that shouldn't throw away what someone is typing.
        key={userId + JSON.stringify({ ...question, images: null, verified: null })}
        question={question}
        backTo={
          from === "check"
            ? `/questions/check?source=${question.source.id}`
            : `/questions/${question.id}`
        }
      />
    </>
  );
}
