"use client";

import { useContext, useState, type ReactNode } from "react";
import { AnswerContext } from "@/components/AnswerContext";
import type { ChoiceLetter } from "@/lib/question";

// The A–E answer choices. This is the only part of a question that runs in
// the browser; the choice text arrives already rendered (math included)
// from the server as `content`.
//
// - Tap a choice to pick it. Tap it again to clear it (back to blank).
// - With `reveal`, nothing can be tapped: it marks the correct answer and,
//   if different, the student's answer. Labels are written out, not just
//   colors, so color-blind students can tell them apart.

type Choice = { letter: ChoiceLetter; content: ReactNode };

type Props = {
  /** Unique per question on the page, e.g. "q-123". Groups the radio buttons. */
  name: string;
  choices: Choice[];
  defaultSelected?: ChoiceLetter | null;
  /** Called with the new answer, or null when cleared. */
  onSelect?: (letter: ChoiceLetter | null) => void | Promise<void>;
  /** Show-answer mode. Only pass this after the student has submitted. */
  reveal?: { correct: ChoiceLetter; selected: ChoiceLetter | null };
};

export function ChoiceList({
  name,
  choices,
  defaultSelected = null,
  onSelect,
  reveal,
}: Props) {
  const [picked, setPicked] = useState<ChoiceLetter | null>(defaultSelected);
  // During a test, the page keeps track of the answer instead.
  const page = useContext(AnswerContext);
  const current = page ? page.selected : picked;
  const selected = reveal ? reveal.selected : current;

  function choose(letter: ChoiceLetter | null) {
    setPicked(letter);
    page?.onSelect(letter);
    onSelect?.(letter);
  }

  return (
    // A disabled fieldset disables every radio inside it (show-answer mode).
    <fieldset disabled={!!reveal} className="flex flex-col gap-2">
      <legend className="sr-only">Answer choices</legend>
      {choices.map(({ letter, content }) => {
        const isSelected = selected === letter;
        const isCorrect = reveal?.correct === letter;
        const isWrongPick = !!reveal && isSelected && !isCorrect;

        // Border/background: correct and wrong colors in show-answer mode,
        // the accent color for the picked choice otherwise.
        let box = "border-line bg-surface";
        let bubble = "border-line";
        if (isCorrect) {
          box = "border-correct bg-correct/12";
          bubble = "border-correct bg-correct text-surface";
        } else if (isWrongPick) {
          box = "border-wrong bg-wrong/12";
          bubble = "border-wrong bg-wrong text-surface";
        } else if (isSelected) {
          box = "border-accent bg-surface";
          bubble = "border-accent bg-accent text-on-accent";
        }

        return (
          <label
            key={letter}
            className={`flex min-h-11 items-start gap-3 rounded-lg border-2 p-3 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ${box} ${
              reveal ? "" : "cursor-pointer"
            }`}
          >
            <input
              type="radio"
              name={name}
              value={letter}
              checked={isSelected}
              // A tap picks a choice, or clears it if it was already picked. Arrow keys
              // count as clicks too. We don't use onChange: if someone taps before the page
              // finishes loading, it never fires, and that choice gets stuck.
              onClick={() => choose(current === letter ? null : letter)}
              onChange={() => {}} // React wants one of these next to `checked`.
              className="sr-only"
            />
            <span
              aria-hidden="true"
              className={`flex size-7 shrink-0 items-center justify-center rounded-full border-2 text-sm font-semibold ${bubble}`}
            >
              {letter}
            </span>
            <span className="sr-only">{letter}.</span>
            <span className="min-w-0 flex-1 pt-0.5">
              {content}
              {isCorrect && (
                <span className="mt-1 block text-sm font-semibold text-correct">
                  {isSelected ? "✓ Your answer: correct" : "✓ Correct answer"}
                </span>
              )}
              {isWrongPick && (
                <span className="mt-1 block text-sm font-semibold text-wrong">
                  ✗ Your answer
                </span>
              )}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
