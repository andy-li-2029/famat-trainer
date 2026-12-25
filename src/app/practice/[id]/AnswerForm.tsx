"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import { AnswerContext } from "@/components/AnswerContext";
import { checkAnswer, finishPractice, type PracticeResult } from "@/lib/practice-actions";
import type { ChoiceLetter } from "@/lib/question";

/** Runs an action, then does `next` if it worked. Stays busy until the page has caught up. */
function useAction() {
  const [error, setError] = useState("");
  const [busy, startTransition] = useTransition();

  function run(action: () => Promise<PracticeResult>, next: () => void) {
    startTransition(async () => {
      const result = await action().catch(() => ({
        error: "Couldn't reach the app. Check your internet and try again.",
      }));
      // After an "await", React needs telling again that this is part of the same step.
      startTransition(() => {
        setError(result.error ?? "");
        if (!result.error) next();
      });
    });
  }

  return { error, busy, run };
}

function ErrorBox({ error }: { error: string }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-lg border border-wrong bg-surface p-3 text-wrong">
      {error}
    </p>
  );
}

/**
 * Goes around a question that hasn't been checked yet. The browser never has the right answer
 * here: checking sends their pick to the server, which grades it and then draws the page again.
 */
export function AnswerForm({
  id,
  position,
  children,
}: {
  id: string;
  position: number;
  children: ReactNode;
}) {
  const router = useRouter();
  const { error, busy, run } = useAction();
  const [selected, setSelected] = useState<ChoiceLetter | null>(null);
  const context = useMemo(() => ({ selected, onSelect: setSelected }), [selected]);

  const check = (answer: ChoiceLetter | null) =>
    run(() => checkAnswer(id, position, answer), () => router.refresh());

  return (
    <div className="flex flex-col gap-4">
      {/* "inert" means nothing inside can be tapped. */}
      <div inert={busy}>
        <AnswerContext value={context}>{children}</AnswerContext>
      </div>
      <ErrorBox error={error} />
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => check(null)}
          disabled={busy}
          className="min-h-12 flex-1 rounded-lg border border-muted bg-surface px-4 font-semibold disabled:opacity-60"
        >
          Show answer
        </button>
        <button
          type="button"
          onClick={() => check(selected)}
          disabled={busy || !selected}
          className="min-h-12 flex-1 rounded-lg bg-accent px-4 font-semibold text-on-accent disabled:opacity-60"
        >
          {busy ? "Checking…" : "Check"}
        </button>
      </div>
    </div>
  );
}

/** Ends the set early and shows how they did. */
export function StopButton({ id }: { id: string }) {
  const router = useRouter();
  const { error, busy, run } = useAction();
  return (
    <div className="flex flex-col gap-2">
      <ErrorBox error={error} />
      <button
        type="button"
        onClick={() => run(() => finishPractice(id), () => router.push(`/practice/${id}`))}
        disabled={busy}
        className="min-h-11 self-center px-4 text-muted underline disabled:opacity-60"
      >
        {busy ? "One moment…" : "Stop here"}
      </button>
    </div>
  );
}
