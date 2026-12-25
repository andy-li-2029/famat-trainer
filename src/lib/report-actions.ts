"use server";

// Sending and resolving "Report a problem" reports. The database checks who's asking again.

import { requireEditor, requireMember } from "@/lib/account";
import { field } from "@/lib/form-state";
import type { SaveResult } from "@/lib/question-bank-actions";
import { isId } from "@/lib/question-bank";
import { NOTE_LIMIT, REPORT_REASONS } from "@/lib/report-reasons";
import { createClient } from "@/lib/supabase/server";

/** `reason` and `note` refill the form after a mistake. */
export type ReportState = { sent?: boolean; error?: string; reason?: string; note?: string };

/** A student reports a question they've been graded on. Doing it again replaces their report. */
export async function reportQuestion(
  questionId: string,
  _: ReportState,
  form: FormData,
): Promise<ReportState> {
  await requireMember();
  const reason = REPORT_REASONS.find(({ value }) => value === field(form, "reason"))?.value;
  // Browsers send line breaks as two characters but count them as one, so shorten them first.
  const note = field(form, "note").replace(/\r\n/g, "\n").trim();
  if (!reason) return { note, error: "Pick what's wrong." };
  if (note.length > NOTE_LIMIT) return { reason, note, error: "That note is too long." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("report_question", {
    target_question_id: questionId,
    new_reason: reason,
    new_note: note,
  });
  if (error?.message.includes("question_not_found")) {
    return { reason, note, error: "A coach already took this question out." };
  }
  if (error) return { reason, note, error: "Something went wrong. Please try again." };
  return { sent: true };
}

/**
 * Takes these reports off the list. It needs their ids, not just the question's, so a report
 * that comes in while someone is reading the others isn't marked done unseen.
 */
export async function resolveReports(ids: string[]): Promise<SaveResult> {
  await requireEditor();
  const supabase = await createClient();
  const { error } = await supabase
    .from("question_reports")
    .update({ resolved_at: new Date().toISOString() })
    .in("id", ids.filter(isId))
    .is("resolved_at", null);
  return error ? { error: "Something went wrong. Please try again." } : {};
}
