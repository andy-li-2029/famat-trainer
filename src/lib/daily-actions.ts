"use server";

import { requireMember } from "@/lib/account";
import { LOCKED, type PracticeResult } from "@/lib/practice-results";
import type { ChoiceLetter } from "@/lib/question";
import { createClient } from "@/lib/supabase/server";

/** Grades today's problem. `questionId` is the one on their screen, in case the day has ended. */
export async function answerDailyProblem(
  questionId: string,
  answer: ChoiceLetter | null,
): Promise<PracticeResult> {
  const { team } = await requireMember();
  const supabase = await createClient();
  const { error } = await supabase.rpc("answer_daily_problem", {
    target_team_id: team.id,
    target_question_id: questionId,
    new_answer: answer,
  });
  if (error?.message.includes("test_in_progress")) return { error: LOCKED };
  if (error?.message.includes("daily_problem_changed")) {
    return { error: "This problem just ended, so your answer didn't count. Reload the page for the new one." };
  }
  if (error) return { error: "Something went wrong. Please try again." };
  return {};
}
