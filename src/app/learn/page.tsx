import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { getDivisions, requireMember } from "@/lib/account";
import { getLibrary } from "@/lib/lessons";

export const metadata: Metadata = { title: "Lessons" };

// Every long lesson in a division, by topic (task 3.12). "?division=..." picks another division.
export default function LearnIndexPage({ searchParams }: PageProps<"/learn">) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Lessons</h1>
        <p className="text-muted">One idea each, with worked examples and problems to try.</p>
      </div>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Library searchParams={searchParams} />
      </Suspense>
      <TextLink href="/">Back to Home</TextLink>
    </div>
  );
}

async function Library({ searchParams }: Pick<PageProps<"/learn">, "searchParams">) {
  const [{ team, division: mine }, { division: picked }, divisions] = await Promise.all([
    requireMember(),
    searchParams,
    getDivisions(),
  ]);
  const current = divisions.find(({ id }) => id === picked) ?? mine;
  const topics = await getLibrary(team.id, current.id);
  return (
    <>
      <nav aria-label="Division" className="flex flex-wrap gap-2">
        {divisions.map(({ id, name }) => (
          <Link
            key={id}
            href={{ pathname: "/learn", query: { division: id } }}
            aria-current={id === current.id ? "page" : undefined}
            className={`flex min-h-11 items-center rounded-lg border px-3 ${
              id === current.id
                ? "border-accent bg-accent font-semibold text-on-accent"
                : "border-line bg-surface text-muted"
            }`}
          >
            {name}
          </Link>
        ))}
      </nav>
      {topics.length === 0 && <p>There aren&apos;t any {current.name} lessons yet.</p>}
      {topics.map((topic) => (
        <section key={topic.id} className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">{topic.name}</h2>
          <ul className="flex flex-col gap-2">
            {topic.lessons.map(({ id, title, verified }) => (
              <li key={id}>
                <Link
                  href={`/learn/lesson/${id}`}
                  prefetch={false} // lessons are long, and most of the list never gets opened
                  className="flex min-h-12 items-center justify-between gap-4 rounded-lg border border-line bg-surface px-4 py-2"
                >
                  <span className="min-w-0 break-words">{title}</span>
                  {/* Students never get unchecked ones from the database. */}
                  {!verified && <span className="shrink-0 text-sm text-muted">Not checked</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
