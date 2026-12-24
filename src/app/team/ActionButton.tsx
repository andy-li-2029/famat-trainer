"use client";

import { useState, useTransition } from "react";
import type { TeamResult } from "@/lib/team-actions";

const BUTTON = "min-h-11 rounded-lg border border-muted bg-surface px-4 font-semibold disabled:opacity-60";

/** A button that changes something on the team. With `confirm`, it asks first. */
export function ActionButton({
  label,
  action,
  confirm,
}: {
  label: string;
  action: () => Promise<TeamResult>;
  /** What will happen, in a sentence or two. */
  confirm?: string;
}) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const [busy, startTransition] = useTransition();

  function run() {
    startTransition(async () => {
      const result = await action().catch(() => ({
        error: "Couldn't reach the app. Check your internet and try again.",
      }));
      // After an "await", React needs telling again that this is part of the same step.
      startTransition(() => {
        setError(result.error ?? "");
        setAsking(false);
      });
    });
  }

  return (
    <>
      {error && (
        <p role="alert" className="w-full rounded-lg border border-wrong bg-surface p-3 text-wrong">
          {error}
        </p>
      )}
      {asking ? (
        <div role="group" aria-label={label} className="flex w-full flex-col gap-3 rounded-lg border border-muted p-3">
          <p>{confirm}</p>
          <div className="flex flex-wrap gap-2">
            {/* Cancel comes first, so a double tap on the first button changes nothing. */}
            <button type="button" autoFocus onClick={() => setAsking(false)} disabled={busy} className={BUTTON}>
              Cancel
            </button>
            <button
              type="button"
              onClick={run}
              disabled={busy}
              className="min-h-11 rounded-lg bg-accent px-4 font-semibold text-on-accent disabled:opacity-60"
            >
              {busy ? "One moment…" : `Yes, ${label.toLowerCase()}`}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => (confirm ? setAsking(true) : run())}
          disabled={busy}
          className={BUTTON}
        >
          {busy ? "One moment…" : label}
        </button>
      )}
    </>
  );
}
