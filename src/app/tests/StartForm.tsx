"use client";

import { AuthForm } from "@/components/AuthForm";
import { startMock } from "@/lib/timed-set-actions";
import type { ReadyDivision, TestFormat } from "@/lib/timed-set";

const points = (value: number) => (value > 0 ? `+${value}` : String(value));

export function StartForm({
  format,
  divisions,
  myDivisionId,
}: {
  format: TestFormat;
  divisions: ReadyDivision[];
  myDivisionId: string;
}) {
  const { question_count: count, scoring } = format;
  const isReady = (division: ReadyDivision) => division.ready >= count;
  const anyReady = divisions.some(isReady);

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4">
      <div>
        <h2 className="text-lg font-semibold">{format.name}</h2>
        <p className="text-muted">
          {count} questions · {Math.round(format.time_limit_seconds / 60)} minutes
        </p>
        <p className="text-muted">
          {points(scoring.correct)} right · {points(scoring.wrong)} wrong · {points(scoring.blank)} blank
        </p>
      </div>
      {anyReady ? (
        <AuthForm action={startMock} button="Start test">
          {(state) => (
            <>
              <input type="hidden" name="format" value={format.id} />
              <Divisions
                divisions={divisions}
                count={count}
                selected={
                  divisions.find((d) => d.id === (state.divisionId ?? myDivisionId) && isReady(d))?.id
                }
              />
              <p className="text-sm text-muted">
                The clock starts right away and keeps going if you leave.
              </p>
            </>
          )}
        </AuthForm>
      ) : (
        <Divisions divisions={divisions} count={count} />
      )}
    </section>
  );
}

/** Real radio buttons inside labels, so keyboards and screen readers just work. */
function Divisions({
  divisions,
  count,
  selected,
}: {
  divisions: ReadyDivision[];
  count: number;
  selected?: string;
}) {
  return (
    <fieldset>
      <legend className="mb-2 font-semibold">Division</legend>
      <div className="grid grid-cols-2 gap-2">
        {divisions.map((division) => {
          const ready = division.ready >= count;
          return (
            <label
              key={division.id}
              className={`flex min-h-14 flex-col justify-center rounded-lg border border-line bg-surface px-3 py-2 has-checked:border-accent has-checked:bg-accent has-checked:text-on-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ${
                ready ? "cursor-pointer" : "border-dashed text-muted"
              }`}
            >
              <input
                type="radio"
                name="division"
                value={division.id}
                required
                disabled={!ready}
                defaultChecked={division.id === selected}
                className="sr-only"
              />
              <span className="font-semibold">{division.name}</span>
              <span className="text-sm">
                {ready ? "Ready" : `${division.ready} of ${count} questions ready`}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
