import type { Metadata } from "next";
import { AuthPage } from "@/components/AuthPage";
import { TextLink } from "@/components/AuthForm";
import { ForgotPasswordForm } from "./ForgotPasswordForm";

export const metadata: Metadata = { title: "Reset your password" };

export default function ForgotPasswordPage() {
  return (
    <AuthPage title="Reset your password">
      <p className="text-muted">We&apos;ll email you a link to pick a new one.</p>
      <ForgotPasswordForm />
      <TextLink href="/sign-in">Back to sign in</TextLink>
    </AuthPage>
  );
}
