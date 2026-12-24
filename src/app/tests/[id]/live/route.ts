import { requireMember } from "@/lib/account";
import { getClock } from "@/lib/timed-set";
import { createClient } from "@/lib/supabase/server";

// What a test talks to while someone is taking it: check the clock, save an answer, hand in, quit.
//
// The rest of the app uses Server Actions for this kind of thing. Those wait in line, so one
// save stuck on bad Wi-Fi would hold up handing in the test. These don't.
//
// The database functions check whose test it is and whether there's time left.

type Context = RouteContext<"/tests/[id]/live">;

export async function GET(_: Request, { params }: Context) {
  const [{ userId }, { id }] = await Promise.all([requireMember(), params]);
  const clock = await getClock(userId, id);
  return clock ? Response.json(clock) : new Response(null, { status: 404 });
}

/**
 * Send {"position": 3, "answer": "B"} to save one answer (null clears it), or
 * {"handIn": {"3": "B"}} to hand in, with any answers that never got saved, or
 * {"quit": true} to stop without a score.
 */
export async function POST(request: Request, { params }: Context) {
  const [{ id }, body] = await Promise.all([params, request.json().catch(() => null)]);
  if (typeof body !== "object" || body === null) return new Response(null, { status: 400 });

  const supabase = await createClient();
  const run = () => {
    if ("quit" in body) return supabase.rpc("quit_set", { target_attempt_id: id });
    if ("handIn" in body) {
      return supabase.rpc("submit_set", { target_attempt_id: id, unsaved_answers: body.handIn });
    }
    return supabase.rpc("save_answer", {
      target_attempt_id: id,
      target_position: body.position,
      new_answer: body.answer ?? null,
    });
  };
  const { error } = await run();
  if (!error) return Response.json({ ok: true });

  // 409 = the test is over. 400 = trying again won't help. 503 = try again.
  if (/time_is_up|already_submitted|already_quit|attempt_not_found/.test(error.message)) {
    return new Response(null, { status: 409 });
  }
  const isBadRequest = /invalid_answer|question_not_found/.test(error.message);
  return new Response(null, { status: isBadRequest ? 400 : 503 });
}
