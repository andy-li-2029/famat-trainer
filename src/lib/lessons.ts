import "server-only";
import type { LessonText } from "@/lib/lesson-file";
import { ANSWER_COLUMNS, toCorrect, withLetters, type AnswerRow, type QuestionAnswer, type QuestionForDisplay } from "@/lib/question";
import { isId } from "@/lib/question-bank";
import { imagesForDisplay, type StoredImage } from "@/lib/question-images";
import { createClient } from "@/lib/supabase/server";

// Reads lessons and steps. The database decides who gets what: students only get checked
// ones. They can open any long lesson, and a short one after a question that uses it. Coaches and site admins get all of them.

/** A short lesson has a big idea and other parts. A long one has all its words in `body`. */
export type Lesson = Omit<LessonText, "big_idea"> & {
  id: string;
  verified: boolean;
  big_idea: string | null;
  body: string | null;
};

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

const LESSON = `id, title, body, big_idea, why_it_works, how_to_use_it, worked_example, watch_out_for,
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
  /** It has its own page, for everyone. */
  isLong: boolean;
  /** How many things on its page still need checking: the lesson, and each question's steps. */
  left: number;
};

/** Every lesson the team has, with what's left to check. For coaches and site admins. */
export async function getLessonList(teamId: string): Promise<LessonProgress[]> {
  type Row = { id: string; title: string; verified: boolean; division: { division_id: string }[]; steps: { verified: boolean }[] };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lessons")
    .select(`id, title, verified, division:lesson_topics(division_id), steps:${STEPS_OF_LESSON}(verified)`)
    .eq("team_id", teamId)
    .overrideTypes<Row[], { merge: false }>();
  if (error) throw new Error("Couldn't load the lessons.");
  return data
    .map(({ steps, division, ...lesson }) => ({
      ...lesson,
      isLong: division.length > 0,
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

/** Long lessons under one topic of a division. */
export type LessonTopic = {
  id: string;
  name: string;
  lessons: { id: string; title: string; verified: boolean }[];
};

/** The long lessons this person may read in one division, by topic. */
export async function getLibrary(teamId: string, divisionId: string): Promise<LessonTopic[]> {
  type Row = { topic: { id: string; name: string } | null; lesson: LessonTopic["lessons"][number] };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lesson_topics")
    .select("topic:topics(id, name), lesson:lessons!inner(id, title, verified)")
    .eq("division_id", divisionId)
    .eq("lesson.team_id", teamId)
    .not("lesson.body", "is", null)
    .overrideTypes<Row[], { merge: false }>();
  if (error) throw new Error("Couldn't load the lessons.");
  const topics = new Map<string, LessonTopic>();
  for (const { topic, lesson } of data) {
    if (!topic) continue;
    const found = topics.get(topic.id) ?? { ...topic, lessons: [] };
    found.lessons.push(lesson);
    topics.set(topic.id, found);
  }
  for (const { lessons } of topics.values()) lessons.sort((a, b) => a.title.localeCompare(b.title));
  return [...topics.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Whether there's any long lesson this person may read, so links to an empty page stay hidden. */
export async function hasLibrary(teamId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lessons")
    .select("id")
    .eq("team_id", teamId)
    .not("body", "is", null)
    .limit(1);
  if (error) throw new Error("Couldn't load the lessons.");
  return data.length > 0;
}

/** One long lesson and where it's listed, or null if this person can't see it. */
export async function getLibraryLesson(teamId: string, id: string) {
  if (!isId(id)) return null;
  type Place = { division: { id: string; name: string } | null; topic: { id: string; name: string } | null };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lessons")
    .select(`${LESSON}, places:lesson_topics(division:divisions(id, name), topic:topics(id, name))`)
    .eq("team_id", teamId)
    .eq("id", id)
    .not("body", "is", null)
    .maybeSingle()
    .overrideTypes<Lesson & { places: Place[] }, { merge: false }>();
  if (error) throw new Error("Couldn't load the lesson.");
  if (!data) return null;
  const { places, ...lesson } = data;
  return {
    lesson,
    places: places.flatMap(({ division, topic }) => (division && topic ? [{ division, topic }] : [])),
  };
}
