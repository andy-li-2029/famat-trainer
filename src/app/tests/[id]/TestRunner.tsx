"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AnswerContext } from "@/components/AnswerContext";
import type { ChoiceLetter } from "@/lib/question";
import { askClock, findUnsaved, keepUnsaved, send, type Answers } from "./live-client";

/** How long to wait before trying again when the app can't be reached. */
const RETRY_MS = 3000;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

const clockText = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

const RunnerContext = createContext<{
  answers: Answers;
  record: (position: number, letter: ChoiceLetter | null) => void;
} | null>(null);

// Runs a test: the countdown, saving each answer as it's tapped, and handing in. The questions
// are drawn on the server and passed in as `children`.
//
// The server decides when time is up and what counts. The clock here is only for show.
export function TestRunner({
  id,
  secondsLeft,
  saved,
  children,
}: {
  id: string;
  secondsLeft: number;
  /** The answers the server already has, by question number. */
  saved: Answers;
  children: ReactNode;
}) {
  const router = useRouter();
  const [answers, setAnswers] = useState(saved);
  const [left, setLeft] = useState(secondsLeft);
  const [trouble, setTrouble] = useState(false);
  const [asking, setAsking] = useState(false);
  const [handingIn, setHandingIn] = useState(false);

  /** Answers the server doesn't have yet. */
  const unsaved = useRef<Answers>({});
  const isSaving = useRef(false);
  const isOver = useRef(false);
  /** When time runs out, by this device's clock. */
  const endsAt = useRef<number | null>(null);

  const handIn = useCallback(async () => {
    if (isOver.current) return;
    isOver.current = true;
    setHandingIn(true);
    // Keep trying: until this gets through, there's no score.
    while ((await send(id, { handIn: unsaved.current })) === "retry") {
      setTrouble(true);
      await wait(RETRY_MS);
    }
    keepUnsaved(id, {});
    window.scrollTo(0, 0);
    router.refresh(); // the server now sends the score instead of the questions
  }, [id, router]);

  /** Saves everything in `unsaved`, one at a time, until it's empty. */
  const saveAll = useCallback(async () => {
    if (isSaving.current) return;
    isSaving.current = true;
    while (!isOver.current) {
      const [next] = Object.entries(unsaved.current);
      if (!next) break;
      const [position, answer] = next;
      const result = await send(id, { position: Number(position), answer });
      if (result === "over") {
        handIn();
        break;
      }
      setTrouble(result === "retry");
      if (result === "retry") {
        await wait(RETRY_MS);
        continue;
      }
      // Unless they changed it again while it was being saved.
      if (unsaved.current[position] === answer) delete unsaved.current[position];
      keepUnsaved(id, unsaved.current);
    }
    isSaving.current = false;
  }, [id, handIn]);

  const record = useCallback(
    (position: number, letter: ChoiceLetter | null) => {
      if (isOver.current) return;
      setAnswers((now) => ({ ...now, [position]: letter }));
      unsaved.current[position] = letter;
      keepUnsaved(id, unsaved.current);
      saveAll();
    },
    [id, saveAll],
  );

  /** Sets our clock by the server's. Returns the seconds left, or null if it can't be reached. */
  const syncClock = useCallback(async () => {
    const clock = await askClock(id);
    if (!clock) return null;
    if (clock.submitted) {
      // Handed in on another device.
      isOver.current = true;
      router.refresh();
      return null;
    }
    endsAt.current = Date.now() + clock.secondsLeft * 1000;
    setLeft(clock.secondsLeft);
    return clock.secondsLeft;
  }, [id, router]);

  // The countdown.
  useEffect(() => {
    endsAt.current ??= Date.now() + secondsLeft * 1000;
    let isChecking = false;
    const timer = setInterval(async () => {
      const seconds = Math.max(0, Math.ceil(((endsAt.current ?? 0) - Date.now()) / 1000));
      setLeft(seconds);
      if (seconds > 0 || isChecking || isOver.current) return;
      // Ask the server before handing in, in case this device's clock jumped ahead.
      isChecking = true;
      const real = await syncClock();
      if (real === 0) handIn();
      else if (real === null) await wait(RETRY_MS);
      isChecking = false;
    }, 250);
    return () => clearInterval(timer);
  }, [secondsLeft, handIn, syncClock]);

  // Check the clock when the page opens and whenever they come back to it. A laptop that was
  // asleep, or a page the browser kept from before, could be showing an old time.
  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState === "visible" && !isOver.current) syncClock();
    };
    onReturn();
    document.addEventListener("visibilitychange", onReturn);
    return () => document.removeEventListener("visibilitychange", onReturn);
  }, [syncClock]);

  // Bring back answers that weren't saved before a refresh.
  useEffect(() => {
    const found = findUnsaved(id);
    if (Object.keys(found).length === 0) return;
    unsaved.current = { ...found, ...unsaved.current };
    setAnswers((now) => ({ ...now, ...unsaved.current }));
    saveAll();
  }, [id, saveAll]);

  const context = useMemo(() => ({ answers, record }), [answers, record]);
  const positions = Object.keys(answers);
  const blanks = positions.filter((position) => !answers[position]);
  const isLocked = handingIn || left === 0;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="sr-only">Mock test</h1>
      {/* Sticks below the app's own header (3.5rem tall), so the clock is always in view. */}
      <div className="sticky top-14 z-10 -mx-4 flex flex-col gap-2 border-b border-line bg-surface px-4 py-2">
        <div className="flex items-center justify-between gap-3">
          <p role="timer" aria-label="Time left" className={`text-xl font-semibold tabular-nums ${left < 60 ? "text-wrong" : ""}`}>
            {clockText(left)}
          </p>
          <p className="text-muted">
            {positions.length - blanks.length} of {positions.length} answered
          </p>
          <button
            type="button"
            onClick={() => setAsking(true)}
            disabled={isLocked || asking}
            className="min-h-11 rounded-lg bg-accent px-4 font-semibold text-on-accent disabled:opacity-60"
          >
            Submit
          </button>
        </div>

        {asking && !isLocked && (
          <div role="group" aria-label="Submit your test" className="flex flex-col gap-3 pb-2">
            <p>
              {blanks.length === 0
                ? "You answered everything. Submit your test?"
                : `${blanks.length} ${blanks.length === 1 ? "question is" : "questions are"} blank. Submit anyway?`}
            </p>
            {blanks.length > 0 && (
              <div className="flex max-h-28 flex-wrap gap-2 overflow-y-auto">
                {blanks.map((position) => (
                  <button
                    key={position}
                    type="button"
                    aria-label={`Go to question ${position}`}
                    onClick={() => {
                      setAsking(false);
                      document.getElementById(`question-${position}`)?.scrollIntoView();
                    }}
                    className="min-h-11 min-w-11 rounded-lg border border-line px-2"
                  >
                    {position}
                  </button>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                autoFocus
                onClick={() => setAsking(false)}
                className="min-h-11 flex-1 rounded-lg border border-muted bg-surface px-4 font-semibold"
              >
                Keep working
              </button>
              <button
                type="button"
                onClick={handIn}
                className="min-h-11 flex-1 rounded-lg bg-accent px-4 font-semibold text-on-accent"
              >
                Yes, submit
              </button>
            </div>
          </div>
        )}

        {/* role="status" makes screen readers say each update as it appears. */}
        <div role="status" className="empty:hidden">
          {isLocked && <p>{left === 0 ? "Time's up. " : ""}Handing in your test…</p>}
          {trouble && (
            <p className="text-wrong">
              Can&apos;t reach the app. Keep this page open, and we&apos;ll keep trying to save
              your answers.
            </p>
          )}
          {!isLocked && left <= 300 && (
            <p className="sr-only">{left <= 60 ? "One minute left." : "Five minutes left."}</p>
          )}
        </div>
      </div>

      {/* "inert" means nothing inside can be tapped. */}
      <RunnerContext value={context}>
        <div inert={isLocked} className={`flex flex-col gap-10 ${isLocked ? "opacity-60" : ""}`}>
          {children}
        </div>
      </RunnerContext>
    </div>
  );
}

/** Goes around one question and connects its choices to the test. */
export function AnswerSlot({ position, children }: { position: number; children: ReactNode }) {
  const runner = useContext(RunnerContext);
  if (!runner) throw new Error("AnswerSlot only works inside TestRunner.");
  const { answers, record } = runner;
  const selected = answers[position] ?? null;
  const value = useMemo(
    () => ({ selected, onSelect: (letter: ChoiceLetter | null) => record(position, letter) }),
    [selected, record, position],
  );
  return (
    // The margin leaves room for the bars at the top when jumping here.
    <div id={`question-${position}`} className="scroll-mt-36">
      <AnswerContext value={value}>{children}</AnswerContext>
    </div>
  );
}
