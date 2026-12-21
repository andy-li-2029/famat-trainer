import type { Metadata } from "next";
import { AuthPage } from "@/components/AuthPage";
import { TextLink } from "@/components/AuthForm";
import { SignUpForm } from "./SignUpForm";

export const metadata: Metadata = { title: "Make an account" };

export default function SignUpPage() {
  return (
    <AuthPage title="Make an account">
      <p className="text-muted">You need your team&apos;s invite code. Your coach has it.</p>
      <SignUpForm />
      <TextLink href="/sign-in">Already have an account? Sign in</TextLink>
    </AuthPage>
  );
}
