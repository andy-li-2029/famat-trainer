import "server-only";
import type { DivisionChoice } from "@/lib/account";
import { getDivisions } from "@/lib/account";
import { withLetters, type ChoiceLetter, type QuestionForDisplay } from "@/lib/question";
import { isId } from "@/lib/question-bank";
import { imagesForDisplay, type StoredImage } from "@/lib/question-images";
import type { Program } from "@/lib/programs";
import { createClient } from "@/lib/supabase/server";

// Reads timed sets (mock tests) for the student taking them. Everything that changes one goes
// through the database functions start_set, save_answer, submit_set and quit_set.

/** Points for one question. "Blank" is one the student never answered. */
export type Scoring = { correct: number; wrong: number; blank: number };

/** Ciphering: a right answer is worth points[0] in the first `seconds_each`, then points[1]... */
export type TimeScoring = { points: number[]; seconds_each: number; warning_seconds?: number };

export type TestFormat = {
  id: string;
  name: string;
  question_count: number;
  time_limit_seconds: number;
  scoring: Scoring;
  /** The fewest questions a real past test can have and still be offered. Null means none are. */
  real_test_minimum: number | null;
};

/** The mock tests this team can take. */
export const getMockFormats = () => getFormats("mock");

/** The topic tests this team can take (task 1.13). */
export const getTopicFormats = () => getFormats("topic");

/** The AMC tests this team can take. Always real ones, never a random mix. */
export const getAmcFormats = () => getFormats("mock", "amc");

async function getFormats(mode: "mock" | "topic", program: Program = "famat"): Promise<TestFormat[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("set_templates")
    .select("id, name, question_count, time_limit_seconds, scoring, real_test_minimum")
    .eq("mode", mode)
    .eq("program", program)
    .eq("is_active", true)
    .not("question_count", "is", null)
    .not("time_limit_seconds", "is", null)
    .order("sort_order")
    .order("name")
    .overrideTypes<TestFormat[], { merge: false }>();
  if (error) throw new Error("Couldn't load the tests.");
  return data;
}

export type ReadyDivision = DivisionChoice & { ready: number };

/**
 * Every division of one contest, with how many questions students can get in it. For ciphering,
 * only the divisions that have any.
 */
export async function getReadyDivisions(
  teamId: string,
  kind: "tests" | "ciphering" = "tests",
  program: Program = "famat",
): Promise<ReadyDivision[]> {
  const supabase = await createClient();
  let questions = supabase
    .from("divisions")
    .select("id, ready:questions(count)")
    // Coaches can see unverified questions too, so leave those out here.
    .eq("ready.team_id", teamId)
    .eq("ready.verified", true)
    .eq("ready.question_type", kind === "tests" ? "multiple_choice" : "free_response");
  if (kind === "ciphering") {
    // Question 0 isn't scored, so rounds leave it out.
    questions = questions.or("source_detail.is.null,source_detail.neq.#0", {
      referencedTable: "ready",
    });
  }
  const [divisions, counts] = await Promise.all([
    getDivisions(program),
    questions.overrideTypes<{ id: string; ready: { count: number }[] }[], { merge: false }>(),
  ]);
  if (counts.error) throw new Error("Couldn't count the questions.");
  const ready = new Map(counts.data.map((row) => [row.id, row.ready[0]?.count ?? 0]));
  const all = divisions.map((division) => ({ ...division, ready: ready.get(division.id) ?? 0 }));
  // Some divisions never do ciphering, so "None yet" would be wrong for them. Leave them out.
  return kind === "ciphering" ? all.filter((division) => division.ready > 0) : all;
}

/** One topic in one division, with how many questions students can get in it. */
export type TopicChoice = { id: string; name: string; divisionId: string; ready: number };

/**
 * Every topic this team can see, per division, with its question count. The counting
 * happens in the database (topic_question_counts), so this stays one small request.
 */
export async function getTopicChoices(teamId: string): Promise<TopicChoice[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("topic_question_counts", { target_team_id: teamId });
  if (error) throw new Error("Couldn't count the topics.");
  // We have no generated database types, so this says what the function returns.
  const rows = (data ?? []) as {
    division_id: string;
    topic_id: string;
    topic_name: string;
    ready: number;
  }[];
  return rows.map((row) => ({
    id: row.topic_id,
    name: row.topic_name,
    divisionId: row.division_id,
    ready: row.ready,
  }));
}

