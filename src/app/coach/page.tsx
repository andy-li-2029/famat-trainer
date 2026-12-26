import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { requireEditor } from "@/lib/account";
import { getCoachDivisions, seesRealStudents, type CoachDivision } from "@/lib/coach";
import { getTrend, percent } from "@/lib/coach-stats";
import { SampleNotice } from "./parts";
import { LAST_DIVISION } from "./remember";

export const metadata: Metadata = { title: "Team progress" };

// The coach dashboard's first page: every division side by side. Two coaches split the divisions,
// so it opens on the division they looked at last. ?all=1 is the way back to this list.
export default function CoachPage({ searchParams }: PageProps<"/coach">) {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Team progress</h1>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Divisions searchParams={searchParams} />
      </Suspense>
      <TextLink href="/me">Back to Me</TextLink>
    </div>
  );
}

async function Divisions({ searchParams }: Pick<PageProps<"/coach">, "searchParams">) {
  const member = await requireEditor();
  const divisions = await getCoachDivisions(member);
  const last = (await cookies()).get(LAST_DIVISION)?.value;
  // Only a division that's still there, or an old cookie could lead nowhere.
  if (!(await searchParams).all && divisions.some(({ division_id }) => division_id === last)) {
    redirect(`/coach/${last}`);
  }
  return (
    <>
      {!seesRealStudents(member) && <SampleNotice />}
      <ul className="grid gap-3 md:grid-cols-2">
        {divisions.map((division) => (
          <li key={division.division_id}>
            <DivisionCard division={division} />
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted">
        The percent is how many questions students got right the first time they saw them, in the
        last 4 weeks. People practice anywhere, so read it as a rough guide, not a grade.
      </p>
    </>
  );
}

function DivisionCard({ division }: { division: CoachDivision }) {
  const { division_id, division_name, students, practiced, recent_tries, recent_right } = division;
  const trend = getTrend(division);
  return (
    <Link
      href={`/coach/${division_id}`}
      className="flex h-full min-h-14 items-center justify-between gap-4 rounded-lg border border-line bg-surface p-4"
    >
      <span className="min-w-0">
        <span className="block text-lg font-semibold">{division_name}</span>
        <span className="block text-sm text-muted">
          {students === 0 ? "No students yet" : `${practiced} of ${students} practiced this week`}
        </span>
        {!division.has_questions && (
          <span className="block text-sm text-muted">No questions ready yet</span>
        )}
        {division.lowest_topic && (
          <span className="block text-sm break-words text-muted">
            Lowest: {division.lowest_topic}
          </span>
        )}
        {trend && (
          <span className="block text-sm text-muted">Was {trend.before}% the 4 weeks before</span>
        )}
      </span>
      {recent_tries > 0 && (
        <span className="shrink-0 text-lg font-semibold">{percent(recent_right, recent_tries)}%</span>
      )}
    </Link>
  );
}
