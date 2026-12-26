import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { TopicProgress } from "@/lib/topic-stats";

/** The signed-in person's own numbers for every topic in one division, in ABC order. */
export async function getTopicProgress(
  teamId: string,
  divisionId: string,
): Promise<TopicProgress[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_topic_progress", {
    target_team_id: teamId,
    target_division_id: divisionId,
  });
  if (error) throw new Error("Couldn't load your topics.");
  // We have no generated database types, so this says what the function returns.
  const rows = (data ?? []) as {
    topic_id: string;
    topic_name: string;
    answered: number;
    correct: number;
    first_tries: boolean[];
    recent_answered: number;
    recent_correct: number;
    percent: number | null;
    weak_rank: number | null;
  }[];
  return rows.map((row) => ({
    id: row.topic_id,
    name: row.topic_name,
    answered: row.answered,
    correct: row.correct,
    firstTries: row.first_tries,
    recentAnswered: row.recent_answered,
    recentCorrect: row.recent_correct,
    percent: row.percent,
    weakRank: row.weak_rank,
  }));
}
