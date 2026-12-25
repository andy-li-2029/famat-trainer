import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Notice } from "@/components/Notice";
import { requireMember, type DivisionChoice } from "@/lib/account";
import { getRecentTests, type RecentTest } from "@/lib/results";
import {
  getMockFormats,
  getReadyDivisions,
  getTopicChoices,
  getTopicFormats,
  getUnfinished,
} from "@/lib/timed-set";
import { StartForm } from "./StartForm";
import { TopicStartForm } from "./TopicStartForm";

export const metadata: Metadata = { title: "Tests" };

export default function TestsPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Tests</h1>
        <p className="text-muted">Timed mock tests and topic tests, scored like the real thing.</p>
      </div>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Tests />
      </Suspense>
    </div>
  );
}

async function Tests() {
  const { userId, team, division } = await requireMember();
  const unfinished = await getUnfinished(userId, team.id);

  if (unfinished && !unfinished.timeRanOut) {
    return (
      <Notice text="You have a test going, and the clock is running." href={`/tests/${unfinished.id}`} link="Go back to your test" />
    );
  }

  const [formats, topicFormats, divisions, topics, recent] = await Promise.all([
    getMockFormats(),
    getTopicFormats(),
    getReadyDivisions(team.id),
    getTopicChoices(team.id),
    getRecentTests(userId, team.id),
  ]);
  return (
    <>
      {unfinished && (
        <Notice
          text="Time ran out on your last test, so we graded the answers you saved."
          href={`/tests/${unfinished.id}`}
          link="See your score"
        />
      )}
      {formats.map((format) => (
        <StartForm
          key={`${userId}-${format.id}`} // a fresh form for each person (see setup/page.tsx)
          format={format}
          divisions={divisions}
          myDivisionId={division.id}
        />
      ))}
      {topicFormats.map((format) => (
        <TopicStartForm
          key={`${userId}-${format.id}`}
          format={format}
          divisions={divisions}
          topics={topics}
          myDivisionId={division.id}
        />
      ))}
      {recent.length > 0 && <RecentTests tests={recent} divisions={divisions} />}
    </>
  );
}

function RecentTests({ tests, divisions }: { tests: RecentTest[]; divisions: DivisionChoice[] }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold">Recent tests</h2>
      <ul className="flex flex-col gap-2">
        {tests.map((test) => (
          <li key={test.id}>
            <Link
              href={`/tests/${test.id}`}
              prefetch={false}
              className="flex min-h-14 items-center justify-between gap-3 rounded-lg border border-line bg-surface px-4 py-2"
            >
              <span>
                <span className="block font-semibold">
                  {divisions.find((division) => division.id === test.divisionId)?.name ?? "Test"}
                  {test.isTopic ? " · Topic test" : " · Mock test"}
                </span>
                <span className="text-sm text-muted">{test.date}</span>
              </span>
              <span className="font-semibold">
                {test.score} <span className="text-sm text-muted">out of {test.best}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
