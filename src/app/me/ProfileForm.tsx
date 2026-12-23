"use client";

import { AuthForm } from "@/components/AuthForm";
import { ProfileFields } from "@/components/ProfileFields";
import type { DivisionChoice } from "@/lib/account";
import { updateProfile } from "@/lib/profile-actions";

export function ProfileForm({
  divisions,
  name,
  divisionId,
}: {
  divisions: DivisionChoice[];
  name: string;
  divisionId: string;
}) {
  return (
    <AuthForm action={updateProfile} button="Save">
      {(state) => (
        <ProfileFields
          divisions={divisions}
          name={state.name ?? name}
          divisionId={state.divisionId ?? divisionId}
        />
      )}
    </AuthForm>
  );
}
