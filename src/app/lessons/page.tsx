import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { requireEditor } from "@/lib/account";
import { getLessonList } from "@/lib/lessons";

export const metadata: Metadata = { title: "Check lessons" };

// For coaches and site admins: every lesson, and how much of it still needs checking.
export default function LessonsPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Check lessons</h1>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Lessons />
      </Suspense>
      <TextLink href="/lessons/upload">Upload lessons</TextLink>
      <TextLink href="/me">Back to Me</TextLink>
    </div>
  );
}

async function Lessons() {
  const { team } = await requireEditor();
  const lessons = await getLessonList(team.id);
  if (lessons.length === 0) return <p className="text-muted">No lessons yet.</p>;

  const next = lessons.find((lesson) => lesson.left > 0);
  const done = lessons.filter((lesson) => lesson.left === 0).length;
  return (
    <>
      <p className="text-muted">
        Students see a lesson, or a question&apos;s steps, only after you check it.{" "}
        {done} of {lessons.length} lessons are all done.
      </p>
      {next && (
        <Link
          href={`/lessons/${next.id}`}
          className="flex min-h-12 items-center justify-center rounded-lg bg-accent px-4 font-semibold text-on-accent"
        >
          Check the next lesson
        </Link>
      )}
      <ul className="flex flex-col gap-2">
        {lessons.map((lesson) => (
          <li key={lesson.id}>
            <Link
              href={`/lessons/${lesson.id}`}
              prefetch={false}
              className="flex min-h-14 items-center justify-between gap-4 rounded-lg border border-line bg-surface px-4 py-2"
            >
              <span className="min-w-0">
                <span className="block font-semibold break-words">{lesson.title}</span>
                <span className="text-sm text-muted">
                  {lesson.isLong
                    ? "Long lesson"
                    : `${lesson.questions} ${lesson.questions === 1 ? "question" : "questions"}`}
                </span>
              </span>
              <span
                className={`shrink-0 text-sm ${lesson.left === 0 ? "text-correct" : "text-muted"}`}
              >
                {lesson.left === 0 ? "✓ Checked" : `${lesson.left} to check`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
