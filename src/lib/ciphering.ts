import "server-only";
import { toCheckable, type PracticeSet } from "@/lib/practice";
import { isId } from "@/lib/question-bank";
import { RESPONSE_COLUMNS, type ResponseRow } from "@/lib/results";
import { createClient } from "@/lib/supabase/server";
import type { TimeScoring } from "@/lib/timed-set";

// Reads solo ciphering rounds (task 2.7) for the student doing them. The database keeps the clock
// and the rules: see supabase/migrations/*_solo_ciphering.sql.

export type CipheringFormat = {
  id: string;
  name: string;
  question_count: number;
  scoring: TimeScoring;
  /** The fewest questions a real past round can have and still be offered. Null means none are. */
  real_test_minimum: number | null;
};

/** How ciphering is set up, or null if a coach has turned it off. */
export async function getCipheringFormat(): Promise<CipheringFormat | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("set_templates")
    .select("id, name, question_count, scoring, real_test_minimum")
    .eq("mode", "ciphering")
    .eq("is_active", true)
    .not("question_count", "is", null)
    .order("sort_order")
    .order("name")
    .limit(1)
    .overrideTypes<CipheringFormat[], { merge: false }>();
  if (error) throw new Error("Couldn't load ciphering.");
  return data[0] ?? null;
}

/** The round this student hasn't finished, if any, and how far they got. */
export async function getOpenRound(userId: string, teamId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("attempts")
    .select(
      "id, scoring, round:ciphering_rounds(question_count, question_started_at), responses(graded_at)",
    )
    // The database only gives people their own anyway. Asking for them is a second safety net.
    .eq("user_id", userId)
    .eq("team_id", teamId)
    .eq("mode", "ciphering")
    .eq("status", "in_progress")
    .maybeSingle()
    .overrideTypes<
      {
        id: string;
        scoring: TimeScoring;
        round: { question_count: number; question_started_at: string | null };
        responses: { graded_at: string | null }[];
      },
      { merge: false }
    >();
  if (error) throw new Error("Couldn't check for an unfinished ciphering round.");
  if (!data) return null;
  const { question_count: total, question_started_at: started } = data.round;
  const milliseconds = data.scoring.points.length * data.scoring.seconds_each * 1000;
  const isRunning = started !== null && Date.now() < Date.parse(started) + milliseconds;
  return {
    id: data.id,
    // One whose time ran out counts as done. It gets graded when they go back.
    done: data.responses.filter((r) => r.graded_at || !isRunning).length,
    total,
    isRunning,
  };
}

export type CipheringRound = {
  /** "quit" means they stopped before doing any questions. */
  status: PracticeSet["status"];
  score: number;
  /** How many questions the round has in all. */
  total: number;
  scoring: TimeScoring;
  /** The real round it is, or null for a random mix. */
  testName: string | null;
  /** How long the open question has been open, by the database's clock. Null if none is open. */
  usedMs: number | null;
  /** The ones they've gotten to so far. An open one is last, and isn't checked yet. */
  questions: PracticeSet["questions"];
};

/** One of this student's own rounds, or null if there's no such thing. */
export async function getRound(userId: string, id: string): Promise<CipheringRound | null> {
  if (!isId(id)) return null;
  const supabase = await createClient();
  // First, because this also grades a question whose time ran out.
  const clock = await supabase.rpc("check_ciphering", { target_attempt_id: id });
  if (clock.error?.message.includes("attempt_not_found")) return null;
  if (clock.error) throw new Error("Couldn't check the time.");

  const { data, error } = await supabase
    .from("attempts")
    .select(
      `status, score, scoring, source:sources(name), round:ciphering_rounds(question_count), responses(graded_at, ${RESPONSE_COLUMNS})`,
    )
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle()
    .overrideTypes<
      {
        status: CipheringRound["status"];
        score: number | null;
        scoring: TimeScoring;
        source: { name: string } | null;
        round: { question_count: number };
        responses: (ResponseRow & { graded_at: string | null })[];
      },
      { merge: false }
    >();
  if (error) throw new Error("Couldn't load the round.");
  if (!data) return null;

  const questions = data.responses.sort((a, b) => a.position - b.position).map(toCheckable);
  return {
    status: data.status,
    score: data.score ?? questions.reduce((sum, { points }) => sum + points, 0),
    total: data.round.question_count,
    scoring: data.scoring,
    testName: data.source?.name ?? null,
    usedMs: clock.data as number | null,
    questions,
  };
}
