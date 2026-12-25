import type { Metadata } from "next";
import { Suspense } from "react";
import { Notice } from "@/components/Notice";
import { requireMember } from "@/lib/account";
import { getOpenPractice, getPracticeFormat, getSourceChoices } from "@/lib/practice";
import { getReadyDivisions, getTopicChoices, getUnfinished } from "@/lib/timed-set";
import { LockedNotice } from "./LockedNotice";
import { PracticeForm } from "./PracticeForm";

export const metadata: Metadata = { title: "Practice" };

export default function PracticePage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Practice</h1>
        <p className="text-muted">No timer. See the answer after each question.</p>
      </div>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Practice />
      </Suspense>
    </div>
  );
}

async function Practice() {
  const { userId, team, division } = await requireMember();
  const test = await getUnfinished(userId, team.id);
  // The database refuses too. This just says so before they try.
  if (test && !test.timeRanOut) return <LockedNotice testId={test.id} />;

  const [format, divisions, topics, sources, open] = await Promise.all([
    getPracticeFormat(),
    getReadyDivisions(team.id),
    getTopicChoices(team.id),
    getSourceChoices(team.id),
    getOpenPractice(userId, team.id),
  ]);
  return (
    <>
      {open && (
        <Notice
          text={`You have a practice set going: ${open.done} of ${open.total} done.`}
          href={`/practice/${open.id}`}
          link="Continue"
        />
      )}
      {format ? (
        <PracticeForm
          key={userId} // a fresh form for each person (see setup/page.tsx)
          format={format}
          divisions={divisions}
          topics={topics}
          sources={sources}
          myDivisionId={division.id}
          endsOldSet={open !== null}
        />
      ) : (
        <p>Free practice is turned off right now.</p>
      )}
    </>
  );
}
