"use client";

import { AuthForm } from "@/components/AuthForm";
import { RadioCards } from "@/components/RadioCards";
import type { PracticeFormat } from "@/lib/practice";
import { startPractice } from "@/lib/practice-actions";
import { LEVELS } from "@/lib/practice-levels";
import type { ReadyDivision } from "@/lib/timed-set";

export function PracticeForm({
  format,
  divisions,
  myDivisionId,
  endsOldSet,
}: {
  format: PracticeFormat;
  divisions: ReadyDivision[];
  myDivisionId: string;
  endsOldSet: boolean;
}) {
  if (!divisions.some((division) => division.ready > 0)) {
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
            <RadioCards
              legend="Division"
              name="division"
              selected={
                divisions.find((d) => d.id === (state.divisionId ?? myDivisionId) && d.ready > 0)?.id
              }
              cards={divisions.map(({ id, name, ready }) => ({
                value: id,
                label: name,
                note: ready === 1 ? "1 question" : ready ? `${ready} questions` : "None yet",
                disabled: ready === 0,
              }))}
            />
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
