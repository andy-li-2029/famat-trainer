import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { CheckButton } from "@/components/CheckButton";
import { LessonView, WorkedQuestionView } from "@/components/LessonView";
import { requireEditor } from "@/lib/account";
import { setLessonChecked, setStepsChecked } from "@/lib/lesson-actions";
import { getLessonList, getLessonToCheck } from "@/lib/lessons";

export const metadata: Metadata = { title: "Check a lesson" };

// For coaches and site admins: a lesson and the steps for every question that uses it, all on
// one page, each with its own "Looks right" button.
export default function LessonPage({ params }: PageProps<"/lessons/[id]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Check params={params} />
    </Suspense>
  );
}

async function Check({ params }: Pick<PageProps<"/lessons/[id]">, "params">) {
  const [{ team }, { id }] = await Promise.all([requireEditor(), params]);
  const [found, lessons] = await Promise.all([
    getLessonToCheck(team.id, id),
    getLessonList(team.id),
  ]);
  if (!found) {
    return (
      <>
        <p>This lesson isn&apos;t here anymore.</p>
        <TextLink href="/lessons">Back to Lessons</TextLink>
      </>
    );
  }

  const { lesson, questions } = found;
  // The next one down the list with something to check, starting over at the top if needed.
  const here = lessons.findIndex((item) => item.id === id);
  const next = [...lessons.slice(here + 1), ...lessons.slice(0, here)].find((item) => item.left > 0);

  return (
    <div className="flex flex-col gap-10">
      <section className="flex flex-col gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{lesson.title}</h1>
          <Status checked={lesson.verified} />
        </div>
        <LessonView lesson={lesson} />
        <div className="flex flex-wrap gap-2">
          <CheckButton
            save={setLessonChecked.bind(null, lesson.id, !lesson.verified)}
            checked={lesson.verified}
            checkLabel="Lesson looks right"
            uncheckLabel="Uncheck this lesson"
          />
        </div>
      </section>

      {questions.map((worked) => (
        <section key={worked.question.id} className="flex flex-col gap-4 border-t border-line pt-6">
          <div>
            <h2 className="text-lg font-semibold">{worked.label}</h2>
            <Status checked={worked.verified} />
          </div>
          <WorkedQuestionView worked={worked} />
          <div className="flex flex-wrap gap-2">
            <CheckButton
              save={setStepsChecked.bind(null, worked.question.id, !worked.verified)}
              checked={worked.verified}
              checkLabel="Steps look right"
              uncheckLabel="Uncheck these steps"
            />
          </div>
        </section>
      ))}

      <div className="flex flex-col gap-2">
        {next && (
          <Link
            href={`/lessons/${next.id}`}
            className="flex min-h-12 items-center justify-center rounded-lg border border-accent bg-surface px-4 text-center font-semibold text-accent"
          >
            Next to check: {next.title}
          </Link>
        )}
        <TextLink href="/lessons">Back to Lessons</TextLink>
      </div>
    </div>
  );
}

function Status({ checked }: { checked: boolean }) {
  return (
    <p className={checked ? "text-correct" : "text-muted"}>
      {checked ? "✓ Checked. Students can see it." : "Not checked. Students can't see it."}
    </p>
  );
}
