import "server-only";
import {
  ANSWER_COLUMNS,
  toCorrect,
  withLetters,
  type AnswerRow,
  type QuestionAnswer,
  type QuestionForDisplay,
} from "@/lib/question";
import { imagesForDisplay, type StoredImage } from "@/lib/question-images";
import { createClient } from "@/lib/supabase/server";
import type { Scoring, TimeScoring } from "@/lib/timed-set";

// Reads tests that have been handed in and graded. The database only gives out a correct
// answer or solution once the student's own response to that question is graded.

export type Outcome = "correct" | "wrong" | "blank";

export type QuestionResult = {
  position: number;
  /** A letter, or what they typed. */
  picked: string | null;
  outcome: Outcome;
  points: number;
  /** Missing if a coach has unverified the question since the test. */
  question: QuestionForDisplay | null;
  answer: QuestionAnswer | null;
  /** Its longer explanation, if a person has checked it. */
  steps: { lessonTitle: string | null } | null;
};

/** A question with its answer and explanation. Only comes back once they've been graded on it. */
export const GRADED_QUESTION_COLUMNS =
  `id, shared_stem, prompt, choices, images, key:question_answers(${ANSWER_COLUMNS}, solution), steps:question_steps(verified, lesson:lessons!question_steps_lesson_id_team_id_fkey(title, verified))` as const;

/** What to ask the database for about each response. toResult() turns it into the above. */
export const RESPONSE_COLUMNS = `position, answer, is_correct, points, question:questions(${GRADED_QUESTION_COLUMNS})` as const;

export type ResponseRow = {
  position: number;
  answer: string | null;
  /** This and `points` are empty until it's graded. */
  is_correct: boolean | null;
  points: number | null;
  question: (QuestionRow & {
    key: (AnswerRow & { solution: string | null }) | null;
    // The database sends a list, but there's one at most.
    steps: { verified: boolean; lesson: { title: string; verified: boolean } | null }[];
  }) | null;
};

/** A question's columns as the app shows them: no answer, so it's safe before answering. */
export const QUESTION_COLUMNS = "id, shared_stem, prompt, choices, images";

export type QuestionRow = {
  id: string;
  shared_stem: string | null;
  prompt: string;
  /** Null means they type the answer. */
  choices: string[] | null;
  images: StoredImage[];
};

export const toDisplay = (question: QuestionRow): QuestionForDisplay => ({
  id: question.id,
  sharedStem: question.shared_stem,
  prompt: question.prompt,
  choices: withLetters(question.choices),
  images: imagesForDisplay(question.images),
});

export function toResult(row: ResponseRow): QuestionResult {
  const { position, answer: picked, is_correct, points, question } = row;
  return {
    position,
    picked,
    outcome: is_correct ? "correct" : picked ? "wrong" : "blank",
    points: points ?? 0,
    question: question && toDisplay(question),
    answer: question?.key
      ? { correct: toCorrect(question.key), solution: question.key.solution }
      : null,
    steps: checkedSteps(question?.steps[0]),
  };
}

/** The questions still there: a coach can take one out after a test. */
export const questionIds = (results: QuestionResult[]) =>
  results.flatMap(({ question }) => (question ? [question.id] : []));

/** Every question on one of this student's graded tests, in order. */
export async function getResults(userId: string, attemptId: string): Promise<QuestionResult[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("attempts")
    .select(`responses(${RESPONSE_COLUMNS})`)
    .eq("id", attemptId)
    // The database only gives people their own anyway. Asking for them is a second safety net.
    .eq("user_id", userId)
    .eq("status", "submitted")
    .single()
    .overrideTypes<{ responses: ResponseRow[] }, { merge: false }>();
  if (error) throw new Error("Couldn't load the results.");

  return data.responses.sort((a, b) => a.position - b.position).map(toResult);
}

/**
 * Coaches and site admins can read unchecked lessons too. Their results screen leaves those
 * out anyway, so everyone sees the same thing after a test.
 */
