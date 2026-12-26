import type { Metadata } from "next";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { Notice } from "@/components/Notice";
import { requireMember } from "@/lib/account";
import { getOpenPractice, getPracticeCounts, getPracticeFormat, getSourceChoices } from "@/lib/practice";
import { getFolders, hasSaved } from "@/lib/saved";
import { getReadyDivisions, getUnfinished } from "@/lib/timed-set";
import { LockedNotice } from "./LockedNotice";
import { PracticeForm } from "./PracticeForm";

export const metadata: Metadata = { title: "Practice" };

// "?topic=..." starts with that topic picked. The links on "Your topics" use it.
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
  const [{ userId, team, division }, { topic }] = await Promise.all([
    requireMember(),
    searchParams,
  ]);
  const test = await getUnfinished(userId, team.id);
  // The database refuses too. This just says so before they try.
  if (test && !test.timeRanOut) return <LockedNotice testId={test.id} />;

  const [format, divisions, counts, sources, open, anySaved, folders] = await Promise.all([
    getPracticeFormat(),
    getReadyDivisions(team.id),
    getPracticeCounts(team.id),
    getSourceChoices(team.id),
    getOpenPractice(userId, team.id),
    hasSaved(),
    getFolders(),
  ]);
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
          key={`${userId}|${topic}`}
          format={format}
          divisions={divisions}
          counts={counts}
          sources={sources}
          myDivisionId={division.id}
          startTopicId={typeof topic === "string" ? topic : ""}
          endsOldSet={open !== null}
          folders={anySaved ? folders : null}
        />
      ) : (
        <p>Free practice is turned off right now.</p>
      )}
    </>
  );
}
