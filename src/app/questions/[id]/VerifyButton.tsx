"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setVerified } from "@/lib/question-bank-actions";

/** Verify or Unverify, whichever makes sense for this question. */
export function VerifyButton({ id, verified }: { id: string; verified: boolean }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, startTransition] = useTransition();

  function press() {
    startTransition(async () => {
      const result = await setVerified(id, !verified).catch(() => ({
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
          verified ? "border border-muted bg-surface" : "bg-accent text-on-accent"
        }`}
      >
        {busy ? "One moment…" : verified ? "Unverify" : "Verify"}
      </button>
    </>
  );
}
