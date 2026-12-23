import { TextField } from "@/components/AuthForm";
import type { DivisionChoice } from "@/lib/account";
import { MAX_NAME_LENGTH } from "@/lib/display-name";

/** Name and division. The setup page and the Me page both use these. */
export function ProfileFields({
  divisions,
  name,
  divisionId,
}: {
  divisions: DivisionChoice[];
  name?: string;
  divisionId?: string;
}) {
  return (
    <>
      <TextField
        label="Display name"
        name="name"
        autoComplete="nickname"
        maxLength={MAX_NAME_LENGTH}
        hint="Your teammates see this on the leaderboard."
        defaultValue={name}
      />
      {/* Real radio buttons inside labels, so keyboards and screen readers just work. */}
      <fieldset>
        <legend className="font-semibold">Division</legend>
        <p className="mb-2 text-sm text-muted">Change it anytime. You can practice any of them.</p>
        <div className="grid grid-cols-2 gap-2">
          {divisions.map((division) => (
            <label
              key={division.id}
              className="flex min-h-14 cursor-pointer flex-col justify-center rounded-lg border border-line bg-surface px-3 py-2 has-checked:border-accent has-checked:bg-accent has-checked:text-on-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
            >
              <input
                type="radio"
                name="division"
                value={division.id}
                required
                defaultChecked={division.id === divisionId}
                className="sr-only"
              />
              <span className="font-semibold">{division.name}</span>
              {/* "Theta" means nothing to a new student, so say which class it is. */}
              {division.course && division.course !== division.name && (
                <span className="text-sm">{division.course}</span>
              )}
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}
