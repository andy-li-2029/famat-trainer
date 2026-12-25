// The kinds of contest a question can come from. The ids match the "level" column of the
// sources table. (practice-levels.ts is something else: how hard a question is.)

export const SOURCE_LEVELS = [
  { id: "regional", name: "Regionals" },
  { id: "statewide", name: "Statewides" },
  { id: "state_convention", name: "State Convention" },
  { id: "nationals", name: "Nationals" },
] as const;
