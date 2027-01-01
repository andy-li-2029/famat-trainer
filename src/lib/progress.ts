import "server-only";
import { createClient } from "@/lib/supabase/server";

// Points, streaks and the leaderboard (tasks 1.15 and 1.16). The rules live in the
// database (supabase/migrations/): a test earns its FAMAT score, a practice question earns 5 the
// first time you get it right, and a day counts for the streak with a handed-in test or a checked
// practice question.

export type Progress = {
  points_total: number;
  points_this_week: number;
  streak_days: number;
  /** False means the streak is still alive but needs practice today to keep going. */
  practiced_today: boolean;
};

/** The signed-in person's own points and streak on this team. */
export async function getMyProgress(teamId: string): Promise<Progress> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("my_progress", { target_team_id: teamId })
    .single<Progress>();
  if (error) throw new Error("Couldn't load your points.");
  return data;
}

export type LeaderboardRow = {
  place: number;
  display_name: string;
  points: number;
  is_me: boolean;
  /** These five always add up to `points`. */
  mock_points: number;
  topic_points: number;
  ciphering_points: number;
  practice_points: number;
  /** Everything from AMC: tests, practice and daily problems. */
  amc_points: number;
  /** How many daily problems they got right. The points are part of practice_points. */
  daily_solved: number;
  /** The same for AMC. Those points are part of amc_points. */
  amc_daily_solved: number;
  /** Null only if a coach removed the division they had picked. */
  division_id: string | null;
  /** Every point they've ever earned on this team, whatever the time period. Sets their level. */
  points_ever: number;
};

/**
 * The team's students, best first, with where their points came from this season (from August 1).
 * Never their answers.
 */
export async function getLeaderboard(teamId: string): Promise<LeaderboardRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_leaderboard", {
    target_team_id: teamId,
    this_week: false, // the database can still do one week, but the app doesn't show it
  });
  if (error) throw new Error("Couldn't load the leaderboard.");
  // We have no generated database types, so this says what the function returns.
  return (data ?? []) as LeaderboardRow[];
}

/** "1 day", "3 days". */
export const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
