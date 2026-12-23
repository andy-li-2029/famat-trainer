"use client";

import Link from "next/link";
import { useActionState, type ReactNode } from "react";
import type { FormState } from "@/lib/form-state";

// The pieces the sign-in, setup and profile forms share: a form that shows errors and a
// busy button, a labelled text box, and a text link.

export function AuthForm({
  action,
  button,
  sentMessage,
  children,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  button: string;
  /** Shown instead of the form once an email is on its way. */
  sentMessage?: ReactNode;
  /** The text boxes. Gets the last answer, so it can refill them after a mistake. */
  children: (state: FormState) => ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, {});

  if (state.sent) {
    return (
      <div role="status" className="rounded-lg border border-line bg-surface p-4">
        {sentMessage}
      </div>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {children(state)}
      {/* role="alert" makes screen readers say the error as soon as it appears. */}
      {state.error && (
        <p role="alert" className="rounded-lg border border-wrong bg-surface p-3 text-wrong">
          {state.error}
        </p>
      )}
      {state.notice && <p role="status">{state.notice}</p>}
      <button
        type="submit"
        disabled={pending}
        className="min-h-11 rounded-lg bg-accent px-4 font-semibold text-on-accent disabled:opacity-60"
      >
        {pending ? "One moment…" : button}
      </button>
    </form>
  );
}

export function TextField({
  label,
  hint,
  ...input
}: { label: string; name: string; hint?: string } & React.ComponentProps<"input">) {
  const hintId = `${input.name}-hint`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={input.name} className="font-semibold">
        {label}
      </label>
      {/* text-base (16px): iPhones zoom the page in if a text box is any smaller. */}
      <input
        id={input.name}
        required
        aria-describedby={hint ? hintId : undefined}
        className="min-h-11 rounded-lg border border-muted bg-surface px-3 text-base"
        {...input}
      />
      {hint && (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center text-accent underline">
      {children}
    </Link>
  );
}
