"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AuthForm } from "@/components/AuthForm";
import { RadioCards } from "@/components/RadioCards";
import { NO_FOLDER } from "@/lib/folder-names";
import { CONTESTS } from "@/lib/contests";
import type { PracticeCount, PracticeFormat, PracticeKind, SourceChoice } from "@/lib/practice";
import { startPractice } from "@/lib/practice-actions";
import { LENGTHS, UNLIMITED } from "@/lib/practice-lengths";
import { LEVELS } from "@/lib/practice-levels";
import type { Folder } from "@/lib/saved";
import type { ReadyDivision } from "@/lib/timed-set";
import { ENOUGH_ANSWERS } from "@/lib/topic-stats";

const yearOf = (source: SourceChoice) => (source.year ? String(source.year) : "Other");

/** What "Focus on my weak topics" would do in one division. */
export type TopicFocus = {
  weak: { id: string; name: string }[];
  /** No topic has enough answers yet to tell. */
  learning: boolean;
};

export function PracticeForm({
  format,
  divisions,
  questions,
  myDivisionId,
  startTopicId,
  topicFocus,
  startWeak,
  endsOldSet,
  folders,
}: {
  format: PracticeFormat;
  divisions: ReadyDivision[];
  /** What there is to practice, for each kind of question. */
  questions: Record<PracticeKind, { counts: PracticeCount[]; sources: SourceChoice[] }>;
  myDivisionId: string;
  /** Picked from the start, if their division has it. */
  startTopicId: string;
  /** By division. */
  topicFocus: Record<string, TopicFocus>;
  /** Start with "Focus on my weak topics" on. */
  startWeak: boolean;
  endsOldSet: boolean;
  /** Null if they haven't saved any questions. */
  folders: Folder[] | null;
}) {
  const [kind, setKind] = useState<PracticeKind>("choices");
  const { counts, sources } = questions[kind];
  const readyIn = (id: string, which = kind) =>
    questions[which].counts.find((row) => row.divisionId === id && !row.contest && !row.topic)
      ?.ready ?? 0;
  // Start on the student's own division if it has questions. Otherwise they pick one.
  const [divisionId, setDivisionId] = useState(
    readyIn(myDivisionId) > 0 ? myDivisionId : undefined,
  );
  // An empty string means "any".
  const [contest, setContest] = useState("");
  const [topicId, setTopicId] = useState(() =>
    counts.some(({ divisionId: id, topic }) => id === myDivisionId && topic?.id === startTopicId)
      ? startTopicId
      : "",
  );
  const [weakOn, setWeakOn] = useState(startWeak);
  const [year, setYear] = useState("");
  const [sourceId, setSourceId] = useState("");
  const [length, setLength] = useState(String(format.question_count));
  const [order, setOrder] = useState("mixed");

  if (questions.choices.counts.length + questions.ciphering.counts.length === 0) {
    return <p>There aren&apos;t any questions to practice yet.</p>;
  }

  const here = counts.filter((count) => count.divisionId === divisionId);
  const contests = CONTESTS.flatMap(({ id, name }) => {
    const count = here.find((row) => row.contest === id && !row.topic);
    return count ? [{ id, name, ready: count.ready }] : [];
  });
  const topicsIn = (contestId: string) =>
    here.flatMap(({ contest: id, topic, ready }) =>
      topic && (id ?? "") === contestId ? [{ ...topic, ready }] : [],
    );
  const sourcesHere = sources.filter((source) => source.divisionId === divisionId);
  const years = [...new Set(sourcesHere.map(yearOf))];
  const lengths = [...new Set([...LENGTHS, format.question_count])].sort((a, b) => a - b);

  function pickKind(next: PracticeKind) {
    setKind(next);
    pickDivision([divisionId, myDivisionId].find((id) => id && readyIn(id, next) > 0));
  }

  function pickDivision(id: string | undefined) {
    setDivisionId(id);
    setContest("");
    setTopicId("");
    setYear("");
    setSourceId("");
  }

  function pickContest(id: string) {
    setContest(id);
    // Not every topic comes up in every contest.
    if (!topicsIn(id).some((topic) => topic.id === topicId)) setTopicId("");
  }

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4">
      <h2 className="text-lg font-semibold">New practice set</h2>
      <AuthForm action={startPractice} button="Start practice">
        {(state) => (
          <>
            <input type="hidden" name="format" value={format.id} />
            {/* Change events bubble up, so these hear what got picked. */}
            {questions.ciphering.counts.length > 0 && (
              <div
                onChange={(event) =>
                  pickKind((event.target as HTMLInputElement).value as PracticeKind)
                }
              >
                <RadioCards
                  legend="Kind of question"
                  name="kind"
                  selected={kind}
                  cards={[
                    { value: "choices", label: "Multiple choice", note: "Pick A to E" },
                    { value: "ciphering", label: "Ciphering", note: "Type your answer" },
                  ]}
                />
              </div>
            )}
            <div
              key={kind} // each kind has its own counts, and maybe another starting division
              onChange={(event) => pickDivision((event.target as HTMLInputElement).value)}
            >
              <RadioCards
                legend="Division"
                name="division"
                selected={divisionId}
                cards={divisions.map(({ id, name }) => {
                  const ready = readyIn(id);
                  return {
                    value: id,
                    label: name,
                    note: ready === 1 ? "1 question" : ready ? `${ready} questions` : "None yet",
                    disabled: ready === 0,
                  };
                })}
              />
            </div>

            {/* One test already decides the contest and its topics, so these wait. */}
            <Dropdown
              label="Contest"
              name="contest"
              value={sourceId ? "" : contest}
              onPick={pickContest}
              disabled={sourceId !== ""}
            >
              <option value="">Any contest</option>
              {contests.map(({ id, name, ready }) => (
                <option key={id} value={id}>
                  {name} ({ready})
                </option>
              ))}
            </Dropdown>
            <Dropdown
              label="Topic"
              name="topic"
              value={sourceId || weakOn ? "" : topicId}
              onPick={setTopicId}
              disabled={sourceId !== "" || weakOn}
            >
              <option value="">Any topic</option>
              {topicsIn(contest).map(({ id, name, ready }) => (
                <option key={id} value={id}>
                  {name} ({ready})
                </option>
              ))}
            </Dropdown>

            <div className="flex flex-col gap-1">
              <Checkbox
                label="Focus on my weak topics"
                name="weak"
                value="on"
                checked={weakOn}
                onPick={setWeakOn}
              />
              {weakOn && divisionId && topicFocus[divisionId] && (
                <WeakNote
                  focus={topicFocus[divisionId]}
                  // Only the ones that come up in the contest they picked. One test doesn't say.
                  usable={(id) => sourceId !== "" || topicsIn(contest).some((t) => t.id === id)}
                />
              )}
            </div>

            {years.length > 0 && (
              <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-3">
                <legend className="px-1 font-semibold">Or one specific test</legend>
                <Dropdown
                  label="Year"
                  value={year}
                  onPick={(next) => {
                    setYear(next);
                    setSourceId("");
                  }}
                >
                  <option value="">Any year</option>
                  {years.map((option) => (
                    <option key={option}>{option}</option>
                  ))}
                </Dropdown>
                {year && (
                  <Dropdown label="Test" name="source" value={sourceId} onPick={setSourceId}>
                    <option value="">Pick a test</option>
                    {sourcesHere
                      .filter((source) => yearOf(source) === year)
                      .map(({ id, name, ready }) => (
                        <option key={id} value={id}>
                          {name} ({ready})
                        </option>
                      ))}
                  </Dropdown>
                )}
                {sourceId && (
                  <p className="text-sm text-muted">
                    You&apos;ll only get questions from this test, so Contest and Topic are off.
                  </p>
                )}
              </fieldset>
            )}

            {/* Levels go by a question's number out of 30, and a ciphering round only has 10 or so. */}
            {kind === "choices" && (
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
            )}

            <div className="grid grid-cols-2 gap-3">
              <Dropdown label="How many" name="length" value={length} onPick={setLength}>
                {lengths.map((count) => (
                  <option key={count} value={count}>
                    {count} questions
                  </option>
                ))}
                <option value={UNLIMITED}>Unlimited</option>
              </Dropdown>
              {/* An unlimited set picks as it goes, so there's nothing to put in order. */}
              <Dropdown
                label="Order"
                name="order"
                value={length === UNLIMITED ? "mixed" : order}
                onPick={setOrder}
                disabled={length === UNLIMITED}
              >
                <option value="mixed">Mixed</option>
                <option value="easy_first">Easy to hard</option>
              </Dropdown>
            </div>
            {length === UNLIMITED && (
              <p className="text-sm text-muted">Keeps going until you tap “Stop here.”</p>
            )}

            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                name="missed"
                defaultChecked={state.onlyMissed}
                className="size-5 accent-accent"
              />
              <span>Only ones I missed</span>
            </label>
            {folders && <SavedFilter folders={folders} />}
            {endsOldSet && (
              <p className="text-sm text-muted">Starting a new set ends the one you have going.</p>
            )}
          </>
        )}
      </AuthForm>
    </section>
  );
}

