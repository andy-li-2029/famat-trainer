"use server";

// Server Actions for question pictures. Each one checks who's asking, because anyone can call
// a Server Action directly. The database's and the bucket's rules (RLS) check again.

import { requireEditor } from "@/lib/account";
import { getQuestion } from "@/lib/question-bank";
import {
  isPicturePath,
  MAX_PICTURE_BYTES,
  MAX_PICTURES,
  PICTURE_BUCKET,
  type StoredImage,
} from "@/lib/question-images";
import { createClient } from "@/lib/supabase/server";

const TRY_AGAIN = { error: "Something went wrong. Please try again." };
const GONE = { error: "This question isn't in the bank anymore." };

/** Looks at the first few bytes, because a file's name and type can say anything. */
function pictureType(bytes: Uint8Array) {
  const startsWith = (...start: number[]) => start.every((byte, i) => bytes[i] === byte);
  if (startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) {
    return { ending: "png", type: "image/png" };
  }
  if (startsWith(0xff, 0xd8, 0xff)) return { ending: "jpg", type: "image/jpeg" };
  return null;
}

/** Stores one picture (form field "picture"). It isn't on any question yet. */
export async function uploadPicture(form: FormData): Promise<{ path: string } | { error: string }> {
  const { team } = await requireEditor();
  const file = form.get("picture");
  if (!(file instanceof File) || file.size === 0) return { error: "Pick a picture first." };
  if (file.size > MAX_PICTURE_BYTES) return { error: "This picture is too big." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = pictureType(bytes);
  if (!kind) return { error: "Pictures must be PNG or JPEG." };

  const path = `${team.id}/${crypto.randomUUID()}.${kind.ending}`;
  const supabase = await createClient();
  const { error } = await supabase.storage
    .from(PICTURE_BUCKET)
    .upload(path, bytes, { contentType: kind.type });
  return error ? TRY_AGAIN : { path };
}

export type PicturesResult = { images: StoredImage[] } | { error: string };

/**
 * Puts a picture (form field "picture") on a question, at the end or in place of an old one.
 * Like any other edit, it unverifies the question until someone checks it again.
 */
export async function savePicture(
  questionId: string,
  form: FormData,
  replaces?: string,
): Promise<PicturesResult> {
  const { team } = await requireEditor();
  const question = await getQuestion(team.id, questionId);
  if (!question) return GONE;
  const old = question.images;
  if (replaces !== undefined && !old.some(({ path }) => path === replaces)) {
    return { error: "That picture was already changed. Reload the page to see it." };
  }
  if (replaces === undefined && old.length >= MAX_PICTURES) {
    return { error: `A question can have up to ${MAX_PICTURES} pictures.` };
  }

  const added = await uploadPicture(form);
  if ("error" in added) return added;
  const picture = { path: added.path };
  const images =
    replaces === undefined
      ? [...old, picture]
      : old.map((image) => (image.path === replaces ? picture : image));
  // The question changes before any file is deleted, so it never lists a missing picture.
  const saved = await setImages(questionId, images);
  await deleteFile("error" in saved ? added.path : replaces);
  return saved;
}

export async function removePicture(questionId: string, path: string): Promise<PicturesResult> {
  const { team } = await requireEditor();
  const question = await getQuestion(team.id, questionId);
  if (!question) return GONE;
  const images = question.images.filter((image) => image.path !== path);
  if (images.length === question.images.length) return { images }; // already gone
  const saved = await setImages(questionId, images);
  if (!("error" in saved)) await deleteFile(path);
  return saved;
}

async function setImages(questionId: string, images: StoredImage[]): Promise<PicturesResult> {
  const { team } = await requireEditor();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("questions")
    .update({ images, verified: false })
    .eq("id", questionId)
    .eq("team_id", team.id)
    .select("id");
  if (error) return TRY_AGAIN;
  return data.length === 0 ? GONE : { images };
}

/** If this fails, a file nobody can find is left behind, which does no harm. */
async function deleteFile(path: string | undefined) {
  if (!isPicturePath(path)) return;
  const supabase = await createClient();
  await supabase.storage.from(PICTURE_BUCKET).remove([path]);
}
