"use client";

import { useState } from "react";
import { AuthForm } from "@/components/AuthForm";
import { Dropdown } from "@/components/Dropdown";
import { RadioCards } from "@/components/RadioCards";
import type { CipheringFormat } from "@/lib/ciphering";
import { withSign } from "@/lib/points";
import type { Program } from "@/lib/programs";
import type { RealTest } from "@/lib/real-tests";
import type { ReadyDivision, TestFormat, TopicChoice } from "@/lib/timed-set";
import { startTest } from "@/lib/timed-set-actions";

/** Something you can take. The mode says which real tests go with it. */
export type Kind =
  | { mode: "mock" | "topic"; format: TestFormat }
  | { mode: "ciphering"; format: CipheringFormat };

const KIND_CARDS: Record<Kind["mode"], { label: string; note: string }> = {
  mock: { label: "Individual", note: "Every topic" },
  topic: { label: "Topic", note: "One topic" },
  ciphering: { label: "Ciphering", note: "One at a time" },
};

// Prep tests have no year, so they get a group of their own in the same list.
const yearOf = (test: RealTest) => (test.isPrep ? "Prep tests" : test.year ? String(test.year) : "Other");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Every timed test starts here: pick the kind, then a random mix or a real past test, then the
 * division. Each choice changes what the next ones offer.
 */
export function TestForm({
  program = "famat",
  kinds,
  divisions,
  cipheringDivisions,
  topics,
  realTests,
  myDivisionId,
}: {
  /** AMC has one kind and no random mix, so those two choices are left out. */
  program?: Program;
  kinds: Kind[];
  /** How many multiple choice questions each division has. */
  divisions: ReadyDivision[];
  /** How many typed ones. */
  cipheringDivisions: ReadyDivision[];
  topics: TopicChoice[];
  realTests: RealTest[];
  myDivisionId: string;
}) {
  const [formatId, setFormatId] = useState(kinds[0].format.id);
  const [wantsReal, setWantsReal] = useState(false);
  // Empty until they pick one, or if their own division isn't ready.
  const [pickedDivision, setPickedDivision] = useState(myDivisionId);
  const [topicId, setTopicId] = useState("");
  const [pickedYear, setPickedYear] = useState("");
  const [testId, setTestId] = useState("");

  const kind = kinds.find(({ format }) => format.id === formatId) ?? kinds[0];
  const { mode, format } = kind;
  const count = format.question_count;
  const realHere = realTests.filter((test) => test.mode === mode);
  const isAmc = program === "amc";
  const isReal = isAmc || (wantsReal && realHere.length > 0);

  /** What a division's box says, and whether there's anything to take in it. */
  function readyIn({ id, ready }: ReadyDivision) {
    if (isReal) {
      const n = realHere.filter((test) => test.divisionId === id).length;
      return { ok: n > 0, note: n ? plural(n, mode === "ciphering" ? "round" : "test") : "None yet" };
    }
    if (mode === "topic") {
      const n = topics.filter((topic) => topic.divisionId === id && topic.ready >= count).length;
      return { ok: n > 0, note: n ? `${plural(n, "topic")} ready` : "No topics ready" };
    }
    return { ok: ready >= count, note: ready >= count ? "Ready" : `${ready} of ${count} questions ready` };
  }
  const shownDivisions = (mode === "ciphering" ? cipheringDivisions : divisions).map((division) => ({
    ...division,
    ...readyIn(division),
  }));
  const divisionId = shownDivisions.find(({ id, ok }) => ok && id === pickedDivision)?.id;

  const topicsHere = topics.filter((topic) => topic.divisionId === divisionId && topic.ready > 0);
  const testsHere = realHere.filter((test) => test.divisionId === divisionId);
  const years = [...new Set(testsHere.map(yearOf))];
  const year = years.includes(pickedYear) ? pickedYear : (years[0] ?? "");
  const test = testsHere.find(({ id }) => id === testId);

  // A topic or test from before might not fit what they just changed.
  const clearPicks = () => {
    setTopicId("");
    setTestId("");
  };

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4">
      <h2 className="text-lg font-semibold">New test</h2>
      <AuthForm action={startTest} button={mode === "ciphering" ? "Start ciphering" : "Start test"}>
        {() => (
          <>
            <input type="hidden" name="mode" value={mode} />
            {isAmc && (
              <>
                <input type="hidden" name="format" value={format.id} />
                <input type="hidden" name="from" value="real" />
              </>
            )}
            {/* Change events bubble up, so these hear what got picked. */}
            {!isAmc && <div
              onChange={(event) => {
                setFormatId((event.target as HTMLInputElement).value);
                clearPicks();
              }}
            >
              <RadioCards
                legend="Kind"
                name="format"
                selected={format.id}
                cards={kinds.map((option) => ({
                  value: option.format.id,
                  note: KIND_CARDS[option.mode].note,
                  // If a coach adds a second format of the same kind, only its name tells them apart.
                  label:
                    kinds.filter((other) => other.mode === option.mode).length > 1
                      ? option.format.name
                      : KIND_CARDS[option.mode].label,
                }))}
              />
            </div>}

            {!isAmc && realHere.length > 0 && (
              <div
                onChange={(event) => {
                  setWantsReal((event.target as HTMLInputElement).value === "real");
                  clearPicks();
                }}
              >
                <RadioCards
                  legend="Questions"
                  name="from"
                  selected={isReal ? "real" : "random"}
                  cards={[
                    { value: "random", label: "Random mix", note: "Ones you haven't had first" },
                    { value: "real", label: "Whole test", note: "A past test or a prep test, in its order" },
                  ]}
                />
              </div>
            )}

            <div
              // A fresh list for each combination, because each one has its own ready divisions.
              key={`${format.id}|${isReal}`}
              onChange={(event) => {
                setPickedDivision((event.target as HTMLInputElement).value);
                clearPicks();
              }}
            >
              <RadioCards
                legend={isAmc ? "Level" : "Division"}
                name="division"
                selected={divisionId}
                cards={shownDivisions.map(({ id, name, ok, note }) => ({
                  value: id,
                  label: name,
                  note,
                  disabled: !ok,
                }))}
              />
            </div>

            {mode === "topic" && !isReal && divisionId && (
              <Dropdown label="Topic" name="topic" value={topicId} onPick={setTopicId} required>
                <option value="">Pick a topic</option>
                {topicsHere.map(({ id, name, ready }) => (
                  <option key={id} value={id} disabled={ready < count}>
                    {name}
                    {ready < count && ` (${ready} of ${count} questions ready)`}
                  </option>
                ))}
              </Dropdown>
            )}

            {isReal && divisionId && (
              <>
                <Dropdown
                  label={testsHere.some(({ isPrep }) => isPrep) ? "Year or prep" : "Year"}
                  value={year}
                  onPick={(next) => {
                    setPickedYear(next);
                    setTestId("");
                  }}
                >
                  {years.map((option) => (
                    <option key={option}>{option}</option>
                  ))}
                </Dropdown>
                <Dropdown
                  label={mode === "ciphering" ? "Round" : "Test"}
                  name="source"
                  value={testId}
                  onPick={setTestId}
                  required
                >
                  <option value="">{mode === "ciphering" ? "Pick a round" : "Pick a test"}</option>
                  {testsHere
                    .filter((option) => yearOf(option) === year)
                    .map(({ id, name, taken }) => (
                      <option key={id} value={id}>
                        {name}
                        {taken && " (taken)"}
                      </option>
                    ))}
                </Dropdown>
                {test && <AboutTest test={test} />}
              </>
            )}

            <Rules
              kind={kind}
              questions={test?.ready ?? (isReal ? null : count)}
              calculator={
                mode !== "ciphering" &&
                shownDivisions.some((option) => option.id === divisionId && option.calculator_allowed)
              }
            />
          </>
        )}
      </AuthForm>
    </section>
  );
}

