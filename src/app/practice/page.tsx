import type { Metadata } from "next";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { Notice } from "@/components/Notice";
import { requireMember } from "@/lib/account";
import { getOpenPractice, getPracticeCounts, getPracticeFormat, getSourceChoices } from "@/lib/practice";
import { getFolders, hasSaved } from "@/lib/saved";
import { getReadyDivisions, getUnfinished } from "@/lib/timed-set";
import { LockedNotice } from "./LockedNotice";
import { getTopicProgress } from "@/lib/topic-progress";
import { ENOUGH_ANSWERS, weakTopics } from "@/lib/topic-stats";
import { PracticeForm, type TopicFocus } from "./PracticeForm";

export const metadata: Metadata = { title: "Practice" };

// "?topic=..." starts with that topic picked, and "?weak=1" with "Focus on my weak topics" on.
// The links on "Your topics" use them.
export default function PracticePage({ searchParams }: PageProps<"/practice">) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Practice</h1>
        <p className="text-muted">No timer. See the answer after each question.</p>
      </div>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Practice searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Practice({ searchParams }: Pick<PageProps<"/practice">, "searchParams">) {
  const [{ userId, team, division }, { topic, weak }] = await Promise.all([
    requireMember(),
    searchParams,
  ]);
  const test = await getUnfinished(userId, team.id);
  // The database refuses too. This just says so before they try.
  if (test && !test.timeRanOut) return <LockedNotice testId={test.id} />;

  const [format, divisions, counts, sources, typedCounts, typedSources, open, anySaved, folders] = await Promise.all([
    getPracticeFormat(),
    getReadyDivisions(team.id),
    getPracticeCounts(team.id, "choices"),
    getSourceChoices(team.id, "choices"),
    getPracticeCounts(team.id, "ciphering"),
    getSourceChoices(team.id, "ciphering"),
    getOpenPractice(userId, team.id),
    hasSaved(),
    getFolders(),
  ]);
  // They can practice another division too, so get the weak topics for each one with questions.
  const topicFocus = Object.fromEntries(
    await Promise.all(
      divisions
        .filter(({ id }) => [...counts, ...typedCounts].some((count) => count.divisionId === id))
        .map(async ({ id }): Promise<[string, TopicFocus]> => {
          const topics = await getTopicProgress(team.id, id);
          return [
            id,
            {
              weak: weakTopics(topics).map((t) => ({ id: t.id, name: t.name })),
              learning: topics.every(({ answered }) => answered < ENOUGH_ANSWERS),
            },
          ];
        }),
    ),
  );
  return (
    <>
      {open && (
        <Notice
          text={`You have ${open.total === null ? "an unlimited" : "a"} practice set going: ${open.done}${
            open.total === null ? "" : ` of ${open.total}`
          } done.`}
          href={`/practice/${open.id}`}
          link="Continue"
        />
      )}
      <TextLink href="/saved">Saved questions</TextLink>
      {format ? (
        <PracticeForm
          // A fresh form for each person (see setup/page.tsx) and each topic link.
          key={`${userId}|${topic}|${weak}`}
          format={format}
          divisions={divisions}
          questions={{
            choices: { counts, sources },
            ciphering: { counts: typedCounts, sources: typedSources },
          }}
          myDivisionId={division.id}
          startTopicId={typeof topic === "string" ? topic : ""}
          topicFocus={topicFocus}
          startWeak={weak === "1"}
          endsOldSet={open !== null}
          folders={anySaved ? folders : null}
        />
      ) : (
        <p>Free practice is turned off right now.</p>
      )}
    </>
  );
}
