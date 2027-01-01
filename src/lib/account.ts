import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

type Named = { id: string; name: string };

/** Someone who finished setup: they have a name, a division and a team. */
export type Member = {
  userId: string;
  displayName: string;
  division: Named;
  team: Named;
  role: "student" | "coach";
};

/**
 * Who is signed in, and how much of setup they've done. Anything missing is null.
 * `cache` means that however many parts of a page ask, the database is asked once.
 */
export const getAccount = cache(async () => {
  const supabase = await createClient();
  const { data: login } = await supabase.auth.getClaims();
  if (!login?.claims) redirect("/sign-in");
  const userId = login.claims.sub;

  // Both at once, to save a round trip.
  const [profile, membership] = await Promise.all([
    supabase
      .from("profiles")
      // "!division_id" says which link to follow. Someone's AMC level is a second one.
      .select("display_name, division:divisions!division_id(id, name)")
      .eq("id", userId)
      .maybeSingle()
      .overrideTypes<{ display_name: string; division: Named | null }, { merge: false }>(),
    supabase
      .from("team_memberships")
      // "!team_id" says which link to follow. Practice sets also connect these two tables,
      // so Supabase refuses to guess.
      .select("role, team:teams!team_id(id, name)")
      .eq("user_id", userId)
      .is("removed_at", null)
      // Everyone has one team for now. If that changes, this keeps picking the same one.
      .order("joined_at")
      .limit(1)
      .maybeSingle()
      .overrideTypes<{ role: Member["role"]; team: Named }, { merge: false }>(),
  ]);
  // Stop here if the database didn't answer. Otherwise a hiccup would look like "hasn't
  // done setup" and send a real member back to it.
  if (profile.error || membership.error) throw new Error("Couldn't load the account.");

  // Saved when they signed up. People can edit this themselves, so it only fills in a text
  // box; join_team() in the database decides whether the code is any good.
  const code = login.claims.user_metadata?.invite_code;

  return {
    userId,
    inviteCode: typeof code === "string" ? code : "",
    displayName: profile.data?.display_name ?? null,
    division: profile.data?.division ?? null,
    team: membership.data?.team ?? null,
    role: membership.data?.role ?? null,
  };
});

/** For pages and actions that need a team member. Sends everyone else to setup. */
export async function requireMember(): Promise<Member> {
  const { userId, displayName, division, team, role } = await getAccount();
  if (!displayName || !division || !team || !role) redirect("/setup");
  return { userId, displayName, division, team, role };
}

/** May this person manage the team and its questions? Its coaches can, and site admins can. */
export async function canEditQuestions({ userId, role }: Member) {
  if (role === "coach") return true;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("site_admins")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error("Couldn't check for site admin.");
  return data !== null;
}

/** For pages and actions that manage questions or the team. Sends everyone else to the Me page. */
export async function requireEditor(): Promise<Member> {
  const member = await requireMember();
  if (!(await canEditQuestions(member))) redirect("/me");
  return member;
}

export type DivisionChoice = Named & { course: string | null };

/** The divisions someone can pick, in order. */
export async function getDivisions(): Promise<DivisionChoice[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("divisions")
    .select("id, name, course")
    .eq("is_active", true)
    .order("sort_order")
    .order("name");
  if (error) throw new Error("Couldn't load the divisions.");
  return data;
}
