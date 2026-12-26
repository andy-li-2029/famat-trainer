import "server-only";
import { isId } from "@/lib/question-bank";
import {
  GRADED_QUESTION_COLUMNS,
  toResult,
  type QuestionResult,
  type ResponseRow,
} from "@/lib/results";
import { createClient } from "@/lib/supabase/server";

// Reads the signed-in person's saved questions and folders (task 2.13). The database only ever
// gives out someone's own, so nothing here has to ask for a user.

export type Folder = { id: string; name: string };

/** For each saved question, the ids of the folders it's in. Not in here means not saved. */
export type SavedMap = Record<string, string[]>;

export const SAVED_PER_PAGE = 20;

/** Their folders, by name. */
export async function getFolders(): Promise<Folder[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("saved_folders")
    .select("id, name")
    .overrideTypes<Folder[], { merge: false }>();
  if (error) throw new Error("Couldn't load your folders.");
  return data.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
}

/** Which of these questions they've saved. */
export async function getSavedMap(questionIds: string[]): Promise<SavedMap> {
  if (questionIds.length === 0) return {};
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("saved_questions")
    .select("question_id, folders:saved_question_folders(folder_id)")
    .in("question_id", questionIds)
    .overrideTypes<
      { question_id: string; folders: { folder_id: string }[] }[],
      { merge: false }
    >();
  if (error) throw new Error("Couldn't load your saved questions.");
  return Object.fromEntries(
    data.map(({ question_id, folders }) => [question_id, folders.map((f) => f.folder_id)]),
  );
}

/** Whether they've saved anything yet. */
export async function hasSaved(): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("saved_questions").select("question_id").limit(1);
  if (error) throw new Error("Couldn't load your saved questions.");
  return data.length > 0;
}

export type SavedQuestion = Pick<QuestionResult, "answer" | "steps"> & {
  question: NonNullable<QuestionResult["question"]>;
};

/** One page of saved questions, newest first, from one folder or all of them. Ones a coach has
 *  unverified are left out until they're verified again. */
export async function getSavedPage(folderId: string | null, page: number) {
  if (folderId && !isId(folderId)) return { questions: [], count: 0 };
  const supabase = await createClient();
  const from = (page - 1) * SAVED_PER_PAGE;
  let query = supabase
    .from("saved_questions")
    .select(
      `question:questions!inner(${GRADED_QUESTION_COLUMNS})${
        folderId ? ", in_folder:saved_question_folders!inner(folder_id)" : ""
      }`,
      { count: "exact" },
    )
    // Coaches can see unverified questions too, but this list is the same for everyone.
    .eq("question.verified", true);
  if (folderId) query = query.eq("in_folder.folder_id", folderId);
  const { data, count, error } = await query
    .order("created_at", { ascending: false })
    .order("question_id")
    .range(from, from + SAVED_PER_PAGE - 1)
    .overrideTypes<{ question: NonNullable<ResponseRow["question"]> }[], { merge: false }>();
  // Asking for a page past the end. The address can say anything.
  if (error?.code === "PGRST103") return { questions: [], count: 0 };
  if (error) throw new Error("Couldn't load your saved questions.");

  const questions = data.flatMap(({ question: row }): SavedQuestion[] => {
    const { question, answer, steps } = toResult({
      position: 1, answer: null, is_correct: null, points: null, question: row,
    });
    return question ? [{ question, answer, steps }] : [];
  });
  return { questions, count: count ?? 0 };
}
