"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { TextLink } from "@/components/AuthForm";
import { setDifficulty, setVerified, type SaveResult } from "@/lib/question-bank-actions";

type Item = {
  id: string;
  /** Such as "#12". */
  label: string;
  difficulty: number | null;
  hasAnswer: boolean;
  /** The question with its answer and solution, already drawn on the server. */
  content: ReactNode;
};

type Mark = "verified" | "skipped";

const LOST_CONNECTION = { error: "Couldn't reach the app. Check your internet." };

/** How long a new question ignores Verify, so a double tap can't verify one you never saw. */
const DOUBLE_TAP_MS = 400;

// Goes through a test's unverified questions one at a time. It moves on right away and saves
// in the background. If a save fails, that question loses its mark, so it comes back.
export function Checker({ items, total }: { items: Item[]; total: number }) {
  // What you did to each question. The one on screen is always the first without a mark.
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  /** The questions you've marked, newest last. Undo works backwards through it. */
  const [history, setHistory] = useState<string[]>([]);
  /** Questions being saved right now. */
  const [saving, setSaving] = useState<string[]>([]);
  /** Difficulties picked here, which replace the ones the page came with. */
  const [ratings, setRatings] = useState<Record<string, number | null>>({});
  const [error, setError] = useState("");

  // The server sent a new list, for example after an edit. It knows what's verified, so forget
  // our own "verified" marks, except the ones it may not have heard about yet.
  const [lastItems, setLastItems] = useState(items);
  if (items !== lastItems) {
    setLastItems(items);
    setMarks(
      Object.fromEntries(
        Object.entries(marks).filter(([id, mark]) => mark === "skipped" || saving.includes(id)),
      ),
    );
    setRatings({});
  }

  const current = items.find(({ id }) => !marks[id]);
  const left = items.filter(({ id }) => marks[id] !== "verified").length;
  const skipped = items.filter(({ id }) => marks[id] === "skipped").length;
  const undoable = history.filter((id) => marks[id] && items.some((item) => item.id === id));
  const last = items.find(({ id }) => id === undoable.at(-1));

  // Each new question starts at the top of the screen, and starts its double-tap timer.
  const shownAt = useRef(0);
  const currentId = current?.id;
  const firstId = useRef(currentId);
  useEffect(() => {
    if (firstId.current === currentId) return; // the page just opened
    firstId.current = currentId;
    shownAt.current = Date.now();
    window.scrollTo(0, 0);
  }, [currentId]);

  function mark(id: string, value: Mark | undefined) {
    setMarks((now) => {
      const next = { ...now };
      if (value) next[id] = value;
      else delete next[id];
      return next;
    });
  }

  async function save(item: Item, work: Promise<SaveResult>, putBack: () => void) {
    setSaving((now) => [...now, item.id]);
    const result = await work.catch(() => LOST_CONNECTION);
    setSaving((now) => now.filter((_, i) => i !== now.indexOf(item.id)));
    if (result.error) {
      putBack();
      setError(`${item.label} didn't save. ${result.error}`);
    }
  }

  function handle(item: Item, value: Mark) {
    if (Date.now() - shownAt.current < DOUBLE_TAP_MS) return;
    setError("");
    mark(item.id, value);
    setHistory((now) => [...now.filter((id) => id !== item.id), item.id]);
    if (value === "verified") {
      save(item, setVerified(item.id, true), () => mark(item.id, undefined));
    }
  }

  function undo(item: Item) {
    setError("");
    const before = marks[item.id];
    mark(item.id, undefined);
    if (before === "verified") {
      save(item, setVerified(item.id, false), () => mark(item.id, "verified"));
    }
  }

  function rate(item: Item, value: number | null) {
    setError("");
    const before = ratingOf(item);
    setRatings((now) => ({ ...now, [item.id]: value }));
    save(item, setDifficulty(item.id, value), () =>
      setRatings((now) => ({ ...now, [item.id]: before })),
    );
  }

  const ratingOf = (item: Item) => (item.id in ratings ? ratings[item.id] : item.difficulty);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-h-11 items-center justify-between gap-4">
        {/* role="status" makes screen readers say each update as it appears. */}
        <p role="status">
          {current && <span className="text-lg font-semibold">{current.label} · </span>}
          {left} of {total} left
          {saving.length > 0 && <span className="text-sm text-muted"> · Saving…</span>}
        </p>
        {last && (
          <button
            type="button"
            onClick={() => undo(last)}
            className="min-h-11 shrink-0 rounded-lg border border-line bg-surface px-3"
          >
            Undo {last.label}
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="rounded-lg border border-wrong bg-surface p-3 text-wrong">
          {error}
        </p>
      )}

      {current ? (
        <>
          {!current.hasAnswer && (
            <p className="rounded-lg border border-wrong bg-surface p-3 text-wrong">
              This question has no answer yet. Tap Edit to add one.
            </p>
          )}
          <div key={current.id}>{current.content}</div>
          <Link
            href={`/questions/${current.id}/edit?from=check`}
            className="flex min-h-11 items-center justify-center rounded-lg border border-muted bg-surface px-4 font-semibold"
          >
            Edit this question
          </Link>
          <TextLink href="/questions/check">Pick another test</TextLink>
          {/* Keeps the end of the page clear of the buttons below. */}
          <div aria-hidden className="h-28 md:h-20" />

          {/* Always in the same spot, so you can check many without hunting for the buttons.
              On phones it sits on top of the tab bar (3.5rem, plus its 1px border). */}
          <div className="fixed inset-x-0 bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] z-10 border-t border-line bg-surface md:bottom-0">
            <div className="mx-auto flex max-w-3xl flex-col gap-2 px-4 py-2 md:flex-row md:items-center md:justify-between">
              <DifficultyPicker
                value={ratingOf(current)}
                onPick={(value) => rate(current, value)}
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handle(current, "skipped")}
                  className="min-h-12 flex-1 rounded-lg border border-muted px-6 font-semibold"
                >
                  Skip
                </button>
                <button
                  type="button"
                  onClick={() => handle(current, "verified")}
                  disabled={!current.hasAnswer}
                  className="min-h-12 flex-2 rounded-lg bg-accent px-10 font-semibold text-on-accent disabled:opacity-60"
                >
                  Verify
                </button>
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-line bg-surface p-4">
          <p className="font-semibold">
            {skipped > 0
              ? `You've been through them all. You skipped ${skipped}.`
              : "Every question on this test is verified."}
          </p>
          {skipped > 0 && (
            <button
              type="button"
              onClick={() => {
                setMarks((now) =>
                  Object.fromEntries(Object.entries(now).filter(([, value]) => value !== "skipped")),
                );
              }}
              className="min-h-11 rounded-lg bg-accent px-4 font-semibold text-on-accent"
            >
              Go through the skipped ones
            </button>
          )}
          <TextLink href="/questions/check">Pick another test</TextLink>
        </div>
      )}
    </div>
  );
}

/** Optional. Tap a number to rate the question, and tap it again to clear it. */
function DifficultyPicker({
  value,
  onPick,
}: {
  value: number | null;
  onPick: (value: number | null) => void;
}) {
  return (
    <div role="group" aria-label="Difficulty" className="flex items-center gap-1">
      <span className="mr-auto text-sm text-muted md:mr-2">Difficulty</span>
      {[1, 2, 3, 4, 5].map((level) => (
        <button
          key={level}
          type="button"
          aria-pressed={value === level}
          onClick={() => onPick(value === level ? null : level)}
          className={`size-11 rounded-lg border ${
            value === level
              ? "border-accent bg-accent font-semibold text-on-accent"
              : "border-line text-muted"
          }`}
        >
          {level}
        </button>
      ))}
    </div>
  );
}
