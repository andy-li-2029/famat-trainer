"use client";

import { AuthForm, TextField } from "@/components/AuthForm";
import { signUp } from "@/lib/auth-actions";
import { MIN_PASSWORD_LENGTH } from "@/lib/password";

export function SignUpForm() {
  return (
    <AuthForm
      action={signUp}
      button="Make account"
      sentMessage={
        <>
          <p className="font-semibold">Check your email</p>
          <p className="mt-1">
            We sent you a link to finish signing up. If it isn&apos;t there in a few minutes,
            look in your spam folder. Already had an account? Then we didn&apos;t send
            anything; just sign in.
          </p>
        </>
      }
    >
      {(state) => (
        <>
          <TextField
            label="Team invite code"
            name="code"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            hint="8 letters and numbers"
            defaultValue={state.code}
          />
          <TextField
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            hint="Use your personal email"
            defaultValue={state.email}
          />
          <TextField
            label="Password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={MIN_PASSWORD_LENGTH}
            hint={`At least ${MIN_PASSWORD_LENGTH} characters`}
          />
        </>
      )}
    </AuthForm>
  );
}
