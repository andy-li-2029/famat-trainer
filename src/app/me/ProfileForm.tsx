"use client";

import { AuthForm } from "@/components/AuthForm";
import { RadioCards } from "@/components/RadioCards";
import { ProfileFields } from "@/components/ProfileFields";
import type { DivisionChoice } from "@/lib/account";
import { updateProfile } from "@/lib/profile-actions";

export function ProfileForm({
  divisions,
  name,
  divisionId,
  amcLevels,
  amcLevelId,
}: {
  divisions: DivisionChoice[];
  name: string;
  divisionId: string;
  /** Empty while AMC is switched off. */
  amcLevels: DivisionChoice[];
  /** Empty means it follows their division. */
  amcLevelId: string;
}) {
  return (
    <AuthForm action={updateProfile} button="Save">
      {(state) => (
        <>
          <ProfileFields
            divisions={divisions}
            name={state.name ?? name}
            divisionId={state.divisionId ?? divisionId}
          />
          {amcLevels.length > 0 && (
            <RadioCards
              legend="AMC level"
              name="amc_level"
              selected={state.amcLevelId ?? amcLevelId}
              cards={[
                { value: "", label: "Automatic", note: "Goes by your division" },
                ...amcLevels.map(({ id, name: level }) => ({ value: id, label: level, note: "Always this one" })),
              ]}
            />
          )}
        </>
      )}
    </AuthForm>
  );
}
