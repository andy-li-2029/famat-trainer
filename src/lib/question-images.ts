// Pictures that go with questions. The files are in Supabase Storage, in a private bucket, and
// each question lists its own in the database. The rules for who may open one are in
// supabase/migrations/..._question_pictures.sql.

export const PICTURE_BUCKET = "question-images";

/** The bucket refuses anything bigger, and so does a Server Action. */
export const MAX_PICTURE_BYTES = 900_000;

/** More than any question needs, and few enough to keep a page light. */
export const MAX_PICTURES = 4;

/** What a file picker offers. Every picture is redrawn as PNG or JPEG before it's sent. */
export const PICTURE_TYPES = "image/png,image/jpeg,image/webp";

/** One picture as the database stores it. The path is "<team id>/<random id>.png". */
export type StoredImage = { path: string; alt?: string };

const UUID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const PATH = new RegExp(`^(${UUID})/${UUID}\\.(png|jpg)$`);

/** Whether this is a picture's path, in this team's folder if you give a team. */
export function isPicturePath(path: unknown, teamId?: string): path is string {
  const match = typeof path === "string" ? PATH.exec(path) : null;
  return match !== null && (teamId === undefined || match[1] === teamId);
}

/** Where the browser gets each picture: our own page, which checks who's asking. */
export const imagesForDisplay = (images: StoredImage[]) =>
  images.map(({ path, alt }) => ({ src: `/question-images/${path}`, alt }));
