"use client";

import { AuthForm, TextField } from "@/components/AuthForm";
import { sendPasswordReset } from "@/lib/auth-actions";

export function ForgotPasswordForm() {
  return (
    <AuthForm
      action={sendPasswordReset}
      button="Email me a link"
      sentMessage={
        <>
          <p className="font-semibold">Check your email</p>
          <p className="mt-1">
            If that address has an account, a link is on its way. Look in your spam folder too.
          </p>
        </>
      }
    >
      {(state) => (
        <TextField label="Email" name="email" type="email" autoComplete="email" defaultValue={state.email} />
      )}
    </AuthForm>
  );
}
