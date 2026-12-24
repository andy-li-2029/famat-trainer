"use server";

// Server Actions for lessons and steps. Each one checks who's asking, because anyone can call
// a Server Action directly. The database's rules (RLS) check again when it saves.

import { requireEditor } from "@/lib/account";
import {
  MAX_LESSON_FILE_BYTES,
  readLessonFile,
  type LessonFile,
  type Skipped,
} from "@/lib/lesson-file";
import { isId } from "@/lib/question-bank";
import type { SaveResult } from "@/lib/question-bank-actions";
import { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

const FAILED = "Something went wrong. It's safe to try this file again.";

/** What the file would do, compared with what the team already has. */
type Plan = LessonFile & {
  questionIds: Map<string, string>;
  /** Already checked by a person, so a file never changes them. */
  checkedLessons: Set<string>;
  checkedSteps: Set<string>;
};

async function planUpload(supabase: Client, teamId: string, contents: string): Promise<Plan | string> {
  if (typeof contents !== "string" || contents.length > MAX_LESSON_FILE_BYTES) {
    return "This file is too big. Split it into smaller ones.";
  }
  const file = readLessonFile(contents);
  if (typeof file === "string") return file;

  const [lessons, questions] = await Promise.all([
    supabase.from("lessons").select("import_key, verified").eq("team_id", teamId),
    supabase
      .from("questions")
      // The database sends steps back as a list, though a question has one set at most.
      .select("id, import_key, steps:question_steps(verified)")
      .eq("team_id", teamId)
      .in("import_key", file.steps.map((item) => item.question))
      .overrideTypes<
        { id: string; import_key: string; steps: { verified: boolean }[] }[],
        { merge: false }
      >(),
  ]);
  if (lessons.error || questions.error) return FAILED;

  const questionIds = new Map(questions.data.map((row) => [row.import_key, row.id]));
  const usable = new Set([
    ...lessons.data.map((row) => row.import_key),
    ...file.lessons.map((lesson) => lesson.key),
  ]);
  const skipped: Skipped[] = [...file.skipped];
  const steps = file.steps.filter(({ question, lesson, extraLesson }) => {
    const missing = [lesson, extraLesson].find((name) => name && !usable.has(name));
    const reason = !questionIds.has(question)
      ? "That question isn't in the question bank."
      : missing
        ? `There's no lesson called "${missing}".`
        : null;
    if (reason) skipped.push({ label: question, reason });
    return !reason;
  });

  return {
    lessons: file.lessons,
    steps,
    skipped,
    questionIds,
    checkedLessons: new Set(lessons.data.filter((row) => row.verified).map((row) => row.import_key)),
    checkedSteps: new Set(
      questions.data.filter((row) => row.steps[0]?.verified).map((row) => row.import_key),
    ),
  };
}

export type LessonPreview =
  | { error: string }
  | {
      titles: string[];
      stepsCount: number;
      /** How many are already checked, and so won't change. */
      kept: number;
      skipped: Skipped[];
    };

export async function previewLessons(contents: string): Promise<LessonPreview> {
  const { team } = await requireEditor();
  const plan = await planUpload(await createClient(), team.id, contents);
  if (typeof plan === "string") return { error: plan };
  return {
    titles: plan.lessons.map((lesson) => lesson.title),
    stepsCount: plan.steps.length,
    kept: keptIn(plan),
    skipped: plan.skipped,
  };
}

const keptIn = (plan: Plan) =>
  plan.lessons.filter((lesson) => plan.checkedLessons.has(lesson.key)).length +
  plan.steps.filter((item) => plan.checkedSteps.has(item.question)).length;

export type LessonImport = { error: string } | { lessons: number; steps: number; kept: number };

export async function importLessons(contents: string): Promise<LessonImport> {
  const { team } = await requireEditor();
  const supabase = await createClient();
  // Check the file again: what arrives here might not be what was previewed.
  const plan = await planUpload(supabase, team.id, contents);
  if (typeof plan === "string") return { error: plan };

  const newLessons = plan.lessons.filter((lesson) => !plan.checkedLessons.has(lesson.key));
  const newSteps = plan.steps.filter((item) => !plan.checkedSteps.has(item.question));

  // "Upsert" = add the row, or update it if one with the same name is already there. If the
  // second save fails, that's safe: nothing is checked yet, so students can't see any of it.
  if (newLessons.length > 0) {
    const { error } = await supabase.from("lessons").upsert(
      newLessons.map(({ key, ...lesson }) => ({
        ...lesson,
        team_id: team.id,
        import_key: key,
        // If someone checked it in the last second, the text just changed: check it again.
        verified: false,
      })),
      { onConflict: "team_id,import_key" },
    );
    if (error) return { error: FAILED };
  }

  if (newSteps.length > 0) {
    const lessons = await supabase.from("lessons").select("id, import_key").eq("team_id", team.id);
    if (lessons.error) return { error: FAILED };
    const lessonIds = new Map(lessons.data.map((row) => [row.import_key, row.id]));
    const { error } = await supabase.from("question_steps").upsert(
      newSteps.map((item) => ({
        question_id: plan.questionIds.get(item.question),
        team_id: team.id,
        lesson_id: lessonIds.get(item.lesson),
        extra_lesson_id: item.extraLesson && lessonIds.get(item.extraLesson),
        steps: item.steps,
        easy_mistake: item.easyMistake,
        verified: false,
      })),
      { onConflict: "question_id" },
    );
    if (error) return { error: FAILED };
  }
  return { lessons: newLessons.length, steps: newSteps.length, kept: keptIn(plan) };
}

/** Marks one as checked or not. The database fills in who checked it and when. */
async function setChecked(
  table: "lessons" | "question_steps",
  idColumn: "id" | "question_id",
  id: string,
  checked: boolean,
): Promise<SaveResult> {
  const { team } = await requireEditor();
  if (!isId(id)) return { error: "Something went wrong. Please try again." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from(table)
    .update({ verified: checked === true })
    .eq(idColumn, id)
    .eq("team_id", team.id)
    .select(idColumn);
  if (error) return { error: "Something went wrong. Please try again." };
  return data.length === 0 ? { error: "This isn't here anymore." } : {};
}

export async function setLessonChecked(id: string, checked: boolean) {
  return setChecked("lessons", "id", id, checked);
}

export async function setStepsChecked(questionId: string, checked: boolean) {
  return setChecked("question_steps", "question_id", questionId, checked);
}
