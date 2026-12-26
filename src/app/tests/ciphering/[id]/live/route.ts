import { createClient } from "@/lib/supabase/server";
import { keyFor } from "@/lib/typed-answer.ts";
import { TypingError } from "@/lib/typed-math.ts";

// What a ciphering round talks to. It isn't a Server Action for the same reason as in
// ../../../[id]/live/route.ts: one request stuck on bad Wi-Fi shouldn't hold up the next.
//
// The database functions check whose round it is and how much time went by. Every one of these
// is safe to send twice, so the page can just keep trying.

/**
 * Send {"ready": 3} to open question 3 and start its clock, {"position": 3, "answer": "1/2"} for
 * the one try, {"timeUp": true} once the clock hits zero, or {"stop": true} to end the round.
 */
export async function POST(request: Request, { params }: RouteContext<"/tests/ciphering/[id]/live">) {
  const [{ id }, body] = await Promise.all([params, request.json().catch(() => null)]);
  if (typeof body !== "object" || body === null) return new Response(null, { status: 400 });

  const supabase = await createClient();
  const round = { target_attempt_id: id };
  const run = async () => {
    if ("ready" in body) {
      return supabase.rpc("open_ciphering", { ...round, target_position: body.ready });
    }
    if ("stop" in body) return supabase.rpc("stop_ciphering", round);
    if ("timeUp" in body) return supabase.rpc("check_ciphering", round);
    return supabase.rpc("answer_ciphering", {
      ...round,
      target_position: body.position,
      new_answer: body.answer,
      new_key: keyFor(String(body.answer)),
    });
  };

  try {
    const { data, error } = await run();
    // Still a moment left on the database's clock, so ask again.
    if (!error && "timeUp" in body && data !== null) return new Response(null, { status: 503 });
    if (!error) return Response.json({ ok: true });
    // 409 = finish your test first. 404 = the page is out of date. 400 = trying again won't help.
    if (error.message.includes("test_in_progress")) return new Response(null, { status: 409 });
    if (/not_found/.test(error.message)) return new Response(null, { status: 404 });
    return new Response(null, { status: error.message.includes("invalid_answer") ? 400 : 503 });
  } catch (error) {
    // The box already checks what they type, so this only happens if someone skips the page.
    if (error instanceof TypingError) return new Response(null, { status: 400 });
    throw error;
  }
}
