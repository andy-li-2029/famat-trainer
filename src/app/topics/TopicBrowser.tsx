"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { GRAPH_WINDOW, graphPoints, type TopicProgress } from "@/lib/topic-stats";
import { TopicGraph } from "./TopicGraph";

const share = (right: number, total: number) => `${Math.round((100 * right) / total)}%`;

/** One topic's graph at the top, and the list that picks which topic it shows. */
export function TopicBrowser({ topics }: { topics: TopicProgress[] }) {
  const [pickedId, setPickedId] = useState(topics[0].id);
  const card = useRef<HTMLElement>(null);
  // The picked topic can leave the list, such as when a coach takes a question out.
  const picked = topics.find(({ id }) => id === pickedId) ?? topics[0];
  const points = graphPoints(picked.firstTries);
  const latest = points.at(-1);
  const toGo = GRAPH_WINDOW - picked.firstTries.length;

  function pick(id: string) {
    setPickedId(id);
    // On a phone the graph can be far above the topic they tapped.
    card.current?.scrollIntoView({ block: "nearest" });
  }

  return (
    <>
      <section
        ref={card}
        // The margin leaves room for the app's header when scrolling here.
        className="flex scroll-mt-20 flex-col gap-3 rounded-lg border border-line bg-surface p-4"
      >
        <div aria-live="polite" className="flex items-baseline justify-between gap-3">
          <h2 className="min-w-0 font-semibold break-words">{picked.name}</h2>
          {latest && (
            <p className="shrink-0 text-sm text-muted">
              Last {GRAPH_WINDOW}: {latest.right * GRAPH_WINDOW}%
            </p>
          )}
        </div>
        {points.length > 0 ? (
          <TopicGraph key={picked.id} name={picked.name} points={points} />
        ) : (
          <p className="text-muted">
            The graph starts after {GRAPH_WINDOW} new questions. {toGo} more to go.
          </p>
        )}
        <Link
          href={`/practice?topic=${picked.id}`}
          className="flex min-h-11 items-center justify-center rounded-lg bg-accent px-4 font-semibold text-on-accent"
        >
          Practice this topic
        </Link>
      </section>

      <ul className="flex flex-col gap-2">
        {topics.map((topic) => (
          <li key={topic.id}>
            <button
              type="button"
              aria-pressed={topic.id === picked.id}
              onClick={() => pick(topic.id)}
              className="flex min-h-14 w-full items-center justify-between gap-4 rounded-lg border border-line bg-surface px-4 py-2 text-left aria-pressed:border-accent aria-pressed:ring-1 aria-pressed:ring-accent"
            >
              <span className="min-w-0">
                <span className="block font-semibold break-words">{topic.name}</span>
                <span className="block text-sm text-muted">
                  {topic.weakRank !== null && "Weak · "}
                  {topic.answered > topic.recentAnswered
                    ? `All time ${share(topic.correct, topic.answered)} · Last ${topic.recentAnswered}: ${share(topic.recentCorrect, topic.recentAnswered)}`
                    : // They haven't done over 20, so both would be the same.
                      `${topic.correct} of ${topic.answered} right`}
                </span>
              </span>
              <span className="shrink-0 text-lg font-semibold">{topic.percent}%</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
