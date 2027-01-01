// The kinds of contest a test can come from ("prep" is a practice test, not a contest). These must match the check on the "level" column
// of the sources table, so adding one here needs a migration too. (practice-levels.ts is
// something else: how hard a question is.)

export const SOURCE_LEVELS = [
  "regional",
  "statewide",
  "state_convention",
  "nationals",
  "invitational",
  "amc",
  "prep",
] as const;
