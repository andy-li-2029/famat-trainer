import { MAX_PICTURE_BYTES } from "@/lib/question-images";

// Runs in the browser, before a picture is sent.

/** Sharp on any phone or laptop at the size we show pictures. */
const MAX_SIDE = 1200;
/** Above this, a PNG is probably a photo, and JPEG makes those much smaller. */
const BIG_PNG = 300_000;

const save = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85));

/**
 * Redraws a picture so it's small and loads fast. Redrawing also drops everything hidden in a
 * photo, such as where it was taken. Null means it isn't a picture this browser can open.
 */
export async function shrinkPicture(file: Blob): Promise<Blob | null> {
  const picture = await createImageBitmap(file).catch(() => null);
  if (!picture) return null;
  const scale = Math.min(1, MAX_SIDE / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const pen = canvas.getContext("2d");
  if (!pen) return null;
  // Diagrams are dark ink for white paper, and JPEG would turn see-through parts black.
  pen.fillStyle = "white";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();

  const png = await save(canvas, "image/png");
  if (png && png.size <= BIG_PNG) return png;
  const jpeg = await save(canvas, "image/jpeg");
  const smallest = [png, jpeg].filter((blob) => blob !== null).sort((a, b) => a.size - b.size)[0];
  return smallest && smallest.size <= MAX_PICTURE_BYTES ? smallest : null;
}