/** Says which topics it will focus on, or why it can't yet. */
function WeakNote({
  focus: { weak, learning },
  usable,
}: {
  focus: TopicFocus;
  usable: (topicId: string) => boolean;
}) {
  const names = weak.filter(({ id }) => usable(id)).map(({ name }) => name);
  let text;
  if (names.length > 0) {
    text = "About 7 of every 10 questions come from these. The rest come from your other topics.";
  } else if (weak.length > 0) {
    text = "Your weak topics don't come up in this contest, so you'll get a mix.";
  } else if (learning) {
    text = `Still learning your topics. One can count as weak after ${ENOUGH_ANSWERS} answers. Until then, you'll get a mix.`;
  } else {
    text = "None of your topics are weak right now. You'll get a mix, with more from topics you've barely tried.";
  }
  return (
    <div className="rounded-lg border border-line p-3 text-sm">
      {names.length > 0 && (
        <ul className="mb-2 list-disc pl-5 font-semibold">
          {names.map((name) => (
            <li key={name} className="break-words">
              {name}
            </li>
          ))}
        </ul>
      )}
      <p className="text-muted">{text}</p>
    </div>
  );
}

/** "Only ones I saved", and which folders to use. It starts on all of them. */
function SavedFilter({ folders }: { folders: Folder[] }) {
  const [on, setOn] = useState(false);
  const [left, setLeft] = useState<string[]>([]); // the ones they turned off
  const choices = [...folders, { id: NO_FOLDER, name: "Not in a folder" }];

  return (
    <div className="flex flex-col gap-2">
      <Checkbox label="Only ones I saved" name="saved" value="on" checked={on} onPick={setOn} />
      {on && folders.length > 0 && (
        <fieldset className="flex flex-col rounded-lg border border-line px-3 pb-2">
          <legend className="px-1 font-semibold">From these folders</legend>
          {/* Tells the server this list was here, so "none ticked" isn't mistaken for "all". */}
          <input type="hidden" name="picked_folders" value="yes" />
          {choices.map(({ id, name }) => (
            <Checkbox
              key={id}
              label={name}
              name="folder"
              value={id}
              checked={!left.includes(id)}
              onPick={(picked) =>
                setLeft(picked ? left.filter((other) => other !== id) : [...left, id])
              }
            />
          ))}
        </fieldset>
      )}
    </div>
  );
}

