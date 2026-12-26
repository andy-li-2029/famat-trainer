// Reads a question spreadsheet saved as CSV: one row per question, with the column names from
// public/question-template.csv. It turns the rows into the same shape as a JSON question file,
// so both kinds go through the same checks in question-file.ts.

import { checkQuestionFile, type QuestionFile } from "@/lib/question-file";

/** What the upload page asks about the test, because a spreadsheet has no good place for it. */
export type TestDetails = {
  name: string;
  /** The division's name, such as "Alpha". */
  division: string;
  /** Four digits, or empty. */
  year: string;
  /** One of SOURCE_LEVELS, or empty if it isn't from a contest. */
  level: string;
};

const LETTERS = ["a", "b", "c", "d", "e"];
const NEEDED = ["number", "question", "a", "b", "answer"];
const COLUMNS = [...NEEDED, "c", "d", "e", "solution", "exact form"];

/**
 * Splits CSV text into rows of cells. A cell in "quotes" can hold commas and line breaks, and
 * "" inside one means a single quote mark. Null means a quote was never closed.
 */
export function splitCsv(text: string): string[][] | null {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (char === '"' && cell === "") quoted = true;
    else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      rows.push([...row, cell]);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (quoted) return null;
  if (cell !== "" || row.length > 0) rows.push([...row, cell]);
  return rows;
}

/** Spreadsheets turn a typed 1/2 into a date, such as 2-Jan or 1/2/2027. */
const DATE = /^(\d{1,2}-[A-Z][a-z]{2}(-\d{2,4})?|[A-Z][a-z]{2}-\d{1,2}|\d{1,2}\/\d{1,2}\/\d{2,4})$/;

/**
 * Returns the questions, or a sentence saying why the file can't be used. `id` is the test's
 * permanent name, and `pictured` is the numbers of the questions that have a picture.
 */
export function readCsvFile(
  contents: string,
  details: TestDetails,
  id: string,
  pictured: number[] = [],
): QuestionFile | string {
  if (contents.startsWith("PK")) {
    return "This is an Excel file. Open it in Excel, pick Save As, and choose CSV UTF-8.";
  }
  // This mark shows up where a letter couldn't be read.
  if (contents.includes("\uFFFD")) {
    return "Some letters in this file can't be read. In Excel, pick Save As and choose CSV UTF-8.";
  }
  // Excel starts files with an invisible mark, and Windows ends lines with \r\n.
  const rows = splitCsv(contents.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n"));
  if (!rows) return 'This file has a quote mark (") that never closes.';

  const names = (rows[0] ?? []).map((name) => name.trim().toLowerCase());
  const missing = NEEDED.filter((name) => !names.includes(name));
  if (missing.length > 0) {
    return `The first row is missing these columns: ${missing.map(title).join(", ")}. Start from the template.`;
  }
  // Say so instead of ignoring it, or a typo like "Soluton" would quietly lose every solution.
  const unknown = names.find((name) => name !== "" && !COLUMNS.includes(name));
  if (unknown) return `There's no column called "${unknown}". Use the names from the template.`;
  const twice = names.find((name, i) => name !== "" && names.indexOf(name) !== i);
  if (twice) return `The column ${title(twice)} is there twice.`;

  const questions: unknown[] = [];
  const skipped: QuestionFile["skipped"] = [];
  rows.forEach((cells, i) => {
    if (i === 0 || cells.every((cell) => cell.trim() === "")) return;
    const get = (name: string) => (cells[names.indexOf(name)] ?? "").trim();
    const number = /^#?(\d{1,3})\.?$/.exec(get("number"))?.[1];
    if (!number) {
      skipped.push({ label: `Row ${i + 1}`, reason: "It needs a question number." });
      return;
    }
    const letters = LETTERS.filter((letter) => get(letter) !== "");
    const date = letters.find((letter) => DATE.test(get(letter)));
    if (date) {
      skipped.push({
        label: `#${Number(number)}`,
        reason: `Choice ${title(date)} is a date (${get(date)}). Spreadsheets do that to fractions like 1/2. Type it as math instead: $\\frac{1}{2}$.`,
      });
      return;
    }
    // No choices means students type the answer.
    if (letters.length === 0) {
      const answer = get("answer");
      const problem = DATE.test(answer)
        ? `Its answer is a date (${answer}). Spreadsheets do that to fractions like 1/2. Type $1/2$ instead.`
        : /^[a-e]$/i.test(answer) && `It has no choices, and its answer is just ${answer.toUpperCase()}.`;
      if (problem) skipped.push({ label: `#${Number(number)}`, reason: problem });
      else {
        questions.push({
          n: Number(number),
          prompt: get("question"),
          answers: answer ? [answer] : [],
          exact_form: /^(yes|y|true|x)$/i.test(get("exact form")),
          claude_solution: get("solution"),
        });
      }
      return;
    }
    questions.push({
      n: Number(number),
      prompt: get("question"),
      choices: Object.fromEntries(letters.map((letter) => [title(letter), get(letter)])),
      // Accept b, B, (B) and B.
      key_answer: get("answer").replace(/[().\s]/g, "").toUpperCase(),
      claude_solution: get("solution"), // the file format's name for any solution
    });
  });
  if (questions.length === 0 && skipped.length === 0) return "This file has no questions.";

  const test = {
    id,
    name: details.name,
    division: details.division,
    source_kind: "coach_material",
    level: details.level || null,
    year: details.year ? Number(details.year) : null,
  };
  const file = checkQuestionFile({ test, questions }, pictured);
  return typeof file === "string" ? file : { ...file, skipped: [...skipped, ...file.skipped] };
}

const title = (name: string) => name[0].toUpperCase() + name.slice(1);
