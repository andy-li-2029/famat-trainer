import type { ChoiceLetter } from "@/lib/question";

// The browser's side of ./live/route.ts, plus a safe place for answers that aren't saved yet.

export type Answers = Record<string, ChoiceLetter | null>;

/** Give up on a request after this long and try again. Bad Wi-Fi can leave one hanging. */
const TIMEOUT_MS = 8000;

/** "over" = the test has ended. "retry" = no connection, or the server had a problem. */
export type SendResult = "ok" | "over" | "refused" | "retry";

export async function send(
  id: string,
  body: { position: number; answer: ChoiceLetter | null } | { handIn: Answers } | { quit: true },
): Promise<SendResult> {
  try {
    const response = await fetch(`/tests/${id}/live`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      // Signed out? Then we'd be sent to the sign-in page, which isn't an answer.
      redirect: "error",
    });
    if (response.ok) return "ok";
    if (response.status === 409) return "over";
    return response.status === 400 ? "refused" : "retry";
  } catch {
    return "retry";
  }
}

/** Asks the server how long is left. Null if it can't be reached. */
export async function askClock(
  id: string,
): Promise<{ over: boolean; secondsLeft: number } | null> {
  try {
    const response = await fetch(`/tests/${id}/live`, {
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "error",
    });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

// Answers that aren't saved yet are also kept in this browser tab, so refreshing the page
// during a Wi-Fi problem doesn't lose them. Closing the tab clears them.
const keyFor = (id: string) => `unsaved-answers-${id}`;

export function keepUnsaved(id: string, answers: Answers) {
  try {
    if (Object.keys(answers).length === 0) sessionStorage.removeItem(keyFor(id));
    else sessionStorage.setItem(keyFor(id), JSON.stringify(answers));
  } catch {
    // Some browsers block this. The answers are still on the page.
  }
}

export function findUnsaved(id: string): Answers {
  try {
    return JSON.parse(sessionStorage.getItem(keyFor(id)) ?? "{}");
  } catch {
    return {};
  }
}

// Whether to hide the timer. Kept in this browser, so it carries over to the next test.
const HIDE_TIMER_KEY = "famat-hide-timer";
const HIDE_TIMER_EVENT = "famat-hide-timer-change";
/** Used if the browser won't let us save the setting. */
let hiddenForNow = false;

export function isTimerHidden() {
  try {
    return localStorage.getItem(HIDE_TIMER_KEY) === "yes";
  } catch {
    return hiddenForNow;
  }
}

export function setTimerHidden(hidden: boolean) {
  hiddenForNow = hidden;
  try {
    if (hidden) localStorage.setItem(HIDE_TIMER_KEY, "yes");
    else localStorage.removeItem(HIDE_TIMER_KEY);
  } catch {
    // Can't save it: the button still works until the page is closed.
  }
  window.dispatchEvent(new Event(HIDE_TIMER_EVENT));
}

/** Calls onChange when the setting changes. Returns a function that stops watching. */
export function watchTimerHidden(onChange: () => void) {
  window.addEventListener(HIDE_TIMER_EVENT, onChange);
  return () => window.removeEventListener(HIDE_TIMER_EVENT, onChange);
}
