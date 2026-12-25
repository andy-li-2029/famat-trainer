import "server-only";
import { REPORT_REASONS } from "@/lib/report-reasons";
import { createClient } from "@/lib/supabase/server";

// Reads the open "Report a problem" reports, for coaches and site admins. Call requireEditor()
// first. The database shows students nothing here.

export type Report = {
  id: string;
  reason: string;
  note: string | null;
  /** The student who sent it. */
  reporter: { display_name: string } | null;
};

const COLUMNS = "id, reason, note, reporter:profiles(display_name)";

export type ReportedQuestion = {
  id: string;
  /** Which question it is on the test, such as "#12". */
  source_detail: string | null;
  prompt: string;
  verified: boolean;
  source: { name: string };
  reports: Report[];
};

export const reasonName = (reason: string) =>
  REPORT_REASONS.find(({ value }) => value === reason)?.label ?? "Something else";

/** How many reports nobody has dealt with yet. */
export async function countReports(teamId: string): Promise<number> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("question_reports")
    .select("id, question:questions!inner(team_id)", { count: "exact", head: true })
    .eq("question.team_id", teamId)
    .is("resolved_at", null);
  if (error) throw new Error("Couldn't count the reports.");
  return count ?? 0;
}

/** Every question with an open report, most reported first. */
export async function getReportedQuestions(teamId: string): Promise<ReportedQuestion[]> {
  type Row = Report & { question: Omit<ReportedQuestion, "reports"> };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("question_reports")
    .select(
      `${COLUMNS}, question:questions!inner(id, source_detail, prompt, verified, source:sources(name))`,
    )
    .eq("question.team_id", teamId)
    .is("resolved_at", null)
    .order("created_at", { ascending: false })
    .overrideTypes<Row[], { merge: false }>();
  if (error) throw new Error("Couldn't load the reports.");

  const questions = new Map<string, ReportedQuestion>();
  for (const { question, ...report } of data) {
    const seen = questions.get(question.id);
    if (seen) seen.reports.push(report);
    else questions.set(question.id, { ...question, reports: [report] });
  }
  return [...questions.values()].sort((a, b) => b.reports.length - a.reports.length);
}

/** The open reports on one question, newest first. */
export async function getReports(questionId: string): Promise<Report[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("question_reports")
    .select(COLUMNS)
    .eq("question_id", questionId)
    .is("resolved_at", null)
    .order("created_at", { ascending: false })
    .overrideTypes<Report[], { merge: false }>();
  if (error) throw new Error("Couldn't load the reports.");
  return data;
}
