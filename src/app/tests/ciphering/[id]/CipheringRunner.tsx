"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { AnswerContext } from "@/components/AnswerContext";
import type { TimeScoring } from "@/lib/timed-set";
import { send, wait } from "./live-client";

/** The database allows 2 extra seconds for slow Wi-Fi, so an answer could still be on its way. */
const EXTRA_MS = 2200;
const TROUBLE = "Can't reach the app. Keep this page open, and we'll keep trying.";

const clockText = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/**
 * One open question: the clock, what it's worth right now, and the one try. The question itself is
 * drawn on the server and passed in as `children`.
 *
 * The database decides how many points an answer gets. The clock here is only for show.
 */
export function CipheringRunner({
  id,
  position,
  isLast,
  usedMs,
  scoring,
  children,
}: {
  id: string;
  position: number;
  isLast: boolean;
  /** How long the question has been open. */
  usedMs: number;
  scoring: TimeScoring;
  children: ReactNode;
}) {
  const { points, seconds_each: each, warning_seconds: warnAt = 15 } = scoring;
  const total = points.length * each;
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [left, setLeft] = useState(() => Math.max(0, Math.ceil(total - usedMs / 1000)));
  const [answer, setAnswer] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState("");
  /** When time runs out, by this device's clock. */
  const endsAt = useRef(0);
  /** Set as soon as they submit or time runs out, so only one of the two happens. */
  const isDone = useRef(false);

  // The server sends a new `usedMs` every time it draws the page, so this also fixes our clock.
  useEffect(() => {
    endsAt.current = Date.now() + total * 1000 - usedMs;
  }, [total, usedMs]);

  /** Shows how it went. The last question needs its address, or they'd go straight to the recap. */
  const showResult = () => {
    window.scrollTo(0, 0);
    startTransition(() => {
      if (isLast) router.replace(`/tests/ciphering/${id}?q=${position}`);
      else router.refresh();
    });
  };

  async function submit() {
    if (!answer || isDone.current) return;
    isDone.current = true;
    setSending(true);
    const result = await send(id, { position, answer }, () => setProblem(TROUBLE));
    if (result === "ok") return showResult();
    // Can't normally happen: the box only passes on answers it can read.
    isDone.current = false;
    setSending(false);
    setProblem("The app couldn't read that answer. Try typing it another way.");
  }

  async function timeUp() {
    isDone.current = true;
    await wait(EXTRA_MS);
    await send(id, { timeUp: true }, () => setProblem(TROUBLE));
    showResult();
  }

  // The countdown always calls the newest version of timeUp() without starting over.
  const onZero = useRef(timeUp);
  useEffect(() => {
    onZero.current = timeUp;
  });
  useEffect(() => {
    const timer = setInterval(() => {
      const seconds = Math.max(0, Math.ceil((endsAt.current - Date.now()) / 1000));
      setLeft(seconds);
      if (seconds === 0 && !isDone.current) onZero.current();
    }, 200);
    return () => clearInterval(timer);
  }, []);

  // Coming back to the tab, get the real time from the server. A laptop could have been asleep.
  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState === "visible" && !isDone.current) router.refresh();
    };
    document.addEventListener("visibilitychange", onReturn);
    return () => document.removeEventListener("visibilitychange", onReturn);
  }, [router]);

  const context = useMemo(() => ({ selected: answer, onSelect: setAnswer }), [answer]);
  const isLocked = sending || left === 0;
  const step = Math.min(points.length - 1, Math.floor((total - left) / each));
  const leftInStep = left - (points.length - 1 - step) * each;
  const isWarning = !isLocked && leftInStep <= warnAt;

  return (
    <form
      // A real form, so the Enter key submits.
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="flex flex-col gap-4"
    >
      {/* Sticks below the app's own header (3.5rem tall), so the clock is always in view. */}
      <div className="sticky top-14 z-10 -mx-4 flex flex-col gap-1 border-b border-line bg-surface px-4 py-2">
        <div className="flex items-center justify-between gap-3">
          <p
            role="timer"
            aria-label="Time left"
            className={`text-3xl font-semibold tabular-nums ${isWarning || left === 0 ? "text-wrong" : ""}`}
          >
            {clockText(left)}
          </p>
          <ol aria-label="What it's worth each minute" className="flex gap-1">
            {points.map((worth, i) => {
              const isNow = i === step && left > 0;
              return (
                <li
                  key={i}
                  aria-current={isNow ? "step" : undefined}
                  className={`min-w-10 rounded-lg border px-2 py-1 text-center font-semibold tabular-nums ${
                    isNow
                      ? "border-accent bg-accent text-on-accent"
                      : `border-line text-muted ${i < step || left === 0 ? "line-through" : ""}`
                  }`}
                >
                  {worth}
                </li>
              );
            })}
          </ol>
        </div>
        <p className={isWarning ? "font-semibold text-wrong" : "text-sm text-muted"} aria-hidden="true">
          {left === 0
            ? "Time's up."
            : isWarning
              ? `${leftInStep} ${leftInStep === 1 ? "second" : "seconds"} left for ${points[step]} points`
              : `Worth ${points[step]} points right now`}
        </p>
        {/* Screen readers say this once, when it appears, instead of every second. */}
        <p role="status" className="sr-only">
          {left === 0 ? "Time's up." : isWarning ? `${warnAt} seconds left for ${points[step]} points` : ""}
        </p>
      </div>

      {/* "inert" means nothing inside can be tapped. */}
      <div inert={isLocked} className={isLocked ? "opacity-60" : ""}>
        <AnswerContext value={context}>{children}</AnswerContext>
      </div>
      {problem && (
        <p role="alert" className="rounded-lg border border-wrong bg-surface p-3 text-wrong">
          {problem}
        </p>
      )}
      <button
        type="submit"
        disabled={isLocked || !answer}
        className="min-h-12 rounded-lg bg-accent px-4 font-semibold text-on-accent disabled:opacity-60"
      >
        {sending ? "Checking…" : left === 0 ? "Time's up" : "Submit answer"}
      </button>
      <p className="text-center text-sm text-muted">You get one try.</p>
    </form>
  );
}

