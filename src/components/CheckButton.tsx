"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { SaveResult } from "@/lib/question-bank-actions";

/** Marks something as checked, or takes that back, whichever makes sense for it now. */
export function CheckButton({
  save,
  checked,
  checkLabel,
  uncheckLabel,
}: {
  /** A Server Action, already told what to change. */
  save: () => Promise<SaveResult>;
  checked: boolean;
  checkLabel: string;
  uncheckLabel: string;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, startTransition] = useTransition();

  function press() {
    startTransition(async () => {
      const result = await save().catch(() => ({
        error: "Couldn't reach the app. Check your internet and try again.",
      }));
      // After an "await", React needs telling again that this is part of the same step. The
      // button stays busy until the page shows the new status.
      startTransition(() => {
        setError(result.error ?? "");
        router.refresh();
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
      <button
        type="button"
        onClick={press}
        disabled={busy}
        className={`min-h-11 flex-1 rounded-lg px-4 font-semibold disabled:opacity-60 ${
          checked ? "border border-muted bg-surface" : "bg-accent text-on-accent"
        }`}
      >
        {busy ? "One moment…" : checked ? uncheckLabel : checkLabel}
      </button>
    </>
  );
}