/** What to know about a real test before starting it. */
function AboutTest({ test: { name, mode, ready, outOf, seen, taken } }: { test: RealTest }) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-line p-3 text-sm">
      {/* A closed dropdown cuts long names off. */}
      <p className="font-semibold wrap-anywhere">{name}</p>
      {outOf && (
        <p>
          <span className="font-semibold">
            {ready} of {outOf} questions.
          </span>{" "}
          The rest had mistakes or aren&apos;t checked yet.
        </p>
      )}
      <p>
        {seen === 0
          ? "Every question is new to you."
          : seen === ready
            ? "You've had every question before."
            : `You've had ${seen} of these ${ready} before.`}
      </p>
      {taken && mode !== "ciphering" && (
        <p className="text-muted">
          You&apos;ve taken this one this season. You&apos;ll still see your full score, but only
          questions you haven&apos;t gotten right yet earn points.
        </p>
      )}
    </div>
  );
}

/** How long it is, how it's scored, and when the clock starts. */
function Rules({
  kind: { mode, format },
  questions,
  calculator,
}: {
  kind: Kind;
  questions: number | null;
  calculator: boolean;
}) {
  const howMany = questions === null ? "" : `${plural(questions, "question")}, `;
  if (mode === "ciphering") {
    const { points, seconds_each: each } = format.scoring;
    return (
      <div className="text-sm text-muted">
        <p>
          {howMany}
          {Math.round((points.length * each) / 60)} minutes each. {points.join(", ")} points: the
          faster you get it, the more it&apos;s worth.
        </p>
        <p>No clock until you say you&apos;re ready.</p>
      </div>
    );
  }
  const { correct, wrong, blank } = format.scoring;
  return (
    <div className="text-sm text-muted">
      <p>
        {howMany}
        {Math.round(format.time_limit_seconds / 60)} minutes. {withSign(correct)} right,{" "}
        {withSign(wrong)} wrong, {withSign(blank)} blank.
      </p>
      {calculator && <p className="font-semibold text-ink">Calculator allowed.</p>}
      <p>The clock starts right away and keeps going if you leave.</p>
    </div>
  );
}
