import "server-only";
import { createClient } from "@/lib/supabase/server";

export type TeamPerson = {
  user_id: string;
  role: "student" | "coach";
  removed_at: string | null;
  profile: { display_name: string; division: { name: string } | null };
};

/** Everything the Team page shows. Only coaches and site admins get the invite code. */
export async function getTeam(teamId: string) {
  const supabase = await createClient();
  // Both at once, to save a round trip.
  const [invite, people, team, switching] = await Promise.all([
    supabase.from("team_invites").select("code, is_open").eq("team_id", teamId).single(),
    supabase
      .from("team_memberships")
      // "!user_id" says which link to follow. Test attempts also connect these two tables, so
      // Supabase refuses to guess.
      .select("user_id, role, removed_at, profile:profiles!user_id(display_name, division:divisions!division_id(name))")
      .eq("team_id", teamId)
      .overrideTypes<TeamPerson[], { merge: false }>(),
    supabase
      .from("teams")
      .select("amc_switch_month, amc_switch_day")
      .eq("id", teamId)
      .single<{ amc_switch_month: number; amc_switch_day: number }>(),
    supabase
      .from("divisions")
      .select("name, amc_level_before, amc_level_after")
      .eq("program", "famat")
      .eq("is_active", true)
      .order("sort_order")
      .overrideTypes<
        { name: string; amc_level_before: string | null; amc_level_after: string | null }[],
        { merge: false }
      >(),
  ]);
  if (invite.error || people.error || team.error || switching.error) throw new Error("Couldn't load the team.");

  // Coaches first, then everyone by name.
  const sorted = people.data.sort(
    (a, b) =>
      a.role.localeCompare(b.role) ||
      a.profile.display_name.localeCompare(b.profile.display_name),
  );
  return {
    /** When some divisions change AMC level, and which ones do. */
    amcSwitch: {
      month: team.data.amc_switch_month,
      day: team.data.amc_switch_day,
      divisions: switching.data
        .filter((division) => division.amc_level_before !== division.amc_level_after)
        .map(({ name }) => name),
    },
    code: invite.data.code as string,
    isOpen: invite.data.is_open as boolean,
    members: sorted.filter((person) => !person.removed_at),
    removed: sorted.filter((person) => person.removed_at),
  };
}
