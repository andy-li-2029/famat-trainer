import type { ReactNode } from "react";
import { TypedMath } from "@/components/TypedMath";
import type { TypedAnswer } from "@/lib/question";
import { verdictOn, type Verdict } from "@/lib/typed-answer.ts";

const NOTES: Partial<Record<Verdict, string>> = {
  "not simplified": "Right value, but not simplified.",
  "wrong form": "Right value, but not in the form the question asked for.",
};

/** The right answer to a typed question, next to what the student typed. Only use it after
 *  they've been graded, or for coaches. */
export function TypedResult({ typed, answer }: { typed: string | null; answer: TypedAnswer }) {
  const verdict = typed && howItDid(typed, answer);
  return (
    <div className="flex flex-col gap-2">
      {typed && verdict && (
        <Box text={typed} right={verdict === "right"}>
          {verdict === "right" ? "✓ Your answer: correct" : "✗ Your answer"}
          {NOTES[verdict] && <span className="block">{NOTES[verdict]}</span>}
        </Box>
      )}
      {verdict !== "right" &&
        answer.accepted.map((text, i) => (
          <Box key={text} text={text} right>
            {i === 0 ? "✓ Correct answer" : "✓ Also correct"}
          </Box>
        ))}
    </div>
  );
}

function howItDid(typed: string, { accepted, exactForm }: TypedAnswer): Verdict {
  try {
    return verdictOn(typed, accepted, exactForm);
  } catch {
    return "wrong"; // a coach has changed the answer to something the app can't read
  }
}

function Box({ text, right, children }: { text: string; right: boolean; children: ReactNode }) {
  return (
    <div
      className={`overflow-x-auto overflow-y-hidden rounded-lg border-2 p-3 ${
        right ? "border-correct bg-correct/12" : "border-wrong bg-wrong/12"
      }`}
    >
      <p className="text-xl">
        <TypedMath text={text} />
      </p>
      <p className={`mt-1 text-sm font-semibold ${right ? "text-correct" : "text-wrong"}`}>{children}</p>
    </div>
  );
}
