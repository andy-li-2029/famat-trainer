"use server";

// Server Actions for the Team page. Each one checks who's asking, because anyone can call a
// Server Action directly. The database's rules (RLS) check again when it saves.

import { refresh } from "next/cache";
import { requireEditor } from "@/lib/account";
import { field, type FormState } from "@/lib/form-state";
import { createClient } from "@/lib/supabase/server";

/** What went wrong, or nothing if it saved. */
export type TeamResult = { error?: string };

const TRY_AGAIN = "Something went wrong. Please try again.";

/** Makes a new code. The old one stops working at once. */
export async function replaceInviteCode(): Promise<TeamResult> {
  const { team } = await requireEditor();
  const supabase = await createClient();
  const { error } = await supabase.rpc("change_invite_code", { target_team_id: team.id });
  if (error) return { error: TRY_AGAIN };
  refresh(); // sends the updated page back along with this answer
  return {};
}

/** While joining is closed, the code doesn't work for anyone. */
export async function setJoining(open: boolean): Promise<TeamResult> {
  const { team } = await requireEditor();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("team_invites")
    .update({ is_open: open === true })
    .eq("team_id", team.id)
    .select("team_id");
  if (error || data.length === 0) return { error: TRY_AGAIN };
  refresh();
  return {};
}

/** The day some divisions change AMC level each season. */
export async function saveAmcSwitch(_: FormState, form: FormData): Promise<FormState> {
  const { team } = await requireEditor();
  const month = Number(field(form, "month"));
  const day = Number(field(form, "day"));
  const fits = (n: number, most: number) => Number.isInteger(n) && n >= 1 && n <= most;
  if (!fits(month, 12) || !fits(day, 28)) return { error: "Pick a month and a day." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("teams")
    .update({ amc_switch_month: month, amc_switch_day: day })
    .eq("id", team.id)
    .select("id");
  if (error || data.length === 0) return { error: TRY_AGAIN };
  refresh();
  return { notice: "Saved." };
}

/** Changes one other person on this team. */
async function updateMember(
  personId: string,
  values: { role: "student" | "coach" } | { removed_at: string | null },
): Promise<TeamResult> {
  const { userId, team } = await requireEditor();
  // Otherwise a team's only coach could lock themselves out with one tap.
  if (personId === userId) return { error: "You can't change your own role or remove yourself." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("team_memberships")
    .update(values)
    .eq("team_id", team.id)
    .eq("user_id", personId)
    .select("user_id");
  if (error || data.length === 0) return { error: TRY_AGAIN };
  refresh();
  return {};
}

export async function setCoach(personId: string, coach: boolean): Promise<TeamResult> {
  return updateMember(personId, { role: coach === true ? "coach" : "student" });
}

/** The row stays when someone is removed, so their scores are kept. */
export async function setRemoved(personId: string, removed: boolean): Promise<TeamResult> {
  return updateMember(personId, { removed_at: removed === true ? new Date().toISOString() : null });
}
