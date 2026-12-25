import "server-only";
import { CHOICE_LETTERS, type ChoiceLetter, type QuestionAnswer, type QuestionForDisplay } from "@/lib/question";
import { imagesForDisplay, type StoredImage } from "@/lib/question-images";
import { createClient } from "@/lib/supabase/server";
import type { Scoring } from "@/lib/timed-set";

// Reads tests that have been handed in and graded. The database only gives out a correct
// answer or solution once the student's own response to that question is graded.

export type Outcome = "correct" | "wrong" | "blank";

export type QuestionResult = {
  position: number;
  picked: ChoiceLetter | null;
  outcome: Outcome;
  points: number;
  /** Missing if a coach has unverified the question since the test. */
  question: QuestionForDisplay | null;
  answer: QuestionAnswer | null;
  /** Its longer explanation, if a person has checked it. */
  steps: { lessonTitle: string | null } | null;
};

/** What to ask the database for about each response. toResult() turns it into the above. */
export const RESPONSE_COLUMNS =
  "position, answer, is_correct, points, question:questions(id, shared_stem, prompt, choices, images, key:question_answers(correct_choice, solution), steps:question_steps(verified, lesson:lessons!question_steps_lesson_id_team_id_fkey(title, verified)))";

export type ResponseRow = {
  position: number;
  answer: ChoiceLetter | null;
  /** This and `points` are empty until it's graded. */
  is_correct: boolean | null;
  points: number | null;
  question: {
    id: string;
    shared_stem: string | null;
    prompt: string;
    choices: string[];
    images: StoredImage[];
    key: { correct_choice: ChoiceLetter; solution: string | null } | null;
    // The database sends a list, but there's one at most.
    steps: { verified: boolean; lesson: { title: string; verified: boolean } | null }[];
  } | null;
};

export function toResult(row: ResponseRow): QuestionResult {
  const { position, answer: picked, is_correct, points, question } = row;
  return {
    position,
    picked,
    outcome: is_correct ? "correct" : picked ? "wrong" : "blank",
    points: points ?? 0,
    question: question && {
      id: question.id,
      sharedStem: question.shared_stem,
      prompt: question.prompt,
      choices: question.choices.map((text, i) => ({ letter: CHOICE_LETTERS[i], text })),
      images: imagesForDisplay(question.images),
    },
    answer: question?.key
      ? { correct: question.key.correct_choice, solution: question.key.solution }
      : null,
    steps: checkedSteps(question?.steps[0]),
  };
}

/** Every question on one of this student's graded tests, in order. */
export async function getResults(userId: string, attemptId: string): Promise<QuestionResult[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("attempts")
    .select(`responses(${RESPONSE_COLUMNS})`)
    .eq("id", attemptId)
    // Coaches can read their whole team's attempts, so always ask for this person's own.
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

export type RecentTest = {
  id: string;
  /** Missing if every question on it has been unverified since. */
  divisionId: string | null;
  /** A topic test (one topic) rather than a mock test. */
  isTopic: boolean;
  /** Like "Dec 24", in the team's time zone. */
  date: string;
  score: number;
  best: number;
};

/** The last few tests this student handed in, newest first. Quit tests aren't included. */
export async function getRecentTests(userId: string, teamId: string): Promise<RecentTest[]> {
  type Row = {
    id: string;
    mode: string;
    submitted_at: string;
    score: number;
    scoring: Scoring;
    team: { time_zone: string };
    responses: { question: { division_id: string } | null }[];
  };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("attempts")
    // An attempt doesn't store its division, so that comes from its questions.
    .select(
      "id, mode, submitted_at, score, scoring, team:teams(time_zone), responses(question:questions(division_id))",
    )
    .eq("user_id", userId)
    .eq("team_id", teamId)
    .eq("status", "submitted")
    .not("deadline_at", "is", null)
    .order("submitted_at", { ascending: false })
    .limit(5)
    .overrideTypes<Row[], { merge: false }>();
  if (error) throw new Error("Couldn't load your recent tests.");

  return data.map(({ id, mode, submitted_at, score, scoring, team, responses }) => ({
    id,
    divisionId: responses.find((r) => r.question)?.question?.division_id ?? null,
    isTopic: mode === "topic",
    date: new Date(submitted_at).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: team.time_zone,
    }),
    score,
    best: responses.length * scoring.correct,
  }));
}
