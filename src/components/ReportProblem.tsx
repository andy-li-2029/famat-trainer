"use client";

import { useActionState } from "react";
import { RadioCards } from "@/components/RadioCards";
import { reportQuestion } from "@/lib/report-actions";
import { NOTE_LIMIT, REPORT_REASONS } from "@/lib/report-reasons";

/** "Report a problem", for a question the student has already been graded on. Tapping it opens
 *  a short form. Give it a `key` if the page can switch to another question. */
export function ReportProblem({ questionId }: { questionId: string }) {
  const [state, send, busy] = useActionState(reportQuestion.bind(null, questionId), {});

  if (state.sent) {
    return (
      <p role="status" className="flex min-h-11 items-center text-muted">
        Thanks! Your report was sent.
      </p>
    );
  }
  return (
    <details>
      <summary className="flex min-h-11 w-fit cursor-pointer items-center text-muted underline">
        Report a problem
      </summary>
      <form
        action={send}
        className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4"
      >
        <RadioCards
          legend="What's wrong?"
          name="reason"
          cards={REPORT_REASONS}
          selected={state.reason}
        />
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Details (optional)</span>
          <textarea
            name="note"
            rows={3}
            maxLength={NOTE_LIMIT}
            defaultValue={state.note}
            className="rounded-lg border border-muted bg-surface p-3 text-base"
          />
        </label>
        <p className="text-sm text-muted">Your coach and the app&apos;s admins will see your name, so they can follow up.</p>
        {state.error && (
          <p role="alert" className="rounded-lg border border-wrong bg-surface p-3 text-wrong">
            {state.error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="min-h-11 rounded-lg bg-accent px-4 font-semibold text-on-accent disabled:opacity-60"
        >
          {busy ? "Sending…" : "Send report"}
        </button>
      </form>
    </details>
  );
}
