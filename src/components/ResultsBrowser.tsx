"use client";

import { useEffect, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { Outcome } from "@/lib/results";

const MARKS: Record<Outcome, { symbol: string; box: string }> = {
  correct: { symbol: "✓", box: "border-correct bg-correct/12 text-correct" },
  wrong: { symbol: "✗", box: "border-wrong bg-wrong/12 text-wrong" },
  blank: { symbol: "–", box: "border-line bg-surface text-muted" },
};

// The number grid and the "only ones I missed" switch. The questions are drawn on the server
// and passed in as `children`. They're all on the page already, so hiding some is instant.
export function ResultsBrowser({
  marks,
  startWithMissed = false,
  children,
}: {
  marks: { position: number; outcome: Outcome }[];
  /** Start with the switch on. */
  startWithMissed?: boolean;
  children: ReactNode;
}) {
  const missed = marks.filter((mark) => mark.outcome !== "correct").length;
  const [missedOnly, setMissedOnly] = useState(startWithMissed && missed > 0);

  // Coming back from a lesson, the address ends in "#question-12". The browser looks for that
  // before the questions have arrived and gives up, so go there now that they're on the page.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!/^question-\d+$/.test(id)) return;
    const frame = requestAnimationFrame(() => {
      const question = document.getElementById(id);
      // It has no size if the switch is hiding it, and then there's nothing to scroll to.
      if (question?.offsetHeight === 0) flushSync(() => setMissedOnly(false));
      question?.scrollIntoView();
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  function jumpTo(position: number, outcome: Outcome) {
    // Draw a hidden question first, or there's nothing to jump to.
    if (missedOnly && outcome === "correct") flushSync(() => setMissedOnly(false));
    const question = document.getElementById(`question-${position}`);
    question?.focus({ preventScroll: true });
    question?.scrollIntoView();
  }

  return (
    <>
      <nav aria-label="Questions" className="grid grid-cols-7 gap-1 sm:grid-cols-10 sm:gap-2">
        {marks.map(({ position, outcome }) => (
          <button
            key={position}
            type="button"
            onClick={() => jumpTo(position, outcome)}
            aria-label={`Question ${position}, ${outcome}`}
            className={`flex min-h-12 flex-col items-center justify-center rounded-lg border-2 leading-tight font-semibold ${MARKS[outcome].box}`}
          >
            <span className="text-ink">{position}</span>
            <span className="text-sm">{MARKS[outcome].symbol}</span>
          </button>
        ))}
      </nav>

      {missed > 0 && missed < marks.length && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            checked={missedOnly}
            onChange={(event) => setMissedOnly(event.target.checked)}
            className="size-5 accent-accent"
          />
          <span>Only ones I missed ({missed})</span>
        </label>
      )}

      <div data-missed={missedOnly || undefined} className="group/results flex flex-col gap-10">
        {children}
      </div>
    </>
  );
}
