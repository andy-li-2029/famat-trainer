"use server";

import { redirect } from "next/navigation";
import { requireMember } from "@/lib/account";
import { field, type FormState } from "@/lib/form-state";
import { isId } from "@/lib/question-bank";
import { createClient } from "@/lib/supabase/server";

/**
 * Starts a mock test, a topic test or a ciphering round, or goes back to the one they already have
 * going. With a "source" it's that real past test. Otherwise it's a random mix, and a topic test
 * needs a "topic". The database checks that everything fits together.
 */
export async function startTest(_: FormState, form: FormData): Promise<FormState> {
  const { team } = await requireMember();
  const divisionId = field(form, "division");
  if (!divisionId) return { error: "Pick a division or level." };
  const isCiphering = field(form, "mode") === "ciphering";
  const isReal = field(form, "from") === "real";
  const sourceId = isReal ? field(form, "source") : "";
  // Without this, a real test with nothing picked would start a random one.
  if (isReal && !isId(sourceId)) return { error: "Pick a test." };
  const topicId = field(form, "topic");

  const choices = {
    target_team_id: team.id,
    target_template_id: field(form, "format"),
    target_division_id: divisionId,
    target_source_id: sourceId || null,
  };
  const supabase = await createClient();
  const { data, error } = isCiphering
    ? await supabase.rpc("start_ciphering", choices)
    : await supabase.rpc("start_set", { ...choices, target_topic_id: isId(topicId) ? topicId : null });

  if (error?.message.includes("topic_required")) return { error: "Pick a topic." };
  if (error?.message.includes("test_in_progress")) return { error: "Finish your test first." };
  if (error?.message.includes("test_not_found")) return { error: "That test isn't here anymore. Pick another." };
  if (error?.message.includes("not_enough_questions")) {
    const what = isReal ? "That test" : topicId ? "That topic" : "That division";
    return { error: `${what} doesn't have enough questions yet.` };
  }
  if (error) return { error: "Something went wrong. Please try again." };
  redirect(isCiphering ? `/tests/ciphering/${data}` : `/tests/${data}`);
}
