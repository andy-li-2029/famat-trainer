// The browser's side of ./live/route.ts.

/** Give up on a request after this long and try again. Bad Wi-Fi can leave one hanging. */
const TIMEOUT_MS = 6000;
const RETRY_MS = 1000;
export const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

type Body =
  | { ready: number }
  | { position: number; answer: string }
  | { timeUp: true }
  | { stop: true };

/** "locked" = they have a test going. "refused" = trying again won't help. */
export type SendResult = "ok" | "locked" | "refused";

/** Keeps trying until the app answers. The database ignores repeats, so that's safe. */
export async function send(id: string, body: Body, onTrouble: () => void): Promise<SendResult> {
  while (true) {
    try {
      const response = await fetch(`/tests/ciphering/${id}/live`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        // Signed out? Then we'd be sent to the sign-in page, which isn't an answer.
        redirect: "error",
      });
      // 404 = they moved on in another tab. Drawing the page again shows where they are.
      if (response.ok || response.status === 404) return "ok";
      if (response.status === 409) return "locked";
      if (response.status === 400) return "refused";
      if (!("timeUp" in body)) onTrouble();
    } catch {
      onTrouble();
    }
    await wait(RETRY_MS);
  }
}
