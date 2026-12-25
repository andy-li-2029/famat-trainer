import "server-only";
import { isId } from "@/lib/question-bank";
import { RESPONSE_COLUMNS, toResult, type QuestionResult, type ResponseRow } from "@/lib/results";
import { createClient } from "@/lib/supabase/server";

// Reads free practice for the student doing it. Everything that changes a set goes through
// the database functions start_practice, check_answer and finish_practice.

export type PracticeFormat = { id: string; question_count: number };

/** How free practice is set up, or null if a coach has turned it off. */
export async function getPracticeFormat(): Promise<PracticeFormat | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("set_templates")
    .select("id, question_count")
    .eq("mode", "free_practice")
    .eq("is_active", true)
    .not("question_count", "is", null)
    .order("sort_order")
    .order("name")
    .limit(1)
    .overrideTypes<PracticeFormat[], { merge: false }>();
  if (error) throw new Error("Couldn't load free practice.");
  return data[0] ?? null;
}

/** One test in one division, with how many of its questions students can practice. */
export type SourceChoice = {
  id: string;
  name: string;
  /** Such as "regional" (source-levels.ts). Some tests don't have one. */
  level: string | null;
  divisionId: string;
  ready: number;
};

/** Every test with questions to practice, newest first. The database does the counting. */
export async function getSourceChoices(teamId: string): Promise<SourceChoice[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("source_question_counts", { target_team_id: teamId });
  if (error) throw new Error("Couldn't count the tests.");
  // We have no generated database types, so this says what the function returns.
  const rows = (data ?? []) as {
    division_id: string;
    source_id: string;
    source_name: string;
    level: string | null;
    ready: number;
  }[];
  return rows.map((row) => ({
    id: row.source_id,
    name: row.source_name,
    level: row.level,
    divisionId: row.division_id,
    ready: row.ready,
  }));
}

/** The set this student hasn't finished, if any, and how far they got. */
export async function getOpenPractice(userId: string, teamId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("attempts")
    .select("id, responses(graded_at)")
    // Coaches can read their whole team's attempts, so always ask for this person's own.
    .eq("user_id", userId)
    .eq("team_id", teamId)
    .eq("mode", "free_practice")
    .eq("status", "in_progress")
    .maybeSingle()
    .overrideTypes<{ id: string; responses: { graded_at: string | null }[] }, { merge: false }>();
  if (error) throw new Error("Couldn't check for unfinished practice.");
  if (!data) return null;
  return {
    id: data.id,
    done: data.responses.filter((response) => response.graded_at).length,
    total: data.responses.length,
  };
}

export type PracticeSet = {
  /** "quit" means they stopped before checking anything. */
  status: "in_progress" | "submitted" | "quit";
  questions: (QuestionResult & { checked: boolean })[];
};

/** One of this student's own practice sets, or null if there's no such thing. */
export async function getPractice(userId: string, id: string): Promise<PracticeSet | null> {
  if (!isId(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("attempts")
    .select(`status, responses(graded_at, ${RESPONSE_COLUMNS})`)
    .eq("id", id)
    .eq("user_id", userId)
    .eq("mode", "free_practice")
    .maybeSingle()
    .overrideTypes<
      { status: PracticeSet["status"]; responses: (ResponseRow & { graded_at: string | null })[] },
      { merge: false }
    >();
  if (error) throw new Error("Couldn't load the practice set.");
  if (!data) return null;

  return {
    status: data.status,
    questions: data.responses
      .sort((a, b) => a.position - b.position)
      .map((row) => {
        const result = toResult(row);
        // Coaches, and students who've had this question before, can already read its answer.
        // Leave it out until they check this time, so it can't end up on the page.
        return row.graded_at
          ? { ...result, checked: true }
          : { ...result, checked: false, answer: null, steps: null };
      }),
  };
}
