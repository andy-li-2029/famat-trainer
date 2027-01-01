import type { Metadata } from "next";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { Notice } from "@/components/Notice";
import { AmcCredit } from "@/components/AmcCredit";
import { ContestSwitch } from "@/components/ContestSwitch";
import { getAmcLevel, getDivisions, requireMember } from "@/lib/account";
import { getOpenPractice, getPracticeCounts, getPracticeFormat } from "@/lib/practice";
import { programFrom } from "@/lib/programs";
import { getFolders, hasSaved } from "@/lib/saved";
import { getReadyDivisions, getUnfinished } from "@/lib/timed-set";
import { LockedNotice } from "./LockedNotice";
import { getTopicProgress } from "@/lib/topic-progress";
import { ENOUGH_ANSWERS, weakTopics } from "@/lib/topic-stats";
import { PracticeForm, type TopicFocus } from "./PracticeForm";

export const metadata: Metadata = { title: "Practice" };

// "?topic=..." starts with that topic picked, and "?weak=1" with "Focus on my weak topics" on.
// The links on "Your topics" use them. "?contest=amc" is for AMC practice.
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
  const [{ userId, team, division }, { topic, weak, contest }] = await Promise.all([
    requireMember(),
    searchParams,
  ]);
  const test = await getUnfinished(userId, team.id);
  // The database refuses too. This just says so before they try.
  if (test && !test.timeRanOut) return <LockedNotice testId={test.id} />;

  const amcLevels = await getDivisions("amc");
  const program = amcLevels.length > 0 ? programFrom(contest) : "famat";
  const isAmc = program === "amc";
  const [myDivisionId, format, divisions, allCounts, allTyped, open, anySaved, folders] = await Promise.all([
    isAmc ? getAmcLevel(team.id).then(({ levelId }) => levelId ?? "") : division.id,
    getPracticeFormat(program),
    getReadyDivisions(team.id, "tests", program),
    getPracticeCounts(team.id, "choices"),
    getPracticeCounts(team.id, "ciphering"),
    getOpenPractice(userId, team.id),
    hasSaved(),
    getFolders(),
  ]);
  // The counts come back for both contests.
  const shown = new Set(divisions.map(({ id }) => id));
  const counts = allCounts.filter(({ divisionId }) => shown.has(divisionId));
  const typedCounts = allTyped.filter(({ divisionId }) => shown.has(divisionId));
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
      {amcLevels.length > 0 && <ContestSwitch path="/practice" current={program} />}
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
          key={`${userId}|${program}|${topic}|${weak}`}
          program={program}
          format={format}
          divisions={divisions}
          questions={{ choices: counts, ciphering: typedCounts }}
          myDivisionId={myDivisionId}
          startTopicId={typeof topic === "string" ? topic : ""}
          topicFocus={topicFocus}
          startWeak={weak === "1"}
          endsOldSet={open !== null}
          folders={anySaved ? folders : null}
        />
      ) : (
        <p>{isAmc ? "AMC practice" : "Free practice"} is turned off right now.</p>
      )}
      {isAmc && <AmcCredit />}
    </>
  );
}
