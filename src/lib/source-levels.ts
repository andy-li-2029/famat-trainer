// The kinds of contest a question can come from. (practice-levels.ts is something else: how
// hard a question is.) The ids must match the check on the "level" column of the sources
// table, so adding one here needs a migration too.

export const SOURCE_LEVELS = [
  { id: "regional", name: "Regionals" },
  { id: "statewide", name: "Statewides" },
  { id: "state_convention", name: "State Convention" },
  { id: "nationals", name: "Nationals" },
  { id: "invitational", name: "Invitationals" },
] as const;
