import { isPicturePath, PICTURE_BUCKET } from "@/lib/question-images";
import { createClient } from "@/lib/supabase/server";

// Sends one question picture. It fetches the file as whoever is signed in, so Supabase's rules
// decide. Going through our own site means there's no link that works for someone who isn't
// signed in, and school networks only have to allow one site.
export async function GET(
  _request: Request,
  { params }: RouteContext<"/question-images/[team]/[file]">,
) {
  const { team, file } = await params;
  const path = `${team}/${file}`;
  // The same answer for "no such picture" and "not yours", so nobody learns which it is.
  const notFound = new Response("Not found", {
    status: 404,
    headers: { "Cache-Control": "no-store" },
  });
  if (!isPicturePath(path)) return notFound;

  const supabase = await createClient();
  const { data } = await supabase.storage.from(PICTURE_BUCKET).download(path);
  if (!data) return notFound;
  return new Response(data, {
    headers: {
      "Content-Type": path.endsWith(".png") ? "image/png" : "image/jpeg",
      // "private": only this person's browser keeps a copy, never a server in between. A file
      // never changes (a new picture gets a new name), so the copy can't go out of date.
      "Cache-Control": "private, max-age=86400, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
