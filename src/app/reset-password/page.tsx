import type { Metadata } from "next";
import { AuthPage } from "@/components/AuthPage";
import { NewPasswordForm } from "./NewPasswordForm";

export const metadata: Metadata = { title: "Pick a new password" };

// The emailed link signs you in and then brings you here.
export default function ResetPasswordPage() {
  return (
    <AuthPage title="Pick a new password">
      <NewPasswordForm />
    </AuthPage>
  );
}
