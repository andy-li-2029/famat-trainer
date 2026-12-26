"use server";

import { redirect } from "next/navigation";
import { requireMember } from "@/lib/account";
import { CONTESTS } from "@/lib/contests";
import { field, type FormState } from "@/lib/form-state";
import { NO_FOLDER } from "@/lib/folder-names";
import { UNLIMITED } from "@/lib/practice-lengths";
import { LEVELS } from "@/lib/practice-levels";
import { LOCKED, type PracticeResult } from "@/lib/practice-results";
import type { ChoiceLetter } from "@/lib/question";
import { isId } from "@/lib/question-bank";
import { createClient } from "@/lib/supabase/server";

/** Starts a practice set. If they had one going, the database ends it. */
export async function startPractice(_: FormState, form: FormData): Promise<FormState> {
  const { team } = await requireMember();
  const divisionId = field(form, "division");
  const level = LEVELS.find(({ id }) => id === field(form, "level")) ?? LEVELS[0];
  const onlyMissed = field(form, "missed") === "on";
  const topicId = field(form, "topic");
  const sourceId = field(form, "source");
  const length = field(form, "length");
  // The form remembers its dropdowns by itself. These go back so the rest stays filled in.
  const refill = { level: level.id, onlyMissed };
  if (!divisionId) return { ...refill, error: "Pick a division." };
  const onlySaved = field(form, "saved") === "on";
  // Null means every saved question. The list of folders only shows if they have some.
  const savedIn = form.has("picked_folders")
    ? form.getAll("folder").filter((id) => typeof id === "string" && (id === NO_FOLDER || isId(id)))
    : null;
  if (onlySaved && savedIn?.length === 0) {
    return { ...refill, error: "Pick at least one folder, or turn off “Only ones I saved.”" };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_practice", {
    target_team_id: team.id,
    target_template_id: field(form, "format"),
    filters: {
      division_id: divisionId,
      topic_id: isId(topicId) ? topicId : null,
      source_id: isId(sourceId) ? sourceId : null,
      contest: CONTESTS.find(({ id }) => id === field(form, "contest"))?.id ?? null,
      lowest_number: level.lowest,
      highest_number: level.highest,
      only_missed: onlyMissed,
      only_saved: onlySaved,
      weak_topics: field(form, "weak") === "on",
      saved_in: savedIn,
    },
    // Anything that isn't a whole number falls back to the format's own length.
    wanted_count: /^\d{1,3}$/.test(length) ? Number(length) : null,
    endless: length === UNLIMITED,
    easy_first: field(form, "order") === "easy_first",
  });
  if (error?.message.includes("no_questions")) {
    return {
      ...refill,
      error: onlySaved
        ? "None of your saved questions match. Change a filter, pick more folders, or turn off “Only ones I saved.”"
        : onlyMissed
        ? "You don't have any missed questions here. Change a filter, or turn off “Only ones I missed.”"
        : "No questions match all of those filters. Try changing one.",
    };
  }
  if (error?.message.includes("test_in_progress")) return { ...refill, error: LOCKED };
  if (error) return { ...refill, error: "Something went wrong. Please try again." };
  redirect(`/practice/${data}?q=1`);
}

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
