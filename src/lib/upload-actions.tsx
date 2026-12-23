"use server";

// Server Actions for the upload page. Each one checks who's asking, because anyone can call
// a Server Action directly. The database's rules (RLS) check again when it saves.

import type { ReactNode } from "react";
import { QuestionView } from "@/components/QuestionView";
import { getDivisions, requireEditor } from "@/lib/account";
import { CHOICE_LETTERS } from "@/lib/question";
import { MAX_FILE_BYTES, readQuestionFile, type QuestionFile } from "@/lib/question-file";
import { createClient } from "@/lib/supabase/server";

export type Preview =
  | { error: string }
  | {
      testName: string;
      division: string;
      readyCount: number;
      skipped: QuestionFile["skipped"];
      /** The questions, already drawn. The math is done here so the browser doesn't have to. */
      questions: ReactNode;
    };

export type ImportResult =
  | { error: string }
  | { added: number; updated: number; alreadyVerified: number };

/** The parts both actions need: a readable file, and a division that exists. */
async function openFile(contents: string) {
  if (typeof contents !== "string" || contents.length > MAX_FILE_BYTES) {
    return "This file is too big. Use one file per test.";
  }
  const file = readQuestionFile(contents);
  if (typeof file === "string") return file;
  const wanted = file.test.division.toLowerCase();
  const division = (await getDivisions()).find((d) => d.name.toLowerCase() === wanted);
  if (!division) return `There's no division called "${file.test.division}".`;
  return { ...file, division };
}

export async function previewUpload(contents: string): Promise<Preview> {
  await requireEditor();
  const file = await openFile(contents);
  if (typeof file === "string") return { error: file };

  return {
    testName: file.test.name,
    division: file.division.name,
    readyCount: file.ready.length,
    skipped: file.skipped,
    questions: file.ready.map((question) => (
      <QuestionView
        key={question.n}
        number={question.n}
        question={{
          id: `preview-${question.n}`,
          sharedStem: question.sharedStem,
          prompt: question.prompt,
          choices: question.choices.map((text, i) => ({ letter: CHOICE_LETTERS[i], text })),
          images: [],
        }}
        answer={{ correct: question.answer, solution: question.solution }}
      />
    )),
  };
}

export async function importUpload(contents: string): Promise<ImportResult> {
  const { team } = await requireEditor();
  // Check the file again: what arrives here might not be what was previewed.
  const file = await openFile(contents);
  if (typeof file === "string") return { error: file };
  if (file.ready.length === 0) return { error: "This file has no questions that can load." };

  // Saving takes a few steps, and one could fail partway. That's safe: everything arrives
  // unverified, so students can't see it, and importing the same file again finishes the job.
  const FAILED = { error: "Something went wrong while saving. It's safe to import this file again." };
  const supabase = await createClient();

  // A permanent name for each question, so a second upload finds the same row.
  const keyFor = (n: number) => `${file.test.id}-${n}`;
  const existing = await supabase
    .from("questions")
    .select("import_key, verified")
    .eq("team_id", team.id)
    .in("import_key", file.ready.map((question) => keyFor(question.n)));
  if (existing.error) return FAILED;

  // Someone already checked the verified ones, so a file never changes them.
  const verified = new Set(existing.data.filter((q) => q.verified).map((q) => q.import_key));
  const toSave = file.ready.filter((question) => !verified.has(keyFor(question.n)));
  const updated = existing.data.length - verified.size;
  const result = { added: toSave.length - updated, updated, alreadyVerified: verified.size };
  if (toSave.length === 0) return result;

  // "Upsert" = add the row, or update it if one with the same name is already there.
  const source = await supabase
    .from("sources")
    .upsert(
      {
        team_id: team.id,
        name: file.test.name,
        kind: file.test.kind,
        level: file.test.level,
        year: file.test.year,
      },
      { onConflict: "team_id,name" },
    )
    .select("id")
    .single();
  if (source.error) return FAILED;

  const saved = await supabase
    .from("questions")
    .upsert(
      toSave.map((question) => ({
        team_id: team.id,
        division_id: file.division.id,
        source_id: source.data.id,
        source_detail: `#${question.n}`,
        import_key: keyFor(question.n),
        shared_stem: question.sharedStem,
        prompt: question.prompt,
        choices: question.choices,
        // If someone verified it in the last second, the text just changed: check it again.
        verified: false,
      })),
      { onConflict: "team_id,import_key" },
    )
    .select("id, import_key");
  if (saved.error) return FAILED;

  const idFor = new Map(saved.data.map((row) => [row.import_key, row.id]));
  const answers = await supabase.from("question_answers").upsert(
    toSave.map((question) => ({
      question_id: idFor.get(keyFor(question.n)),
      correct_choice: question.answer,
      solution: question.solution,
    })),
    { onConflict: "question_id" },
  );
  return answers.error ? FAILED : result;
}
