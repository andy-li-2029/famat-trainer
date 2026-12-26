"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type ComponentProps } from "react";
import { TextLink } from "@/components/AuthForm";
import { typingProblem } from "@/components/TypedAnswerBox";
import { TypedMath } from "@/components/TypedMath";
import { CHOICE_LETTERS } from "@/lib/question";
import type { BankQuestion } from "@/lib/question-bank";
import { saveQuestion } from "@/lib/question-bank-actions";

// Edits the text as it's stored (Markdown + LaTeX). The page it goes back to draws the math.
export function EditForm({ question, backTo }: { question: BankQuestion; backTo: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, startTransition] = useTransition();

  // Not <form action={...}>: React empties that kind of form after every save, even a failed
  // one, and nobody wants to type a solution twice.
  function save(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await saveQuestion(question.id, form).catch(() => ({
        error: "Couldn't reach the app. Check your internet and try again.",
      }));
      startTransition(() => {
        setError(result.error ?? "");
        // "replace" so the browser's Back button doesn't return to this form.
        if (!result.error) router.replace(backTo);
      });
    });
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      {question.verified && (
        <p className="rounded-lg border border-line bg-surface p-3">
          This question is verified. If you change more than its difficulty, students won&apos;t
          see it until you verify it again.
        </p>
      )}
      <TextArea
        label="Setup text"
        hint="Only for text that several questions share. Usually empty."
        name="sharedStem"
        defaultValue={question.shared_stem ?? ""}
      />
      <TextArea label="Question" name="prompt" required defaultValue={question.prompt} rows={4} />

      {question.choices ? (
        <Choices choices={question.choices} correct={question.answer?.correct_choice} />
      ) : (
        <TypedAnswers answer={question.answer} />
      )}

      <TextArea
        label="Solution"
        name="solution"
        defaultValue={question.answer?.solution ?? ""}
        rows={6}
      />
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Difficulty</span>
        <select
          name="difficulty"
          defaultValue={question.difficulty ?? ""}
          className="min-h-11 rounded-lg border border-muted bg-surface px-3 text-base"
        >
          <option value="">Not rated</option>
          {[1, 2, 3, 4, 5].map((level) => (
            <option key={level}>{level}</option>
          ))}
        </select>
      </label>

      {error && (
        <p role="alert" className="rounded-lg border border-wrong bg-surface p-3 text-wrong">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="min-h-11 rounded-lg bg-accent px-4 font-semibold text-on-accent disabled:opacity-60"
      >
        {busy ? "One moment…" : "Save"}
      </button>
      <TextLink href={backTo}>Cancel</TextLink>
    </form>
  );
}

// text-base (16px): iPhones zoom the page in if a text box is any smaller. field-sizing makes
// the box grow with the text, in browsers that support it.
const BOX =
  "field-sizing-content min-h-11 w-full min-w-0 rounded-lg border border-muted bg-surface px-3 py-2 text-base";

function TextArea({
  label,
  hint,
  ...input
}: { label: string; hint?: string } & ComponentProps<"textarea">) {
  return (
    <label className="flex flex-col gap-1">
      <span className="font-semibold">{label}</span>
      {hint && <span className="text-sm text-muted">{hint}</span>}
      <textarea rows={2} className={BOX} {...input} />
    </label>
  );
}

function Choices({ choices, correct }: { choices: string[]; correct?: string | null }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="font-semibold">Choices</legend>
      <p className="text-sm text-muted">
        Tap the letter of the correct answer. If there are fewer than five choices, leave the
        last ones empty.
      </p>
      {CHOICE_LETTERS.map((letter, i) => (
        <div key={letter} className="flex items-start gap-2">
          <label className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 border-muted bg-surface font-semibold has-checked:border-correct has-checked:bg-correct has-checked:text-surface has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent">
            <input
              type="radio"
              name="correct"
              value={letter}
              aria-label={`${letter} is the correct answer`}
              defaultChecked={correct === letter}
              className="sr-only"
            />
            {letter}
          </label>
          <textarea
            name={`choice${letter}`}
            aria-label={`Choice ${letter}`}
            defaultValue={choices[i] ?? ""}
            rows={1}
            className={BOX}
          />
        </div>
      ))}
    </fieldset>
  );
}

/** The right answers to a question where students type theirs, one on each line. */
function TypedAnswers({ answer }: { answer: BankQuestion["answer"] }) {
  const [text, setText] = useState(answer?.accepted_answers?.join("\n") ?? "");
  const lines = text.split("\n").filter((line) => line.trim());
  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Correct answer</span>
        <span className="text-sm text-muted">
          Type it like a student would, such as √3/2, 2pi or 3 or 5. Other simplified forms with
          the same value count too, so one line is usually enough.
        </span>
        <textarea
          name="accepted"
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={1}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className={BOX}
        />
      </label>
      {lines.length > 0 && (
        <ul className="flex flex-col gap-1 rounded-lg border border-dashed border-line px-3 py-2">
          {lines.map((line, i) => {
            const problem = typingProblem(line);
            return (
              <li key={i} className="overflow-x-auto overflow-y-hidden py-1">
                {problem ? (
                  <span className="text-wrong">
                    {line}: {problem}
                  </span>
                ) : (
                  <TypedMath text={line} />
                )}
              </li>
            );
          })}
        </ul>
      )}
      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          name="exactForm"
          defaultChecked={answer?.exact_form}
          className="size-5 shrink-0 accent-accent"
        />
        <span>The question asks for a certain form, so only what I typed counts</span>
      </label>
    </div>
  );
}
