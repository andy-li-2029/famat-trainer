"use client";

import { useState, type ReactNode } from "react";
import { AuthForm } from "@/components/AuthForm";
import { RadioCards } from "@/components/RadioCards";
import type { PracticeFormat, SourceChoice } from "@/lib/practice";
import { startPractice } from "@/lib/practice-actions";
import { LEVELS } from "@/lib/practice-levels";
import { SOURCE_LEVELS } from "@/lib/source-levels";
import type { ReadyDivision, TopicChoice } from "@/lib/timed-set";

export function PracticeForm({
  format,
  divisions,
  topics,
  sources,
  myDivisionId,
  endsOldSet,
}: {
  format: PracticeFormat;
  divisions: ReadyDivision[];
  topics: TopicChoice[];
  sources: SourceChoice[];
  myDivisionId: string;
  endsOldSet: boolean;
}) {
  const usable = divisions.filter((division) => division.ready > 0);
  // Start on the student's own division if it has questions. Otherwise they pick one.
  const [divisionId, setDivisionId] = useState(
    usable.find((division) => division.id === myDivisionId)?.id,
  );
  const topicsHere = topics.filter((topic) => topic.divisionId === divisionId && topic.ready > 0);
  const sourcesHere = sources.filter((source) => source.divisionId === divisionId);

  if (usable.length === 0) {
    return <p>There aren&apos;t any questions to practice yet.</p>;
  }

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4">
      <div>
        <h2 className="text-lg font-semibold">New practice set</h2>
        <p className="text-muted">Up to {format.question_count} questions</p>
      </div>
      <AuthForm action={startPractice} button="Start practice">
        {(state) => (
          <>
            <input type="hidden" name="format" value={format.id} />
            {/* Change events bubble up, so this hears which division got picked. */}
            <div onChange={(event) => setDivisionId((event.target as HTMLInputElement).value)}>
              <RadioCards
                legend="Division"
                name="division"
                selected={divisionId}
                cards={divisions.map(({ id, name, ready }) => ({
                  value: id,
                  label: name,
                  note: ready === 1 ? "1 question" : ready ? `${ready} questions` : "None yet",
                  disabled: ready === 0,
                }))}
              />
            </div>
            {/* The keys give a fresh dropdown when the division changes, and after a mistake,
                so it never keeps a topic or test from another division. */}
            {topicsHere.length > 0 && (
              <Dropdown
                key={`topic ${divisionId} ${state.topicId}`}
                label="Topic"
                name="topic"
                selected={topicsHere.find(({ id }) => id === state.topicId)?.id}
              >
                <option value="">Any topic</option>
                {topicsHere.map(({ id, name, ready }) => (
                  <option key={id} value={id}>
                    {name} ({ready})
                  </option>
                ))}
              </Dropdown>
            )}
            {sourcesHere.length > 0 && (
              <Dropdown
                key={`source ${divisionId} ${state.source}`}
                label="Test it came from"
                name="source"
                selected={
                  sourcesHere.some(({ id, level }) => state.source === id || state.source === level)
                    ? state.source
                    : undefined
                }
              >
                <option value="">Any test</option>
                <SourceOptions sources={sourcesHere} />
              </Dropdown>
            )}
            <RadioCards
              legend="Level"
              name="level"
              selected={state.level ?? "any"}
              cards={LEVELS.map(({ id, name, lowest, highest }) => ({
                value: id,
                label: name,
                note: lowest ? `#${lowest}–${highest} on a test` : "Every question",
              }))}
            />
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                name="missed"
                defaultChecked={state.onlyMissed}
                className="size-5 accent-accent"
              />
              <span>Only ones I missed</span>
            </label>
            {endsOldSet && (
              <p className="text-sm text-muted">Starting a new set ends the one you have going.</p>
            )}
          </>
        )}
      </AuthForm>
    </section>
  );
}

/** The phone's own dropdown, which copes with long lists better than a page of boxes. */
function Dropdown({
  label,
  name,
  selected = "",
  children,
}: {
  label: string;
  name: string;
  selected?: string;
  children: ReactNode;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="font-semibold">{label}</span>
      <select
        name={name}
        defaultValue={selected}
        className="min-h-11 w-full rounded-lg border border-muted bg-surface px-3 text-base"
      >
        {children}
      </select>
    </label>
  );
}

/** Tests grouped by level. Each group starts with a choice for the whole level. */
function SourceOptions({ sources }: { sources: SourceChoice[] }) {
  const groups = [
    ...SOURCE_LEVELS.map(({ id, name }) => ({
      id,
      name,
      tests: sources.filter((source) => source.level === id),
    })),
    {
      id: null,
      name: "Other tests",
      tests: sources.filter((source) => !SOURCE_LEVELS.some(({ id }) => id === source.level)),
    },
  ];
  return groups
    .filter(({ tests }) => tests.length > 0)
    .map(({ id, name, tests }) => (
      <optgroup key={name} label={name}>
        {id && (
          <option value={id}>
            {name}: all ({tests.reduce((sum, test) => sum + test.ready, 0)})
          </option>
        )}
        {tests.map((test) => (
          <option key={test.id} value={test.id}>
            {test.name} ({test.ready})
          </option>
        ))}
      </optgroup>
    ));
}
