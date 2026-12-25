"use server";

import { redirect } from "next/navigation";
import { requireMember } from "@/lib/account";
import { field, type FormState } from "@/lib/form-state";
import { LEVELS } from "@/lib/practice-levels";
import type { ChoiceLetter } from "@/lib/question";
import { createClient } from "@/lib/supabase/server";

/** Starts a practice set. If they had one going, the database ends it. */
export async function startPractice(_: FormState, form: FormData): Promise<FormState> {
  const { team } = await requireMember();
  const divisionId = field(form, "division");
  const level = LEVELS.find(({ id }) => id === field(form, "level")) ?? LEVELS[0];
  const onlyMissed = field(form, "missed") === "on";
  const refill = { divisionId, level: level.id, onlyMissed };
  if (!divisionId) return { ...refill, error: "Pick a division." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_practice", {
    target_team_id: team.id,
    target_template_id: field(form, "format"),
    target_division_id: divisionId,
    lowest_number: level.lowest,
    highest_number: level.highest,
    only_missed: onlyMissed,
  });
  if (error?.message.includes("no_questions")) {
    return {
      ...refill,
      error: onlyMissed
        ? "You don't have any missed questions here. Try another level, or turn off “Only ones I missed.”"
        : "There aren't any questions like that yet. Try another level.",
    };
  }
  if (error?.message.includes("test_in_progress")) return { ...refill, error: LOCKED };
  if (error) return { ...refill, error: "Something went wrong. Please try again." };
  redirect(`/practice/${data}?q=1`);
}

const LOCKED = "Practice is locked until you finish your test.";

export type PracticeResult = { error?: string };

/** Grades one question. No answer means "show me", which counts as a miss. */
export async function checkAnswer(
  id: string,
  position: number,
  answer: ChoiceLetter | null,
): Promise<PracticeResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("check_answer", {
    target_attempt_id: id,
    target_position: position,
    new_answer: answer,
  });
  if (error?.message.includes("test_in_progress")) return { error: LOCKED };
  if (error?.message.includes("not_found")) {
    // They started another set, or ended this one, on a different tab or device.
    return { error: "This practice set has ended. Go to Practice to start another." };
  }
  if (error) return { error: "Something went wrong. Please try again." };
  return {};
}

/** Ends a set early. Questions they didn't get to don't count. */
export async function finishPractice(id: string): Promise<PracticeResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("finish_practice", { target_attempt_id: id });
  return error ? { error: "Something went wrong. Please try again." } : {};
}
