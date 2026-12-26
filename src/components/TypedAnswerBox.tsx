"use client";

import { useContext, useRef, useState } from "react";
import { AnswerContext } from "@/components/AnswerContext";
import { TypedMath } from "@/components/TypedMath";
import { keyFor } from "@/lib/typed-answer.ts";
import { MAX_TYPED, TypingError } from "@/lib/typed-math.ts";

/** The ones that are hard to find on a phone: [what's typed, what a screen reader says]. A few
 *  show something else on the button, and "¦" is where the cursor goes instead of the end. */
const SYMBOLS: [string, string, string?][] = [
  ["√", "square root"],
  ["∛", "cube root"],
  ["^", "to the power of"],
  ["/", "divided by"],
  ["(", "open parenthesis"],
  [")", "close parenthesis"],
  ["π", "pi"],
  ["±", "plus or minus"],
  ["∞", "infinity"],
  ["ln", "natural log"],
  ["≤", "less than or equal to"],
  ["≥", "greater than or equal to"],
  [",", "comma"],
  ["|", "absolute value bar"],
  ["θ", "theta"],
  ["[", "open bracket"],
  ["]", "close bracket"],
  ["∪", "union, to join two intervals"],
  ["=", "equals"],
  [";", "semicolon, to start a new matrix row"],
  ["[¦, ; , ]", "2 by 2 matrix", "[∷]"],
];

/** What's wrong with the text, or null if the app can read it. */
export function typingProblem(text: string) {
  try {
    keyFor(text);
    return null;
  } catch (error) {
    if (error instanceof TypingError) return error.message;
    throw error;
  }
}

/**
 * Where a student types an answer, with a picture of what the app thinks they mean. The page
 * around it only hears about answers the app can read, so nobody loses a question to a typo
 * like a missing parenthesis. It never says whether an answer is right or simplified.
 */
export function TypedAnswerBox() {
  const page = useContext(AnswerContext);
  const [text, setText] = useState("");
  const box = useRef<HTMLInputElement>(null);
  if (!page) return null; // the question is only being looked at, so there's nothing to answer
  const problem = text.trim() ? typingProblem(text) : null;

  function change(next: string) {
    setText(next);
    page?.onSelect(next.trim() && !typingProblem(next) ? next.trim() : null);
  }

  function insert(template: string) {
    const symbol = template.replace("¦", "");
    const input = box.current;
    if (!input) return;
    const [from, to] = [input.selectionStart ?? text.length, input.selectionEnd ?? text.length];
    if (text.length - (to - from) + symbol.length > MAX_TYPED) return;
    // Goes in at the cursor, and leaves the cursor right after it.
    input.setRangeText(symbol, from, to, "end");
    const stop = template.indexOf("¦");
    if (stop >= 0) input.setSelectionRange(from + stop, from + stop);
    change(input.value);
    input.focus();
  }

  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Your answer</span>
        <input
          ref={box}
          value={text}
          onChange={(event) => change(event.target.value)}
          maxLength={MAX_TYPED}
          // Phones love to "fix" math.
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="done"
          aria-describedby="typed-preview"
          className="min-h-12 w-full rounded-lg border-2 border-muted bg-surface px-3 text-xl focus:border-accent focus:outline-none"
        />
      </label>
      <div className="grid grid-cols-7 gap-1">
        {SYMBOLS.map(([symbol, name, shown]) => (
          <button
            key={symbol}
            type="button"
            aria-label={name}
            // Without this, tapping one would close the phone's keyboard.
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => insert(symbol)}
            className="min-h-11 min-w-0 rounded-lg border border-line bg-surface text-lg"
          >
            {shown ?? symbol}
          </button>
        ))}
      </div>
      <div
        id="typed-preview"
        role="status"
        className="flex min-h-16 flex-col justify-center overflow-x-auto overflow-y-hidden rounded-lg border border-dashed border-line px-3 py-2"
      >
        {problem ? (
          <p className="text-muted">{problem}</p>
        ) : text.trim() ? (
          <p className="text-xl">
            <TypedMath text={text} />
          </p>
        ) : (
          <p className="text-muted">Your answer shows up here as you type.</p>
        )}
      </div>
      <details className="text-sm">
        <summary className="flex min-h-11 cursor-pointer items-center text-accent underline">
          How to type answers
        </summary>
        <ul className="flex list-disc flex-col gap-1 pb-2 pl-5">
          <li>Simplify it. For 2/4, type 1/2. For √8, type 2√2.</li>
          <li>√2/2 is (√2)/2. For more under the root, use parentheses: √(x+1).</li>
          <li>1/2π is half of π. For 1 over 2π, type 1/(2π).</li>
          <li>For a mixed number, put a space in it: 2 1/2.</li>
          <li>For more than one answer, type 3 or 5. For a point, type (3, 4).</li>
          <li>To join intervals, use ∪: (1, 2) ∪ [3, 4).</li>
          <li>For a matrix, put commas in a row and a semicolon between rows: [1, 2; 3, 4].</li>
          <li>For a log with a base, type log_2(7). For a time, add AM or PM.</li>
          <li>Leave out units.</li>
        </ul>
      </details>
    </div>
  );
}
