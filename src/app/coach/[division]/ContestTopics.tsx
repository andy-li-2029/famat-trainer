"use client";

import { useState } from "react";
import { TopicRow } from "../parts";

export type ContestChoice = {
  id: string;
  name: string;
  topics: { id: string; name: string; percent: number | null; notes: (string | null)[] }[];
};

/** Pick a contest to see what came up most on past ones, and how the division does on it. */
export function ContestTopics({ contests, first }: { contests: ContestChoice[]; first: string }) {
  const [pickedId, setPickedId] = useState(first);
  const picked = contests.find(({ id }) => id === pickedId) ?? contests[0];
  return (
    <>
      <select
        aria-label="Contest"
        value={picked.id}
        onChange={(event) => setPickedId(event.target.value)}
        className="min-h-11 w-full min-w-0 rounded-lg border border-muted bg-surface px-3 text-base"
      >
        {contests.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
      <ul className="flex flex-col gap-2">
        {picked.topics.map((topic) => (
          <TopicRow key={topic.id} {...topic} />
        ))}
      </ul>
    </>
  );
}
