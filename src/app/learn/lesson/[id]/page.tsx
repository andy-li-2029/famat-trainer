import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { LessonView } from "@/components/LessonView";
import { requireMember } from "@/lib/account";
import { getLibraryLesson } from "@/lib/lessons";

export const metadata: Metadata = { title: "Lesson" };

// One long lesson, with a way to practice its topic.
export default function LibraryLessonPage({ params }: PageProps<"/learn/lesson/[id]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <LibraryLesson params={params} />
    </Suspense>
  );
}

async function LibraryLesson({ params }: Pick<PageProps<"/learn/lesson/[id]">, "params">) {
  const [{ team, division }, { id }] = await Promise.all([requireMember(), params]);
  const found = await getLibraryLesson(team.id, id);
  if (!found) {
    return (
      <>
        <p>This lesson isn&apos;t here.</p>
        <TextLink href="/learn">Back to Lessons</TextLink>
      </>
    );
  }

  const { lesson, places } = found;
  // A lesson can be listed in several divisions. Their own comes first.
  const place = places.find((item) => item.division.id === division.id) ?? places.at(0);
  const isMine = place?.division.id === division.id;
  return (
    <div className="flex flex-col gap-6">
      <div>
        {place && (
          <p className="text-sm font-semibold text-muted">
            {place.division.name} · {place.topic.name}
          </p>
        )}
        <h1 className="text-2xl font-semibold">{lesson.title}</h1>
        {!lesson.verified && (
          <p className="text-muted">
            This isn&apos;t checked yet, so students can&apos;t see it.{" "}
            <TextLink href={`/lessons/${lesson.id}`}>Check it</TextLink>
          </p>
        )}
      </div>
      <LessonView lesson={lesson} />
      {place && isMine && (
        <Link
          href={`/practice?topic=${place.topic.id}`}
          className="flex min-h-12 items-center justify-center rounded-lg bg-accent px-4 text-center font-semibold text-on-accent"
        >
          Practice {place.topic.name}
        </Link>
      )}
      <TextLink href={place ? `/learn?division=${place.division.id}` : "/learn"}>Back to Lessons</TextLink>
    </div>
  );
}
