"use server";

// Saving questions and sorting them into folders. The database only lets people change their
// own, and only save a question they've been graded on.

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/account";
import { FOLDER_NAME_LIMIT } from "@/lib/folder-names";
import { field, type FormState } from "@/lib/form-state";
import type { Folder } from "@/lib/saved";
import { createClient } from "@/lib/supabase/server";

export type SavedResult = { error?: string };

const WENT_WRONG = "Something went wrong. Please try again.";
const DUPLICATE = "23505"; // Postgres's code for "that's already there"

export async function setSaved(questionId: string, on: boolean): Promise<SavedResult> {
  await requireMember();
  const supabase = await createClient();
  const { error } = on
    ? await supabase.from("saved_questions").insert({ question_id: questionId })
    : await supabase.from("saved_questions").delete().eq("question_id", questionId);
  // Already saved, maybe on another device. That's what they wanted.
  return error && error.code !== DUPLICATE ? { error: WENT_WRONG } : {};
}

export async function setInFolder(
  questionId: string,
  folderId: string,
  on: boolean,
): Promise<SavedResult> {
  await requireMember();
  const supabase = await createClient();
  const { error } = on
    ? await supabase
        .from("saved_question_folders")
        .insert({ folder_id: folderId, question_id: questionId })
    : await supabase
        .from("saved_question_folders")
        .delete()
        .eq("folder_id", folderId)
        .eq("question_id", questionId);
  return error && error.code !== DUPLICATE ? { error: WENT_WRONG } : {};
}

/** What's wrong with a name, or what the database said about it. */
function nameProblem(name: string, error?: { code?: string; message: string } | null) {
  if (!name) return "Type a name for the folder.";
  if (name.length > FOLDER_NAME_LIMIT) {
    return `Folder names can be up to ${FOLDER_NAME_LIMIT} characters.`;
  }
  if (!error) return null;
  if (error.code === DUPLICATE) return "You already have a folder with that name.";
  if (error.message.includes("too_many_folders")) {
    return "You can have up to 30 folders. Delete one to make room.";
  }
  return WENT_WRONG;
}

/** Makes a folder and puts this question in it. */
export async function addFolderFor(
  questionId: string,
  typedName: string,
): Promise<{ folder?: Folder; error?: string }> {
  await requireMember();
  const name = typedName.trim();
  const problem = nameProblem(name);
  if (problem) return { error: problem };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("saved_folders")
    .insert({ name })
    .select("id, name")
    .single<Folder>();
  if (error) return { error: nameProblem(name, error) ?? WENT_WRONG };
  const filed = await setInFolder(questionId, data.id, true);
  return { folder: data, ...filed };
}

/** The "New folder" form on the Saved page. */
export async function createFolder(_: FormState, form: FormData): Promise<FormState> {
  await requireMember();
  const name = field(form, "new_name").trim();
  const problem = nameProblem(name);
  if (problem) return { name, error: problem };
  const supabase = await createClient();
  const { error } = await supabase.from("saved_folders").insert({ name });
  if (error) return { name, error: nameProblem(name, error) ?? WENT_WRONG };
  refresh();
  return { notice: `Made “${name}.”` };
}

export async function renameFolder(
  folderId: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  await requireMember();
  const name = field(form, "name").trim();
  const problem = nameProblem(name);
  if (problem) return { name, error: problem };
  const supabase = await createClient();
  const { error } = await supabase.from("saved_folders").update({ name }).eq("id", folderId);
  if (error) return { name, error: nameProblem(name, error) ?? WENT_WRONG };
  refresh();
  return { name, notice: "Renamed." };
}

/** Its questions stay saved. */
export async function deleteFolder(folderId: string): Promise<FormState> {
  await requireMember();
  const supabase = await createClient();
  const { error } = await supabase.from("saved_folders").delete().eq("id", folderId);
  if (error) return { error: WENT_WRONG };
  redirect("/saved");
}
