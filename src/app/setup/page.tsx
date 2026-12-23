import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthPage } from "@/components/AuthPage";
import { SignOutButton } from "@/components/SignOutButton";
import { getAccount, getDivisions } from "@/lib/account";
import { SetupForm } from "./SetupForm";

export const metadata: Metadata = { title: "Set up your profile" };

// The first page after confirming your email. The other pages send you here until you have
// a name, a division and a team.
export default function SetupPage() {
  return (
    <AuthPage title="Set up your profile">
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Setup />
      </Suspense>
      {/* The menu is hidden here, so this is the only way out. */}
      <SignOutButton />
    </AuthPage>
  );
}

async function Setup() {
  const [account, divisions] = await Promise.all([getAccount(), getDivisions()]);
  if (account.displayName && account.division && account.team) redirect("/");
  return (
    <SetupForm
      // Next.js keeps visited pages in memory. The key gives each person a fresh form, so on
      // a shared computer nobody sees what the last student typed.
      key={account.userId}
      divisions={divisions}
      name={account.displayName ?? undefined}
      divisionId={account.division?.id}
      code={account.inviteCode}
      needsTeam={!account.team}
    />
  );
}
