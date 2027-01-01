"use server";

// Server Actions for the upload page. Each one checks who's asking, because anyone can call
// a Server Action directly. The database's rules (RLS) check again when it saves.

import { createHash } from "node:crypto";
import type { ReactNode } from "react";
import { QuestionView } from "@/components/QuestionView";
import { getAllDivisions, requireEditor } from "@/lib/account";
import { readCsvFile, type TestDetails } from "@/lib/csv-file";
import { withLetters } from "@/lib/question";
import { MAX_FILE_BYTES, readQuestionFile, type QuestionFile } from "@/lib/question-file";
import { isPicturePath, PICTURE_BUCKET, type StoredImage } from "@/lib/question-images";
import { createClient } from "@/lib/supabase/server";
import { answerColumns } from "@/lib/typed-answer.ts";

export type Preview =
  | { error: string }
  | {
      testName: string;
      division: string;
      readyCount: number;
      skipped: QuestionFile["skipped"];
      /** Numbers whose picture has no question to go on. */
      unusedPictures: number[];
      /** For a spreadsheet: how many of these questions its test already has. */
      alreadyThere: number;
      /** The questions, already drawn. The math is done here so the browser doesn't have to. */
      questions: ReactNode;
    };

export type ImportResult =
  | { error: string }
  | { added: number; updated: number; alreadyVerified: number };

/** One picture per question number. In a preview it's a link that only works in that browser.
 *  In an import it's the path uploadPicture() gave back. */
export type Pictures = Record<number, string>;

/**
 * The parts both actions need: a readable file, and a division that exists. With `details` the
 * file is a spreadsheet (CSV), and without them it's JSON.
 */
async function openFile(
  teamId: string,
  contents: string,
  pictures: Pictures,
  details: TestDetails | null,
) {
  if (typeof contents !== "string" || contents.length > MAX_FILE_BYTES) {
    return "This file is too big. Use one file per test.";
  }
  const pictured = Object.keys(pictures).map(Number);
  const file = details
    ? await openCsv(teamId, contents, pictured, details)
    : readQuestionFile(contents, pictured);
  if (typeof file === "string") return file;
  const wanted = file.test.division.toLowerCase();
  const division = (await getAllDivisions()).find((d) => d.name.toLowerCase() === wanted);
  if (!division) return `There's no division called "${file.test.division}".`;
  return { ...file, division };
}

async function openCsv(
  teamId: string,
  contents: string,
  pictured: number[],
  details: TestDetails,
) {
  const clean = (value: unknown) =>
    typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  const name = clean(details.name);
  const year = clean(details.year);
  if (!name) return "Give the test a name.";
  if (name.length > 100) return "That name is too long. Keep it under 100 characters.";
  if (!clean(details.division)) return "Pick a division.";
  if (year && !/^(19[5-9]\d|20\d\d|2100)$/.test(year)) return "The year needs four digits, like 2027.";

  // A spreadsheet test is known by its name. Without this check, reusing the name of a test
  // that came from somewhere else would mix the two together.
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sources")
    .select("kind")
    .eq("team_id", teamId)
    .eq("name", name)
    .maybeSingle();
  if (error) return "Something went wrong. Please try again.";
  if (data && data.kind !== "coach_material") {
    return "Another test already has this name. Pick a different one.";
  }

  // Scrambles the name into a short code that's always the same for the same name, so
  // uploading again finds the same questions.
  const code = createHash("sha256").update(name).digest("hex").slice(0, 16);
  const tidy = { name, year, division: clean(details.division), level: clean(details.level) };
  return readCsvFile(contents, tidy, `csv-${code}`, pictured);
}

/** A permanent name for each question, so a second upload finds the same row. */
const keyFor = (testId: string, n: number) => `${testId}-${n}`;