/** Whole seconds until the deadline. Zero once it has passed. */
const secondsUntil = (deadline: string) =>
  Math.max(0, Math.ceil((Date.parse(deadline) - Date.now()) / 1000));

/**
 * Grades a set whose time ran out while the student was away, and returns the score. Safe to
 * call twice.
 */
async function gradeExpired(id: string): Promise<number> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("submit_set", { target_attempt_id: id });
  if (error) throw new Error("Couldn't grade the test.");
  return data;
}

/** The set this student has going, if any. `timeRanOut` means it was just graded instead. */
export async function getUnfinished(userId: string, teamId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("attempts")
    .select("id, deadline_at")
    // The database only gives people their own anyway. Asking for them is a second safety net.
    .eq("user_id", userId)
    .eq("team_id", teamId)
    .eq("status", "in_progress")
    .not("deadline_at", "is", null)
    .maybeSingle()
    .overrideTypes<{ id: string; deadline_at: string }, { merge: false }>();
  if (error) throw new Error("Couldn't check for an unfinished test.");
  if (!data) return null;
  const secondsLeft = secondsUntil(data.deadline_at);
  if (secondsLeft === 0) await gradeExpired(data.id);
  return { id: data.id, secondsLeft, timeRanOut: secondsLeft === 0 };
}

/** How long is left, straight from the server. Null if it isn't this student's. */
export async function getClock(userId: string, id: string) {
  if (!isId(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("attempts")
    .select("status, deadline_at")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle()
    .overrideTypes<{ status: string; deadline_at: string | null }, { merge: false }>();
  if (error) throw new Error("Couldn't check the time.");
  if (!data?.deadline_at) return null;
  return { over: data.status !== "in_progress", secondsLeft: secondsUntil(data.deadline_at) };
}

export type TestQuestion = {
  position: number;
  answer: ChoiceLetter | null;
  /** Missing if a coach unverified it during the test. */
  question: QuestionForDisplay | null;
};

export type TimedSet =
  | {
      status: "submitted";
      score: number;
      best: number;
      /** The real test it was, or null for a random mix. */
      testName: string | null;
      isRetake: boolean;
    }
  | { status: "quit" }
  | { status: "in_progress"; secondsLeft: number; questions: TestQuestion[] };

/** One of this student's own timed sets, or null if there's no such thing. */
export async function getTimedSet(userId: string, id: string): Promise<TimedSet | null> {
  type Row = {
    status: TimedSet["status"];
    deadline_at: string | null;
    score: number | null;
    scoring: Scoring;
    is_retake: boolean;
    source: { name: string } | null;
    responses: {
      position: number;
      answer: ChoiceLetter | null;
      question: {
        id: string;
        shared_stem: string | null;
        prompt: string;
        choices: string[];
        images: StoredImage[];
      } | null;
    }[];
  };

  if (!isId(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("attempts")
    .select(
      "status, deadline_at, score, scoring, is_retake, source:sources(name), responses(position, answer, question:questions(id, shared_stem, prompt, choices, images))",
    )
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle()
    .overrideTypes<Row, { merge: false }>();
  if (error) throw new Error("Couldn't load the test.");
  if (!data?.deadline_at) return null;

  if (data.status === "quit") return { status: "quit" };
  const best = data.responses.length * data.scoring.correct;
  const done = { status: "submitted", best, testName: data.source?.name ?? null, isRetake: data.is_retake } as const;
  if (data.status === "submitted") return { ...done, score: data.score ?? 0 };

  const secondsLeft = secondsUntil(data.deadline_at);
  if (secondsLeft === 0) {
    // Don't read the set again to get the score. Asking the same thing twice while drawing
    // one page gives back the first answer, so it would still look unfinished.
    return { ...done, score: await gradeExpired(id) };
  }
  return {
    status: "in_progress",
    secondsLeft,
    questions: data.responses
      .sort((a, b) => a.position - b.position)
      .map(({ position, answer, question }) => ({
        position,
        answer,
        question: question && {
          id: question.id,
          sharedStem: question.shared_stem,
          prompt: question.prompt,
          choices: withLetters(question.choices),
          images: imagesForDisplay(question.images),
        },
      })),
  };
}
