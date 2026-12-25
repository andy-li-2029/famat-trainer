// Reads a question file (one JSON file per test) and decides which questions can load.
// Nothing here touches the database, and it never trusts the file: every value is checked.
//
// The shape, with a made-up question:
//   {
//     "test": { "id": "2099EXAMPLE", "name": "Example Test 2099", "division": "Alpha",
//               "source_kind": "other", "level": "regional", "year": 2099 },
//     "questions": [
//       { "n": 1, "prompt": "What is $1 + 1$?", "shared_stem": "",
//         "choices": { "A": "$1$", "B": "$2$" }, "key_answer": "B",
//         "match": true, "claude_solution": "Add them.",
//         "needs_image": false, "flags": [] }
//     ]
//   }
// `needs_image` means it can't load without its picture, which is uploaded next to the file.
// `match` is whether Claude's own answer agreed with the answer key.

import type { ChoiceLetter } from "@/lib/question";
import { SOURCE_LEVELS } from "@/lib/source-levels";

// Must match the check on the `sources` table.
const KINDS = ["famat_public_bank", "team_private", "coach_material", "ai_generated", "other"];
const LEVELS: readonly string[] = SOURCE_LEVELS;
const LETTERS: ChoiceLetter[] = ["A", "B", "C", "D", "E"];
const MAX_QUESTIONS = 100;

/** Bigger than any real test (about 20 KB), and small enough for a Server Action. */
export const MAX_FILE_BYTES = 500_000;

export type FileTest = {
  id: string;
  name: string;
  division: string;
  kind: string;
  level: string | null;
  year: number | null;
};

export type FileQuestion = {
  n: number;
  sharedStem: string | null;
  prompt: string;
  /** In order: the first is A, the second is B, and so on. */
  choices: string[];
  answer: ChoiceLetter;
  solution: string | null;
};

export type QuestionFile = {
  test: FileTest;
  ready: FileQuestion[];
  /** Questions that won't load, and why. */
  skipped: { label: string; reason: string }[];
};

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Text with something in it, or null. */
const text = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : null;

/**
 * Returns the file's questions, or a sentence saying why the whole file can't be used.
 * `pictured` is the numbers of the questions that have a picture to go with them.
 */
export function readQuestionFile(contents: string, pictured: number[] = []): QuestionFile | string {
  let file: unknown;
  try {
    file = JSON.parse(contents);
  } catch {
    return "This isn't a JSON file, or it's damaged.";
  }
  const checked = checkQuestionFile(file, pictured);
  if (typeof checked !== "string" && checked.ready.length + checked.skipped.length === 0) {
    return "This file has no questions.";
  }
  return checked;
}

/** The same, for a file that's already been turned into an object (see csv-file.ts). */
export function checkQuestionFile(file: unknown, pictured: number[]): QuestionFile | string {
  if (!isObject(file) || !isObject(file.test) || !Array.isArray(file.questions)) {
    return 'This file needs a "test" part and a "questions" list.';
  }

  const test = readTest(file.test);
  if (typeof test === "string") return test;
  if (file.questions.length > MAX_QUESTIONS) {
    return `This file has more than ${MAX_QUESTIONS} questions. Use one file per test.`;
  }

  const ready: FileQuestion[] = [];
  const skipped: QuestionFile["skipped"] = [];
  const seen = new Set<number>();
  file.questions.forEach((raw: unknown, i) => {
    const n = isObject(raw) ? raw.n : null;
    if (!isObject(raw) || typeof n !== "number" || !Number.isInteger(n) || n < 1) {
      skipped.push({ label: `Item ${i + 1} in the file`, reason: "It has no question number." });
      return;
    }
    const question = seen.has(n) ? "This number is used twice." : readQuestion(n, raw, pictured.includes(n));
    seen.add(n);
    if (typeof question === "string") skipped.push({ label: `#${n}`, reason: question });
    else ready.push(question);
  });
  return { test, ready, skipped };
}

function readTest(raw: Json): FileTest | string {
  const id = text(raw.id);
  // The id becomes part of each question's permanent name, so keep it plain.
  if (!id || !/^[A-Za-z0-9_&-]{1,60}$/.test(id)) {
    return "The test needs an id made of letters, numbers, -, _ and & only.";
  }
  const name = text(raw.name);
  if (!name) return "The test needs a name.";
  const division = text(raw.division);
  if (!division) return "The test needs a division.";
  const kind = text(raw.source_kind);
  if (!kind || !KINDS.includes(kind)) return `source_kind must be one of: ${KINDS.join(", ")}.`;
  const level = text(raw.level);
  if (level && !LEVELS.includes(level)) return `level must be empty or one of: ${LEVELS.join(", ")}.`;
  const year = raw.year ?? null;
  if (year !== null && !(Number.isInteger(year) && Number(year) >= 1950 && Number(year) <= 2100)) {
    return "year must be a number from 1950 to 2100.";
  }
  return { id, name, division, kind, level, year: year as number | null };
}

/** Returns the question, or why it's skipped. */
function readQuestion(n: number, raw: Json, hasPicture: boolean): FileQuestion | string {
  // Our rule: a question with a doubt attached stays out of the bank.
  if (raw.flags !== undefined && !Array.isArray(raw.flags)) return "Its flags aren't a list.";
  if (raw.flags?.length) return `Flagged: ${raw.flags.join("; ")}`;
  if (raw.match === false) return "Claude's answer doesn't match the answer key.";
  if (raw.needs_image && !hasPicture) return `It needs its picture. Add one named ${n}.png.`;

  const prompt = text(raw.prompt);
  if (!prompt) return "It has no question text.";
  if (!isObject(raw.choices)) return "It has no answer choices.";
  const given = raw.choices;
  const letters = Object.keys(given).sort();
  // Letters must run A, B, C... with no gaps, because the database keeps them by position.
  if (letters.length < 2 || letters.length > 5 || letters.some((l, i) => l !== LETTERS[i])) {
    return "Its choices must be A, B and so on, with no gaps, up to E.";
  }
  const choices = letters.map((letter) => text(given[letter]));
  if (choices.includes(null)) return "One of its choices is empty.";
  const answer = LETTERS.find((letter) => letter === raw.key_answer);
  if (!answer || !letters.includes(answer)) return "Its answer isn't one of its choices.";

  return {
    n,
    sharedStem: text(raw.shared_stem),
    prompt,
    choices: choices as string[],
    answer,
    solution: text(raw.claude_solution),
  };
}
