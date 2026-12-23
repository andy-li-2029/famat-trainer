// Must match the display_name rule on the `profiles` table, which has the final say.
export const MAX_NAME_LENGTH = 40;

/** Tidies a typed name: no spaces at the ends, and single spaces inside. */
export const cleanName = (typed: string) => typed.replace(/\s+/g, " ").trim();

/** What's wrong with a cleaned-up name, or null if it's fine. */
export function nameProblem(name: string) {
  // Asking for a letter or number stops blank-looking names on the leaderboard.
  if (!/[\p{L}\p{N}]/u.test(name)) return "Type a name with at least one letter or number.";
  // [...name] counts an emoji as one character, the way the database does.
  if ([...name].length > MAX_NAME_LENGTH) return `Use ${MAX_NAME_LENGTH} characters or fewer.`;
  return null;
}
