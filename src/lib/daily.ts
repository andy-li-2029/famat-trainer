import "server-only";
import { getPractice } from "@/lib/practice";
import type { Program } from "@/lib/programs";
import { QUESTION_COLUMNS, toDisplay, type QuestionRow } from "@/lib/results";
import { createClient } from "@/lib/supabase/server";

// The daily problem (task 2.11). The database picks it and keeps the rules (one try, gone at
// midnight): see supabase/migrations/20261226000500_daily_problem.sql.

export type DailyProblem = {
  questionId: string;
  /** Null until they've answered. */
  done: { attemptId: string; isCorrect: boolean } | null;
};

/** Today's problem for the signed-in person, or null if their division or level doesn't have one. */
export async function getDailyProblem(teamId: string, program: Program = "famat"): Promise<DailyProblem | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("my_daily_problem", { target_team_id: teamId, wanted_program: program })
    .maybeSingle<{ question_id: string; attempt_id: string | null; is_correct: boolean | null }>();
  if (error) throw new Error("Couldn't load the daily problem.");
  if (!data) return null;
  return {
    questionId: data.question_id,
    done: data.attempt_id
      ? { attemptId: data.attempt_id, isCorrect: data.is_correct ?? false }
      : null,
  };
}

export type DailyCount = {
  /** How many they've ever gotten right. */
  solved: number;
  /** This week, Monday first: right, tried it, or nothing (null). */
  week: (boolean | null)[];
};

/** The signed-in person's own daily problems. Teammates only ever see how many were right. */
export async function getDailyCount(teamId: string, program: Program = "famat"): Promise<DailyCount> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("my_daily_count", { target_team_id: teamId, wanted_program: program })
    .single<DailyCount>();
  if (error) throw new Error("Couldn't load the daily problem.");
  return data;
}

/** The question itself, without its answer. */
export async function getDailyQuestion(id: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("questions")
    .select(QUESTION_COLUMNS)
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<QuestionRow, { merge: false }>();
  if (error) throw new Error("Couldn't load the daily problem.");
  return data && toDisplay(data);
}

/** How they did, with the answer and solution. It's saved as a one-question practice set. */
export async function getDailyResult(userId: string, attemptId: string) {
  return (await getPractice(userId, attemptId))?.questions[0] ?? null;
}
