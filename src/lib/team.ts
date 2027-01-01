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
  const [invite, people] = await Promise.all([
    supabase.from("team_invites").select("code, is_open").eq("team_id", teamId).single(),
    supabase
      .from("team_memberships")
      // "!user_id" says which link to follow. Test attempts also connect these two tables, so
      // Supabase refuses to guess.
      .select("user_id, role, removed_at, profile:profiles!user_id(display_name, division:divisions!division_id(name))")
      .eq("team_id", teamId)
      .overrideTypes<TeamPerson[], { merge: false }>(),
  ]);
  if (invite.error || people.error) throw new Error("Couldn't load the team.");

  // Coaches first, then everyone by name.
  const sorted = people.data.sort(
    (a, b) =>
      a.role.localeCompare(b.role) ||
      a.profile.display_name.localeCompare(b.profile.display_name),
  );
  return {
    code: invite.data.code as string,
    isOpen: invite.data.is_open as boolean,
    members: sorted.filter((person) => !person.removed_at),
    removed: sorted.filter((person) => person.removed_at),
  };
}
