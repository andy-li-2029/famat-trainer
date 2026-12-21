"use client";

import { AuthForm, TextField } from "@/components/AuthForm";
import { signIn } from "@/lib/auth-actions";

export function SignInForm() {
  return (
    <AuthForm action={signIn} button="Sign in">
      {(state) => (
        <>
          <TextField label="Email" name="email" type="email" autoComplete="email" defaultValue={state.email} />
          <TextField label="Password" name="password" type="password" autoComplete="current-password" />
        </>
      )}
    </AuthForm>
  );
}