export async function previewUpload(
  contents: string,
  pictures: Pictures = {},
  details: TestDetails | null = null,
): Promise<Preview> {
  const { team } = await requireEditor();
  const file = await openFile(team.id, contents, pictures, details);
  if (typeof file === "string") return { error: file };

  let alreadyThere = 0;
  if (details) {
    const supabase = await createClient();
    const { count, error } = await supabase
      .from("questions")
      .select("id", { count: "exact", head: true })
      .eq("team_id", team.id)
      .in("import_key", file.ready.map(({ n }) => keyFor(file.test.id, n)));
    if (error) return { error: "Something went wrong. Please try again." };
    alreadyThere = count ?? 0;
  }

  return {
    alreadyThere,
    testName: file.test.name,
    division: file.division.name,
    readyCount: file.ready.length,
    skipped: file.skipped,
    unusedPictures: Object.keys(pictures)
      .map(Number)
      .filter((n) => !file.ready.some((question) => question.n === n)),
    questions: file.ready.map((question) => (
      <QuestionView
        key={question.n}
        number={question.n}
        question={{
          id: `preview-${question.n}`,
          sharedStem: question.sharedStem,
          prompt: question.prompt,
          choices: withLetters(question.choices),
          // "blob:" is a file still on this person's device. Nothing else belongs here.
          images: pictures[question.n]?.startsWith("blob:") ? [{ src: pictures[question.n] }] : [],
        }}
        answer={{ correct: question.answer, solution: question.solution }}
      />
    )),
  };
}

export async function importUpload(
  contents: string,
  pictures: Pictures = {},
  details: TestDetails | null = null,
): Promise<ImportResult> {
  const { team } = await requireEditor();
  // Check the file again: what arrives here might not be what was previewed.
  const file = await openFile(team.id, contents, pictures, details);
  if (typeof file === "string") return { error: file };
  if (Object.values(pictures).some((path) => !isPicturePath(path, team.id))) {
    return { error: "One of the pictures didn't upload. Please pick the pictures again." };
  }
  if (file.ready.length === 0) return { error: "This file has no questions that can load." };

  // Saving takes a few steps, and one could fail partway. That's safe: everything arrives
  // unverified, so students can't see it, and importing the same file again finishes the job.
  const FAILED = { error: "Something went wrong while saving. It's safe to import this file again." };
  const supabase = await createClient();

  const testId = file.test.id;
  const existing = await supabase
    .from("questions")
    .select("import_key, verified, images")
    .eq("team_id", team.id)
    .in("import_key", file.ready.map((question) => keyFor(testId, question.n)))
    .overrideTypes<
      { import_key: string; verified: boolean; images: StoredImage[] }[],
      { merge: false }
    >();
  if (existing.error) return FAILED;

  // Someone already checked the verified ones, so a file never changes them.
  const verified = new Set(existing.data.filter((q) => q.verified).map((q) => q.import_key));
  const toSave = file.ready.filter((question) => !verified.has(keyFor(testId, question.n)));
  const updated = existing.data.length - verified.size;
  const result = { added: toSave.length - updated, updated, alreadyVerified: verified.size };

  // Pictures that end up on no question: new ones for verified questions, and replaced ones.
  const oldImages = new Map(existing.data.map((q) => [q.import_key, q.images]));
  const saving = new Set(toSave.map(({ n }) => n));
  const leftOver = [
    ...Object.entries(pictures).flatMap(([n, path]) => (saving.has(Number(n)) ? [] : [path])),
    ...toSave.flatMap(({ n }) =>
      (pictures[n] ? (oldImages.get(keyFor(testId, n)) ?? []) : [])
        .map(({ path }) => path)
        // Trying again after a problem sends the same path, which is still in use.
        .filter((path) => path !== pictures[n]),
    ),
  ];
  // If this fails, files nobody can find are left behind, which does no harm.
  const cleanUp = async () => {
    if (leftOver.length > 0) await supabase.storage.from(PICTURE_BUCKET).remove(leftOver);
  };
  if (toSave.length === 0) {
    await cleanUp();
    return result;
  }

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
        import_key: keyFor(testId, question.n),
        shared_stem: question.sharedStem,
        prompt: question.prompt,
        question_type: question.choices ? "multiple_choice" : "free_response",
        choices: question.choices,
        // A file without pictures leaves the ones a question already has.
        images: pictures[question.n]
          ? [{ path: pictures[question.n] }]
          : (oldImages.get(keyFor(testId, question.n)) ?? []),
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
      question_id: idFor.get(keyFor(testId, question.n)),
      ...answerColumns(question.answer),
      solution: question.solution,
    })),
    { onConflict: "question_id" },
  );
  if (answers.error) return FAILED;
  await cleanUp();
  return result;
}