function checkedSteps(
  steps?: { verified: boolean; lesson: { title: string; verified: boolean } | null },
) {
  if (!steps?.verified) return null;
  return { lessonTitle: steps.lesson?.verified ? steps.lesson.title : null };
}

export type TestKind = "mock" | "topic" | "ciphering";

/** The most one question can be worth. */
const mostPoints = (scoring: Scoring | TimeScoring) =>
  "points" in scoring ? Math.max(...scoring.points) : scoring.correct;

export type PastTest = {
  id: string;
  /** Missing if every question on it has been unverified since. */
  divisionId: string | null;
  kind: TestKind;
  /** The real test it was, or null for a random mix. */
  testName: string | null;
  /** They'd already taken this real test that season. */
  isRetake: boolean;
  /** Like "Dec 24", in the team's time zone. Other years get the year too. */
  date: string;
  score: number;
  best: number;
};

/** Tests and ciphering rounds this student finished, newest first: all of them, or the last few.
 *  Quit ones aren't included. */
export async function getPastTests(
  userId: string,
  teamId: string,
  howMany?: number,
): Promise<PastTest[]> {
  type Row = {
    id: string;
    mode: TestKind;
    is_retake: boolean;
    source: { name: string } | null;
    submitted_at: string;
    score: number;
    scoring: Scoring | TimeScoring;
    team: { time_zone: string };
    total: { count: number }[];
    sample: { question: { division_id: string } }[];
  };

  const supabase = await createClient();
  let query = supabase
    .from("attempts")
    // An attempt doesn't store its division, so that comes from one of its questions. One is
    // enough, and asking for all 30 would add up over a season of tests.
    .select(
      "id, mode, is_retake, submitted_at, score, scoring, source:sources(name), team:teams(time_zone), total:responses(count), sample:responses(question:questions!inner(division_id))",
    )
    .eq("user_id", userId)
    .eq("team_id", teamId)
    .eq("status", "submitted")
    .neq("mode", "free_practice")
    .order("submitted_at", { ascending: false })
    .limit(1, { referencedTable: "sample" });
  if (howMany) query = query.limit(howMany);
  const { data, error } = await query.overrideTypes<Row[], { merge: false }>();
  if (error) throw new Error("Couldn't load your past tests.");

  return data.map(({ id, mode, is_retake, submitted_at, score, scoring, source, team, total, sample }) => ({
    id,
    divisionId: sample[0]?.question.division_id ?? null,
    kind: mode,
    testName: source?.name ?? null,
    isRetake: is_retake,
    date: shortDate(new Date(submitted_at), team.time_zone),
    score,
    best: (total[0]?.count ?? 0) * mostPoints(scoring),
  }));
}

function shortDate(date: Date, timeZone: string) {
  const year = (day: Date) => day.toLocaleDateString("en-US", { year: "numeric", timeZone });
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: year(date) === year(new Date()) ? undefined : "numeric",
    timeZone,
  });
}

/** The leaderboard points a test paid. For a retake, that's less than its score. */
export async function getPointsPaid(userId: string, attemptId: string): Promise<number> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("points_ledger")
    .select("amount")
    .eq("attempt_id", attemptId)
    // The database only gives people their own anyway. Asking for them is a second safety net.
    .eq("user_id", userId)
    .overrideTypes<{ amount: number }[], { merge: false }>();
  if (error) throw new Error("Couldn't load your points.");
  return data.reduce((sum, { amount }) => sum + amount, 0);
}

/** How many different questions they've gotten right at least once, in tests and practice. */
export async function countSolved(userId: string, teamId: string): Promise<number> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("questions")
    .select("id, responses!inner(attempt:attempts!inner(user_id))", { count: "exact", head: true })
    .eq("team_id", teamId)
    .eq("verified", true)
    .eq("responses.is_correct", true)
    // The database only gives people their own anyway. Asking for them is a second safety net.
    .eq("responses.attempt.user_id", userId);
  if (error) throw new Error("Couldn't count the questions you've solved.");
  return count ?? 0;
}
