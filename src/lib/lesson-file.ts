// Reads a lesson file: lessons, and questions worked step by step. Like question-file.ts, it
// never touches the database and never trusts the file: every value is checked.
//
// The shape, with a made-up lesson:
//   {
//     "lessons": [
//       { "id": "counting", "title": "Counting", "big_idea": "Go one at a time.",
//         "why_it_works": "", "how_to_use_it": "", "worked_example": "", "watch_out_for": "",
//         "try_one": "Count to $3$.", "try_one_answer": "$1, 2, 3$",
//         "drawings": [{ "svg": "<svg ...>", "alt": "Three dots", "caption": "" }] }
//     ],
//     "steps": [
//       { "question": "2099EXAMPLE-1", "lesson": "counting", "extra_lesson": null,
//         "steps": "1. Count.", "easy_mistake": "Skipping a number." }
//     ]
//   }
// `question` is the test's id and the question number, from the file it was uploaded in.

/** Room for about 100 lessons, and small enough for a Server Action. */
export const MAX_LESSON_FILE_BYTES = 500_000;
const MAX_ITEMS = 500;
const MAX_DRAWING_LENGTH = 50_000;

/** Drawings side by side in a long lesson each have a title, and share the last one's caption. */
export type Drawing = { svg: string; alt: string; caption: string | null; title?: string | null };

/** The written parts of a lesson, named like the columns in the database. */
export type LessonText = {
  title: string;
  big_idea: string;
  why_it_works: string | null;
  how_to_use_it: string | null;
  worked_example: string | null;
  watch_out_for: string | null;
  try_one: string | null;
  try_one_answer: string | null;
  drawings: Drawing[];
};

export type FileLesson = LessonText & { key: string };

export type FileSteps = {
  /** The question's permanent name, such as "2099EXAMPLE-1". */
  question: string;
  lesson: string;
  extraLesson: string | null;
  steps: string;
  easyMistake: string | null;
};

export type Skipped = { label: string; reason: string };

export type LessonFile = { lessons: FileLesson[]; steps: FileSteps[]; skipped: Skipped[] };

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Text with something in it, or null. */
const text = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : null;

/** Permanent names stay plain. They allow "&" because question-file.ts does in a test's id. */
const key = (value: unknown) =>
  typeof value === "string" && /^[A-Za-z0-9_&-]{1,80}$/.test(value) ? value : null;

/** Returns what's in the file, or a sentence saying why the whole file can't be used. */
export function readLessonFile(contents: string): LessonFile | string {
  let file: unknown;
  try {
    file = JSON.parse(contents);
  } catch {
    return "This isn't a JSON file, or it's damaged.";
  }
  if (!isObject(file) || !Array.isArray(file.lessons) || !Array.isArray(file.steps)) {
    return 'This file needs a "lessons" list and a "steps" list.';
  }
  if (file.lessons.length + file.steps.length === 0) return "This file is empty.";
  if (file.lessons.length > MAX_ITEMS || file.steps.length > MAX_ITEMS) {
    return `This file is too long. Use at most ${MAX_ITEMS} lessons and ${MAX_ITEMS} questions.`;
  }

  const skipped: Skipped[] = [];
  /** Reads a list, leaving out bad items and ones whose name was already used. */
  function readAll<T>(
    items: unknown[],
    nameKey: string,
    word: string,
    read: (name: string, raw: Json) => T | string,
  ) {
    const good: T[] = [];
    const seen = new Set<string>();
    items.forEach((raw, i) => {
      const name = isObject(raw) ? key(raw[nameKey]) : null;
      if (!isObject(raw) || !name) {
        skipped.push({
          label: `${word} ${i + 1} in the file`,
          reason: `Its "${nameKey}" is missing, or has something besides letters, numbers, - and _.`,
        });
        return;
      }
      const item = seen.has(name) ? "It's in the file twice." : read(name, raw);
      seen.add(name);
      if (typeof item === "string") skipped.push({ label: name, reason: item });
      else good.push(item);
    });
    return good;
  }

  return {
    lessons: readAll(file.lessons, "id", "Lesson", readLesson),
    steps: readAll(file.steps, "question", "Question", readSteps),
    skipped,
  };
}

function readLesson(name: string, raw: Json): FileLesson | string {
  const title = text(raw.title);
  if (!title) return "It has no title.";
  const big_idea = text(raw.big_idea);
  if (!big_idea) return "It has no big idea.";
  const try_one = text(raw.try_one);
  const try_one_answer = text(raw.try_one_answer);
  if (try_one_answer && !try_one) return "It has an answer to try, but no problem.";
  const drawings = readDrawings(raw.drawings ?? []);
  if (typeof drawings === "string") return drawings;
  return {
    key: name,
    title,
    big_idea,
    why_it_works: text(raw.why_it_works),
    how_to_use_it: text(raw.how_to_use_it),
    worked_example: text(raw.worked_example),
    watch_out_for: text(raw.watch_out_for),
    try_one,
    try_one_answer,
    drawings,
  };
}

function readDrawings(raw: unknown): Drawing[] | string {
  if (!Array.isArray(raw)) return "Its drawings aren't a list.";
  const drawings: Drawing[] = [];
  for (const item of raw) {
    const svg = isObject(item) ? text(item.svg) : null;
    if (!isObject(item) || !svg?.startsWith("<svg") || !svg.endsWith("</svg>")) {
      return "One of its drawings isn't an SVG.";
    }
    if (svg.length > MAX_DRAWING_LENGTH) return "One of its drawings is too big.";
    const alt = text(item.alt);
    if (!alt) return "One of its drawings has no description for screen readers.";
    drawings.push({ svg, alt, caption: text(item.caption) });
  }
  return drawings;
}

function readSteps(name: string, raw: Json): FileSteps | string {
  const steps = text(raw.steps);
  if (!steps) return "It has no steps.";
  const lesson = key(raw.lesson);
  if (!lesson) return "It doesn't say which lesson it uses.";
  const extraLesson = raw.extra_lesson == null ? null : key(raw.extra_lesson);
  if (raw.extra_lesson != null && !extraLesson) return "Its second lesson has a bad name.";
  if (extraLesson === lesson) return "Its two lessons are the same.";
  return { question: name, lesson, extraLesson, steps, easyMistake: text(raw.easy_mistake) };
}
