import "server-only";
import { CHOICE_LETTERS, type ChoiceLetter, type QuestionForDisplay } from "@/lib/question";
import { imagesForDisplay, type StoredImage } from "@/lib/question-images";
import { createClient } from "@/lib/supabase/server";

// Reads questions for the question bank pages. Those pages are for coaches and site admins:
// call requireEditor() first and pass in that person's team. The database's rules (RLS)
// check again, so a student who got here would only find verified questions.

/** A question the way coaches see it, answer included. Never send this to a student. */
export type BankQuestion = {
  id: string;
  /** Which question it is on the test, such as "#12". */
  source_detail: string | null;
  difficulty: number | null;
  shared_stem: string | null;
  prompt: string;
  choices: string[];
  images: StoredImage[];
  verified: boolean;
  source: { id: string; name: string };
  division: { id: string; name: string };
  /** Missing if an upload stopped partway. */
  answer: { correct_choice: ChoiceLetter; solution: string | null } | null;
  /** Its longer explanation. The database sends a list, but there's one at most. */
  steps: { verified: boolean; lesson: { title: string; verified: boolean } }[];
};

const COLUMNS = `id, source_detail, difficulty, shared_stem, prompt, choices, images, verified,
  source:sources(id, name), division:divisions(id, name),
  answer:question_answers(correct_choice, solution),
  steps:question_steps(verified, lesson:lessons!question_steps_lesson_id_team_id_fkey(title, verified))`;

// Typed answers come later (task 2.12), and these pages can't show them yet.
const TYPE = "multiple_choice";

/** Lists stop here when no test is picked, to keep the page light. */
const LIST_LIMIT = 40;
/** More than any one test has. */
const TEST_LIMIT = 200;

export const isId = (value: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

/** Test by test, in the order on the paper: #2 before #10, which plain sorting gets wrong. */
const inTestOrder = (a: BankQuestion, b: BankQuestion) =>
  a.source.name.localeCompare(b.source.name, "en", { numeric: true }) ||
  (a.source_detail ?? "").localeCompare(b.source_detail ?? "", "en", { numeric: true });

export type TestCount = { id: string; name: string; total: number; unchecked: number };

/** Every test the team has, with how many of its questions still need checking. */
export async function getTests(teamId: string): Promise<TestCount[]> {
  type Row = { id: string; name: string; total: Count; unchecked: Count };
  type Count = { count: number }[];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sources")
    .select("id, name, total:questions(count), unchecked:questions(count)")
    .eq("team_id", teamId)
    .eq("total.question_type", TYPE)
    .eq("unchecked.question_type", TYPE)
    .eq("unchecked.verified", false)
    .overrideTypes<Row[], { merge: false }>();
  if (error) throw new Error("Couldn't load the tests.");
  return data
    .map(({ id, name, total, unchecked }) => ({
      id,
      name,
      total: total[0]?.count ?? 0,
      unchecked: unchecked[0]?.count ?? 0,
    }))
    .filter((test) => test.total > 0)
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
}

export type BankFilters = {
  /** Words to look for in the question. */
  words?: string;
  divisionId?: string;
  sourceId?: string;
  verified?: boolean;
};

/** Finds questions. `count` is how many match, which can be more than the ones returned. */
export async function findQuestions(teamId: string, filters: BankFilters) {
  const { words, divisionId, sourceId, verified } = filters;
  // Someone typed the web address by hand. Nothing can match.
  if ([divisionId, sourceId].some((id) => id && !isId(id))) return { questions: [], count: 0 };

  const supabase = await createClient();
  let query = supabase
    .from("questions")
    .select(COLUMNS, { count: "exact" })
    .eq("team_id", teamId)
    .eq("question_type", TYPE);
  if (divisionId) query = query.eq("division_id", divisionId);
  if (sourceId) query = query.eq("source_id", sourceId);
  if (verified !== undefined) query = query.eq("verified", verified);
  // % and _ mean "anything" in a database search, and \ switches that off. LaTeX is full of
  // them, so mark each one as an ordinary character.
  if (words) query = query.ilike("prompt", `%${words.replace(/[\\%_]/g, "\\$&")}%`);

  const { data, count, error } = await query
    .order("created_at", { ascending: false })
    .order("id")
    .limit(sourceId ? TEST_LIMIT : LIST_LIMIT)
    .overrideTypes<BankQuestion[], { merge: false }>();
  if (error) throw new Error("Couldn't load the questions.");
  return { questions: data.sort(inTestOrder), count: count ?? data.length };
}

/** One question, or null if it isn't there. */
export async function getQuestion(teamId: string, id: string): Promise<BankQuestion | null> {
  if (!isId(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("questions")
    .select(COLUMNS)
    .eq("team_id", teamId)
    .eq("question_type", TYPE)
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<BankQuestion, { merge: false }>();
  if (error) throw new Error("Couldn't load the question.");
  return data;
}

/** The same question in the shape QuestionView draws. */
export function forDisplay(question: BankQuestion): {
  question: QuestionForDisplay;
  answer?: { correct: ChoiceLetter; solution: string | null };
} {
  const { id, shared_stem, prompt, choices, images, answer } = question;
  return {
    question: {
      id,
      sharedStem: shared_stem,
      prompt,
      choices: choices.map((text, i) => ({ letter: CHOICE_LETTERS[i], text })),
      images: imagesForDisplay(images),
    },
    answer: answer ? { correct: answer.correct_choice, solution: answer.solution } : undefined,
  };
}

/** What the "Teach me this" button needs, or null if the question has no lesson. */
export function teachMe({ id, steps: [steps] }: BankQuestion) {
  if (!steps) return null;
  return {
    href: `/learn/${id}`,
    lessonTitle: steps.lesson.title,
    note: steps.verified && steps.lesson.verified ? undefined : "Not checked yet",
  };
}
