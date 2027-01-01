import type { Metadata } from "next";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { LookPicker } from "@/components/LookPicker";
import { SignOutButton } from "@/components/SignOutButton";
import { canEditQuestions, getDivisions, getPickedAmcLevel, requireMember } from "@/lib/account";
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
      <LookPicker />
      <SignOutButton />
    </div>
  );
}

async function Profile() {
  const [member, divisions, amcLevels] = await Promise.all([
    requireMember(),
    getDivisions(),
    getDivisions("amc"),
  ]);
  const [isEditor, amc] = await Promise.all([
    canEditQuestions(member),
    amcLevels.length > 0 ? getPickedAmcLevel(member) : null,
  ]);
  return (
    <>
      <p className="text-muted">
        {member.role === "coach" ? "Coach" : "Student"} on {member.team.name}
      </p>
      {isEditor && (
        <div className="flex flex-wrap gap-x-6">
          <TextLink href="/coach">Team progress</TextLink>
          <TextLink href="/team">Team</TextLink>
          <TextLink href="/questions">Question bank</TextLink>
          <TextLink href="/questions/upload">Upload questions</TextLink>
          <TextLink href="/lessons">Check lessons</TextLink>
        </div>
      )}
      <ProfileForm
        key={member.userId} // a fresh form for each person (see setup/page.tsx)
        divisions={divisions}
        name={member.displayName}
        divisionId={member.division.id}
        amcLevels={amcLevels}
        amcLevelId={amc ?? ""}
      />
    </>
  );
}
