"use server";

// Server Actions for the setup page and the profile on the Me page. The database's rules
// (RLS) let people change only their own row; the checks here are for clear messages.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAccount, getDivisions, requireMember } from "@/lib/account";
import { cleanName, nameProblem } from "@/lib/display-name";
import { field, type FormState } from "@/lib/form-state";
import { createClient } from "@/lib/supabase/server";

const TRY_AGAIN = "Something went wrong. Please try again.";

/** Checks and saves the two profile fields. Returns what to tell the person if it can't. */
async function saveProfile(
  userId: string,
  name: string,
  divisionId: string,
  /** Leave out to keep the one they have. Null makes it follow their division. */
  amcLevelId?: string | null,
) {
  const problem = nameProblem(name);
  if (problem) return problem;
  const divisions = await getDivisions();
  if (!divisions.some((division) => division.id === divisionId)) return "Pick your division.";
  if (amcLevelId && !(await getDivisions("amc")).some(({ id }) => id === amcLevelId)) {
    return "Pick an AMC level.";
  }

  const supabase = await createClient();
  const values = {
    display_name: name,
    division_id: divisionId,
    ...(amcLevelId !== undefined && { amc_division_id: amcLevelId }),
  };
  // Change the row if there is one, otherwise add it. Supabase's one-step "upsert" would
  // also write the id, which people aren't allowed to change.
  const updated = await supabase.from("profiles").update(values).eq("id", userId).select("id");
  if (updated.error) return TRY_AGAIN;
  if (updated.data.length === 0) {
    const { error } = await supabase.from("profiles").insert({ id: userId, ...values });
    if (error) return TRY_AGAIN;
  }
  return null;
}

/** Turns an error from join_team() in the database into something a student can act on. */
function explainJoin(message: string) {
  if (message.includes("invalid_code")) {
    return "That invite code doesn't work. Check it, or ask your coach for the current one.";
  }
  if (message.includes("removed_from_team")) {
    return "You were removed from this team. Talk to your coach if that's a mistake.";
  }
  return TRY_AGAIN;
}

export async function finishSetup(_: FormState, form: FormData): Promise<FormState> {
  const name = cleanName(field(form, "name"));
  const divisionId = field(form, "division");
  const code = field(form, "code").trim();
  const typed = { name, divisionId, code };

  const account = await getAccount();
  // The profile comes first: join_team() needs one to attach to the team.
  const problem = await saveProfile(account.userId, name, divisionId);
  if (problem) return { error: problem, ...typed };

  if (!account.team) {
    const supabase = await createClient();
    const { error } = await supabase.rpc("join_team", { invite_code: code });
    if (error) return { error: explainJoin(error.message), ...typed };
  }
  redirect("/");
}

export async function updateProfile(_: FormState, form: FormData): Promise<FormState> {
  const name = cleanName(field(form, "name"));
  const divisionId = field(form, "division");
  const amcLevelId = field(form, "amc_level");
  const typed = { name, divisionId, amcLevelId };
  const member = await requireMember();
  const problem = await saveProfile(
    member.userId,
    name,
    divisionId,
    // The form leaves this out while AMC is switched off.
    form.has("amc_level") ? amcLevelId || null : undefined,
  );
  if (problem) return { error: problem, ...typed };
  revalidatePath("/me");
  return { notice: "Saved.", ...typed };
}
