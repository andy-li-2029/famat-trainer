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

/** How many questions students can get for one mix of division, contest and topic. */
export type PracticeCount = {
  divisionId: string;
  /** Such as "month_1" (contests.ts). Null means any contest. */
  contest: string | null;
  /** Null means any topic. */
  topic: { id: string; name: string } | null;
  ready: number;
};

/** Ciphering questions are the ones where students type the answer. */
export type PracticeKind = "choices" | "ciphering";

const typeOf = (kind: PracticeKind) => (kind === "ciphering" ? "free_response" : "multiple_choice");

/** Every mix that has at least one question. The database does the counting. */
export async function getPracticeCounts(teamId: string, kind: PracticeKind): Promise<PracticeCount[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("practice_counts", {
    target_team_id: teamId,
    wanted_type: typeOf(kind),
  });
  if (error) throw new Error("Couldn't count the questions.");
  // We have no generated database types, so this says what the function returns.
  const rows = (data ?? []) as {
    division_id: string;
    contest: string | null;
    topic_id: string | null;
    topic_name: string | null;
    ready: number;
  }[];
  return rows.map((row) => ({
    divisionId: row.division_id,
    contest: row.contest,
    topic: row.topic_id ? { id: row.topic_id, name: row.topic_name ?? "" } : null,
    ready: row.ready,
  }));
}

/** One test in one division, with how many of its questions students can practice. */
export type SourceChoice = {
  id: string;
  name: string;
  divisionId: string;
  year: number | null;
  ready: number;
};

const LEVEL_ORDER = ["invitational", "regional", "statewide", "state_convention", "nationals"];

/** Every test with questions to practice: newest year first, then in school-year order. */
export async function getSourceChoices(teamId: string, kind: PracticeKind): Promise<SourceChoice[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("source_question_counts", {
    target_team_id: teamId,
    wanted_type: typeOf(kind),
  });
  if (error) throw new Error("Couldn't count the tests.");
  const rows = (data ?? []) as {
    division_id: string;
    source_id: string;
    source_name: string;
    level: string | null;
    year: number | null;
    month: number | null;
    ready: number;
  }[];
  // Invitationals first, then January to March, then State Convention and Nationals.
  const season = (row: (typeof rows)[number]) => {
    if (row.level === "invitational") return 0;
    if (row.level === "state_convention") return 13;
    if (row.level === "nationals") return 14;
    return row.month ?? 15;
  };
  return rows
    .sort(
      (a, b) =>
        (b.year ?? 0) - (a.year ?? 0) ||
        season(a) - season(b) ||
        LEVEL_ORDER.indexOf(a.level ?? "") - LEVEL_ORDER.indexOf(b.level ?? "") ||
        a.source_name.localeCompare(b.source_name),
    )
    .map((row) => ({
      id: row.source_id,
      name: row.source_name,
      divisionId: row.division_id,
      year: row.year,
      ready: row.ready,
    }));
}

/** The set this student hasn't finished, if any, and how far they got. */
export async function getOpenPractice(userId: string, teamId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("attempts")
    .select("id, endless_filters, responses(graded_at)")
    // The database only gives people their own anyway. Asking for them is a second safety net.
    .eq("user_id", userId)
    .eq("team_id", teamId)
    .eq("mode", "free_practice")
    .eq("status", "in_progress")
    .maybeSingle()
    .overrideTypes<
      { id: string; endless_filters: object | null; responses: { graded_at: string | null }[] },
      { merge: false }
    >();
  if (error) throw new Error("Couldn't check for unfinished practice.");
  if (!data) return null;
  return {
    id: data.id,
    done: data.responses.filter((response) => response.graded_at).length,
    /** Null for an unlimited set. */
    total: data.endless_filters ? null : data.responses.length,
  };
}

export type PracticeSet = {
  /** "quit" means they stopped before checking anything. */
  status: "in_progress" | "submitted" | "quit";
  /** Unlimited: another question gets added after each answer. */
  endless: boolean;
  questions: (QuestionResult & { checked: boolean })[];
};

/** One of this student's own practice sets, or null if there's no such thing. */
export async function getPractice(userId: string, id: string): Promise<PracticeSet | null> {
  if (!isId(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("attempts")
    .select(`status, endless_filters, responses(graded_at, ${RESPONSE_COLUMNS})`)
    .eq("id", id)
    .eq("user_id", userId)
    .eq("mode", "free_practice")
    .maybeSingle()
    .overrideTypes<
      {
        status: PracticeSet["status"];
        endless_filters: object | null;
        responses: (ResponseRow & { graded_at: string | null })[];
      },
      { merge: false }
    >();
  if (error) throw new Error("Couldn't load the practice set.");
  if (!data) return null;

  return {
    status: data.status,
    endless: data.endless_filters !== null,
    questions: data.responses
      .sort((a, b) => a.position - b.position)
      .map(toCheckable),
  };
}

/** A question in a set that grades one at a time (practice and ciphering). */
export function toCheckable(
  row: ResponseRow & { graded_at: string | null },
): QuestionResult & { checked: boolean } {
  const result = toResult(row);
  // Coaches, and students who've had this question before, can already read its answer.
  // Leave it out until they check this time, so it can't end up on the page.
  return row.graded_at
    ? { ...result, checked: true }
    : { ...result, checked: false, answer: null, steps: null };
}
