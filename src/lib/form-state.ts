// Shared by every form that saves through a Server Action.

/** What a form gets back. Everything except the messages refills it after a mistake. */
export type FormState = {
  error?: string;
  /** Good news to show above the button, such as "Saved." */
  notice?: string;
  /** An email is on its way, so show the "check your email" message instead of the form. */
  sent?: boolean;
  email?: string;
  code?: string;
  name?: string;
  divisionId?: string;
  level?: string;
  topicId?: string;
  /** A test's id, or a whole level such as "regional". */
  source?: string;
  onlyMissed?: boolean;
};

/** A text field from the form. Forms can be faked, so never trust that it's there. */
export function field(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}
