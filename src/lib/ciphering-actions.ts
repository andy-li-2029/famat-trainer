"use server";

import { redirect } from "next/navigation";
import { requireMember } from "@/lib/account";
import { field, type FormState } from "@/lib/form-state";
import { createClient } from "@/lib/supabase/server";

/** Starts a ciphering round, or goes back to the one they already have going. No clock yet. */
export async function startRound(_: FormState, form: FormData): Promise<FormState> {
  const { team } = await requireMember();
  const divisionId = field(form, "division");
  if (!divisionId) return { error: "Pick a division." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_ciphering", {
    target_team_id: team.id,
    target_template_id: field(form, "format"),
    target_division_id: divisionId,
  });
  if (error?.message.includes("not_enough_questions")) {
    return { error: "That division doesn't have enough ciphering questions yet.", divisionId };
  }
  if (error?.message.includes("test_in_progress")) {
    return { error: "Finish your test first.", divisionId };
  }
  if (error) return { error: "Something went wrong. Please try again.", divisionId };
  redirect(`/tests/ciphering/${data}`);
}