function Checkbox({
  label,
  name,
  value,
  checked,
  onPick,
}: {
  label: string;
  name: string;
  value: string;
  checked: boolean;
  onPick: (checked: boolean) => void;
}) {
  const box = useRef<HTMLInputElement>(null);
  // Same as the dropdowns below: a form reset would untick it without telling us.
  useEffect(() => {
    if (!box.current) return;
    box.current.defaultChecked = checked;
    box.current.checked = checked;
  });
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3">
      <input
        ref={box}
        type="checkbox"
        name={name}
        value={value}
        checked={checked}
        onChange={(event) => onPick(event.target.checked)}
        className="size-5 shrink-0 accent-accent"
      />
      <span className="min-w-0 break-words">{label}</span>
    </label>
  );
}

/** The phone's own dropdown, which copes with long lists better than a page of boxes. */
function Dropdown({
  label,
  name,
  value,
  onPick,
  disabled,
  children,
}: {
  label: string;
  /** Leave out if the server doesn't need the answer. */
  name?: string;
  value: string;
  onPick: (value: string) => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  const select = useRef<HTMLSelectElement>(null);

  // React resets a form after sending it, which would put every dropdown back to its first
  // choice without telling us. Marking the current choice as the default makes a reset keep it.
  useEffect(() => {
    if (!select.current) return;
    for (const option of select.current.options) option.defaultSelected = option.value === value;
    select.current.value = value;
  });

  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="font-semibold">{label}</span>
      <select
        ref={select}
        name={name}
        value={value}
        onChange={(event) => onPick(event.target.value)}
        disabled={disabled}
        className="min-h-11 w-full rounded-lg border border-muted bg-surface px-3 text-base disabled:opacity-60"
      >
        {children}
      </select>
    </label>
  );
}