/** Opens a question and starts its clock. */
export function ReadyButton({ id, position, label }: { id: string; position: number; label: string }) {
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState("");
  const isBusy = sending || refreshing;

  async function press() {
    setSending(true);
    setProblem("");
    const result = await send(id, { ready: position }, () => setProblem(TROUBLE));
    setSending(false);
    setProblem(result === "locked" ? "Finish your test first. This round will wait for you." : "");
    window.scrollTo(0, 0);
    if (result !== "locked") startTransition(() => router.refresh());
  }

  return (
    <div className="flex flex-col gap-2">
      {problem && (
        <p role="alert" className="rounded-lg border border-wrong bg-surface p-3 text-wrong">
          {problem}
        </p>
      )}
      <button
        type="button"
        onClick={press}
        disabled={isBusy}
        className="min-h-12 rounded-lg bg-accent px-4 font-semibold text-on-accent disabled:opacity-60"
      >
        {isBusy ? "Get ready…" : label}
      </button>
      <p className="text-center text-sm text-muted">The clock starts right away.</p>
    </div>
  );
}

/** Ends the round early, after asking. */
export function StopRound({
  id,
  points,
}: {
  id: string;
  /** Null if they haven't done any questions. */
  points: number | null;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState("");

  async function stop() {
    setSending(true);
    await send(id, { stop: true }, () => setProblem(TROUBLE));
    window.scrollTo(0, 0);
    router.refresh();
  }

  if (!asking) {
    return (
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="min-h-11 self-center px-4 text-muted underline"
      >
        Stop here
      </button>
    );
  }
  return (
    <div role="group" aria-label="Stop this round" className="flex flex-col gap-3">
      <p>
        {points === null
          ? "Stop this round? You haven't done any questions, so it won't count."
          : points === 0
            ? "Stop this round? You can't come back to it."
            : `Stop this round? You'll keep your ${points} points, but you can't come back to it.`}
      </p>
      {problem && <p role="alert" className="text-wrong">{problem}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          autoFocus
          onClick={() => setAsking(false)}
          disabled={sending}
          className="min-h-11 flex-1 rounded-lg border border-muted bg-surface px-4 font-semibold disabled:opacity-60"
        >
          Keep going
        </button>
        <button
          type="button"
          onClick={stop}
          disabled={sending}
          className="min-h-11 flex-1 rounded-lg border border-wrong bg-surface px-4 font-semibold text-wrong disabled:opacity-60"
        >
          {sending ? "Stopping…" : "Stop"}
        </button>
      </div>
    </div>
  );
}
