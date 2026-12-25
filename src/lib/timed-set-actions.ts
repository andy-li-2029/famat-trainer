"use server";

import { redirect } from "next/navigation";
import { requireMember } from "@/lib/account";
import { field, type FormState } from "@/lib/form-state";
import { createClient } from "@/lib/supabase/server";

/**
 * Starts a mock test or a topic test, or goes back to the one they already have going.
 * Topic tests send a "topic" too; the database refuses a topic test without one.
 */
export async function startMock(_: FormState, form: FormData): Promise<FormState> {
  const { team } = await requireMember();
  const divisionId = field(form, "division");
  if (!divisionId) return { error: "Pick a division." };
  const topicId = field(form, "topic") || null;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_set", {
    target_team_id: team.id,
    target_template_id: field(form, "format"),
    target_division_id: divisionId,
    target_topic_id: topicId,
  });
  if (error?.message.includes("topic_required")) {
    return { error: "Pick a topic.", divisionId };
  }
  if (error?.message.includes("not_enough_questions")) {
    const what = topicId ? "That topic" : "That division";
    return { error: `${what} doesn't have enough questions yet.`, divisionId };
  }
  if (error) return { error: "Something went wrong. Please try again.", divisionId };
  redirect(`/tests/${data}`);
}
