"use server";

// Server Actions: functions a form can call that run on our server, never in the browser.
// Never log anything in this file; it handles emails and passwords.

import type { AuthError } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { MIN_PASSWORD_LENGTH } from "@/lib/password";
import { createClient } from "@/lib/supabase/server";

/** What a form gets back. `email` and `code` refill the form after a mistake. */
export type AuthFormState = {
  error?: string;
  sent?: boolean;
  email?: string;
  code?: string;
};

/** A text field from the form. Forms can be faked, so never trust that it's there. */
function field(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

/** Where the link in an email should lead: this same site, whichever one it is. */
async function confirmPageUrl() {
  const origin = (await headers()).get("origin");
  return origin ? `${origin}/auth/confirm` : undefined;
}

/** Turns Supabase's error into something a student can act on. */
function explain(error: AuthError) {
  // From our own check in the database (see the require_invite_code migration).
  if (error.message.includes("invalid_invite_code")) {
    return "That invite code doesn't work. Check it, or ask your coach for the current one.";
  }
  switch (error.code) {
    case "invalid_credentials":
      return "Wrong email or password.";
    case "email_address_invalid":
    case "validation_failed":
      return "That email address doesn't look right.";
    case "weak_password":
      return `Pick a stronger password, at least ${MIN_PASSWORD_LENGTH} characters.`;
    case "same_password":
      return "That's already your password. Pick a new one.";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return "Too many tries right now. Wait a few minutes, then try again.";
    default:
      return "Something went wrong. Please try again.";
  }
}

export async function signUp(_: AuthFormState, form: FormData): Promise<AuthFormState> {
  const email = field(form, "email").trim();
  const code = field(form, "code").trim();
  const password = field(form, "password");
  if (password.length < MIN_PASSWORD_LENGTH) {
    return { error: `Use at least ${MIN_PASSWORD_LENGTH} characters for your password.`, email, code };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      // Saved with the login. The database checks it before making the account, and the
      // joining step (task 1.6) reads it so nobody types it twice.
      data: { invite_code: code },
      emailRedirectTo: await confirmPageUrl(),
    },
  });
  if (error) return { error: explain(error), email, code };
  // Only happens if email confirmation is switched off in Supabase.
  if (data.session) redirect("/");
  // The same answer even if the email already has an account, so that nobody can use this
  // form to find out who has one.
  return { sent: true, email };
}

export async function signIn(_: AuthFormState, form: FormData): Promise<AuthFormState> {
  const email = field(form, "email").trim();
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password: field(form, "password"),
  });

  if (error?.code === "email_not_confirmed") {
    // The first email may be lost or too old, so send another.
    const { error: resendError } = await supabase.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: await confirmPageUrl() },
    });
    return {
      error: resendError
        ? "Confirm your email first. Look for our message, and check your spam folder."
        : "Confirm your email first. We just sent you a new link.",
      email,
    };
  }
  if (error) return { error: explain(error), email };
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  // "local" signs out this device only, not the person's phone as well.
  await supabase.auth.signOut({ scope: "local" });
  redirect("/sign-in");
}

export async function sendPasswordReset(_: AuthFormState, form: FormData): Promise<AuthFormState> {
  const email = field(form, "email").trim();
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: await confirmPageUrl(),
  });
  if (error) return { error: explain(error), email };
  // Supabase says "OK" whether or not the account exists. So do we.
  return { sent: true, email };
}

/** Runs when someone presses the button on the page an emailed link opens. */
export async function confirmEmailLink(_: AuthFormState, form: FormData): Promise<AuthFormState> {
  const type = field(form, "type");
  const isReset = type === "recovery";
  if (!isReset && type !== "email") return { error: "This link isn't complete." };

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({
    type: isReset ? "recovery" : "email",
    token_hash: field(form, "token_hash"),
  });
  if (error) {
    return {
      error: isReset
        ? "This link is too old or was already used. Ask for a new one."
        : "This link is too old or was already used. Try signing in; if you still need to confirm, we'll send a new link.",
    };
  }
  redirect(isReset ? "/reset-password" : "/");
}

export async function setNewPassword(_: AuthFormState, form: FormData): Promise<AuthFormState> {
  const password = field(form, "password");
  if (password.length < MIN_PASSWORD_LENGTH) {
    return { error: `Use at least ${MIN_PASSWORD_LENGTH} characters for your password.` };
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: explain(error) };
  redirect("/");
}
