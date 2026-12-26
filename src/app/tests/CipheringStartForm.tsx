"use client";

import { AuthForm } from "@/components/AuthForm";
import type { CipheringFormat } from "@/lib/ciphering";
import { startRound } from "@/lib/ciphering-actions";
import type { ReadyDivision } from "@/lib/timed-set";
import { Divisions } from "./StartForm";

/** Starts a solo ciphering round (task 2.7). The next page has a Ready button for the clock. */
export function CipheringStartForm({
  format,
  divisions,
  myDivisionId,
}: {
  format: CipheringFormat;
  divisions: ReadyDivision[];
  myDivisionId: string;
}) {
  const { question_count: count, scoring } = format;
  const seconds = scoring.points.length * scoring.seconds_each;
  const isReady = (division: ReadyDivision) => division.ready >= count;

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4">
      <div>
        <h2 className="text-lg font-semibold">{format.name}</h2>
        <p className="text-muted">
          {count} questions, one at a time · {Math.round(seconds / 60)} minutes each
        </p>
        <p className="text-muted">
          {scoring.points.join(", ")} points: the faster you get it, the more it&apos;s worth
        </p>
      </div>
      {divisions.some(isReady) ? (
        <AuthForm action={startRound} button="Start ciphering">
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
              <p className="text-sm text-muted">No clock until you say you&apos;re ready.</p>
            </>
          )}
        </AuthForm>
      ) : (
        <Divisions divisions={divisions} count={count} />
      )}
    </section>
  );
}
