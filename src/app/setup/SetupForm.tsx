"use client";

import { AuthForm, TextField } from "@/components/AuthForm";
import { ProfileFields } from "@/components/ProfileFields";
import type { DivisionChoice } from "@/lib/account";
import { finishSetup } from "@/lib/profile-actions";

export function SetupForm({
  divisions,
  name,
  divisionId,
  code,
  needsTeam,
}: {
  divisions: DivisionChoice[];
  name?: string;
  divisionId?: string;
  code: string;
  /** False for someone who's already on a team and only has the rest left to do. */
  needsTeam: boolean;
}) {
  return (
    <AuthForm action={finishSetup} button="Start practicing">
      {(state) => (
        <>
          <ProfileFields
            divisions={divisions}
            name={state.name ?? name}
            divisionId={state.divisionId ?? divisionId}
          />
          {needsTeam && (
            <TextField
              label="Team invite code"
              name="code"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              hint={code ? "Filled in from when you signed up." : "8 letters and numbers"}
              defaultValue={state.code ?? code}
            />
          )}
        </>
      )}
    </AuthForm>
  );
}
