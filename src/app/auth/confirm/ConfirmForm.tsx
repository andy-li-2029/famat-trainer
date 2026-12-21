"use client";

import { AuthForm } from "@/components/AuthForm";
import { confirmEmailLink } from "@/lib/auth-actions";

export function ConfirmForm({ tokenHash, type }: { tokenHash: string; type: "email" | "recovery" }) {
  return (
    <AuthForm
      action={confirmEmailLink}
      button={type === "recovery" ? "Pick a new password" : "Confirm my email"}
    >
      {() => (
        <>
          <input type="hidden" name="token_hash" value={tokenHash} />
          <input type="hidden" name="type" value={type} />
        </>
      )}
    </AuthForm>
  );
}
