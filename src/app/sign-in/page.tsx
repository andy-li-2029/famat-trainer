import type { Metadata } from "next";
import { AuthPage } from "@/components/AuthPage";
import { TextLink } from "@/components/AuthForm";
import { SignInForm } from "./SignInForm";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <AuthPage title="Sign in">
      <SignInForm />
      <div className="flex flex-col">
        <TextLink href="/forgot-password">Forgot your password?</TextLink>
        <TextLink href="/sign-up">New here? Make an account</TextLink>
      </div>
    </AuthPage>
  );
}
