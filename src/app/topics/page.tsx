import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { requireMember } from "@/lib/account";
import { getTopicProgress } from "@/lib/topic-progress";
import { ENOUGH_ANSWERS, sortTopics, weakTopics } from "@/lib/topic-stats";
import { TopicBrowser } from "./TopicBrowser";

export const metadata: Metadata = { title: "Your topics" };

// How the student is doing on each topic, weakest first. Coaches see the percents too (/coach).
export default function TopicsPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Your topics</h1>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Topics />
      </Suspense>
      <TextLink href="/learn">Back to Learn</TextLink>
    </div>
  );
}

async function Topics() {
  const { userId, team, division } = await requireMember();
  const topics = await getTopicProgress(team.id, division.id);
  const { ranked, rest } = sortTopics(topics);

  if (ranked.length + rest.length === 0) {
    return <p>There aren&apos;t any {division.name} topics to practice yet.</p>;
  }
  return (
    <>
      <p className="text-muted">
        {division.name}
        {ranked.length > 0 && ", lowest first"}. Coaches can see your topics and whether you
        practiced this week, but never your exact answers.
      </p>
      {weakTopics(topics).length > 0 && (
        <Link
          href="/practice?weak=1"
          className="flex min-h-11 items-center justify-center rounded-lg bg-accent px-4 font-semibold text-on-accent"
        >
          Practice my weak topics
        </Link>
      )}
      {ranked.length > 0 && <TopicBrowser key={userId + division.id} topics={ranked} />}
      {rest.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">Not enough answers yet</h2>
          <p className="text-muted">
            Answer {ENOUGH_ANSWERS} questions in a topic to see how you&apos;re doing. Tap one to
            practice it.
          </p>
          <ul className="flex flex-col gap-2">
            {rest.map(({ id, name, answered }) => (
              <li key={id}>
                <Link
                  href={`/practice?topic=${id}`}
                  className="flex min-h-11 items-center justify-between gap-4 rounded-lg border border-line bg-surface px-4 py-2"
                >
                  <span className="min-w-0 break-words">{name}</span>
                  <span className="shrink-0 text-sm text-muted">
                    {answered} of {ENOUGH_ANSWERS}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="text-sm text-muted">
        Each question counts once, using your latest answer. Blanks on tests don&apos;t count, but
        “Show answer” in practice counts as a miss. The big percent is the average of all time and
        your last 20 questions, so it can climb as you get better. Your 3 lowest topics under 80%
        count as weak.
      </p>
    </>
  );
}
