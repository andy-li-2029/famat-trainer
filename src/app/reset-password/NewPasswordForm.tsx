"use client";

import { AuthForm, TextField } from "@/components/AuthForm";
import { setNewPassword } from "@/lib/auth-actions";
import { MIN_PASSWORD_LENGTH } from "@/lib/password";

export function NewPasswordForm() {
  return (
    <AuthForm action={setNewPassword} button="Save password">
      {() => (
        <TextField
          label="New password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          hint={`At least ${MIN_PASSWORD_LENGTH} characters`}
        />
      )}
    </AuthForm>
  );
}
