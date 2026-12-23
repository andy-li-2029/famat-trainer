import type { Metadata } from "next";
import { Suspense } from "react";
import { SignOutButton } from "@/components/SignOutButton";
import { ThemePicker } from "@/components/ThemePicker";
import { getDivisions, requireMember } from "@/lib/account";
import { ProfileForm } from "./ProfileForm";

export const metadata: Metadata = { title: "Me" };

export default function MePage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Me</h1>
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Profile</h2>
        <Suspense fallback={<p className="text-muted">Loading…</p>}>
          <Profile />
        </Suspense>
      </section>
      <ThemePicker />
      <SignOutButton />
    </div>
  );
}

async function Profile() {
  const [member, divisions] = await Promise.all([requireMember(), getDivisions()]);
  return (
    <>
      <p className="text-muted">
        {member.role === "coach" ? "Coach" : "Student"} on {member.team.name}
      </p>
      <ProfileForm
        key={member.userId} // a fresh form for each person (see setup/page.tsx)
        divisions={divisions}
        name={member.displayName}
        divisionId={member.division.id}
      />
    </>
  );
}
