import "server-only";
import type { LessonText } from "@/lib/lesson-file";
import { ANSWER_COLUMNS, toCorrect, withLetters, type AnswerRow, type QuestionAnswer, type QuestionForDisplay } from "@/lib/question";
import { isId } from "@/lib/question-bank";
import { imagesForDisplay, type StoredImage } from "@/lib/question-images";
import { createClient } from "@/lib/supabase/server";

// Reads lessons and steps. The database decides who gets what: students only get checked
// ones, for questions they've been graded on. Coaches and site admins get all of them.

export type Lesson = LessonText & { id: string; verified: boolean };

/** A question worked step by step, with its answer. */
export type WorkedQuestion = {
  question: QuestionForDisplay;
  correct: QuestionAnswer["correct"] | null;
  /** Such as "Example Test 2099 #12". */
  label: string;
  steps: string;
  easyMistake: string | null;
  verified: boolean;
};

const LESSON = `id, title, big_idea, why_it_works, how_to_use_it, worked_example, watch_out_for,
  try_one, try_one_answer, drawings, verified`;
const STEPS = `steps, easy_mistake, verified,
  question:questions(id, source_detail, shared_stem, prompt, choices, images, source:sources(name),
    key:question_answers(${ANSWER_COLUMNS}))`;

// Two links go from steps to lessons (the main one and the extra one), so every query has to
// say which it means. These are the names the database gave them.
const MAIN_LESSON = "lessons!question_steps_lesson_id_team_id_fkey";
const EXTRA_LESSON = "lessons!question_steps_extra_lesson_id_team_id_fkey";
const STEPS_OF_LESSON = "question_steps!question_steps_lesson_id_team_id_fkey";

type StepsRow = {
  steps: string;
  easy_mistake: string | null;
  verified: boolean;
  question: {
    id: string;
    source_detail: string | null;
    shared_stem: string | null;
    prompt: string;
    choices: string[] | null;
    images: StoredImage[];
    source: { name: string };
    key: AnswerRow | null;
  };
};

const toWorked = ({ steps, easy_mistake, verified, question }: StepsRow): WorkedQuestion => ({
  question: {
    id: question.id,
    sharedStem: question.shared_stem,
    prompt: question.prompt,
    choices: withLetters(question.choices),
    images: imagesForDisplay(question.images),
  },
  correct: question.key && toCorrect(question.key),
  label: [question.source.name, question.source_detail].filter(Boolean).join(" "),
  steps,
  easyMistake: easy_mistake,
  verified,
});

/** One question's steps and lessons, or null if there are none this person may see. */
export async function getExplanation(teamId: string, questionId: string) {
  if (!isId(questionId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("question_steps")
    .select(`${STEPS}, lesson:${MAIN_LESSON}(${LESSON}), extra:${EXTRA_LESSON}(${LESSON})`)
    .eq("team_id", teamId)
    .eq("question_id", questionId)
    .maybeSingle()
    .overrideTypes<
      StepsRow & { lesson: Lesson | null; extra: Lesson | null },
      { merge: false }
    >();
  if (error) throw new Error("Couldn't load the lesson.");
  return data && { worked: toWorked(data), lesson: data.lesson, extra: data.extra };
}

export type LessonProgress = {
  id: string;
  title: string;
  verified: boolean;
  questions: number;
  /** How many things on its page still need checking: the lesson, and each question's steps. */
  left: number;
};

/** Every lesson the team has, with what's left to check. For coaches and site admins. */
export async function getLessonList(teamId: string): Promise<LessonProgress[]> {
  type Row = { id: string; title: string; verified: boolean; steps: { verified: boolean }[] };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lessons")
    .select(`id, title, verified, steps:${STEPS_OF_LESSON}(verified)`)
    .eq("team_id", teamId)
    .overrideTypes<Row[], { merge: false }>();
  if (error) throw new Error("Couldn't load the lessons.");
  return data
    .map(({ steps, ...lesson }) => ({
      ...lesson,
      questions: steps.length,
      left: (lesson.verified ? 0 : 1) + steps.filter((item) => !item.verified).length,
    }))
    .sort((a, b) => a.title.localeCompare(b.title, "en", { numeric: true }));
}

/** One lesson and every question that mainly uses it. For coaches and site admins. */
export async function getLessonToCheck(teamId: string, id: string) {
  if (!isId(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lessons")
    .select(`${LESSON}, uses:${STEPS_OF_LESSON}(${STEPS})`)
    .eq("team_id", teamId)
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<Lesson & { uses: StepsRow[] }, { merge: false }>();
  if (error) throw new Error("Couldn't load the lesson.");
  if (!data) return null;
  const { uses, ...lesson } = data;
  return {
    lesson,
    questions: uses
      .map(toWorked)
      .sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true })),
  };
}
