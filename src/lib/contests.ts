// What a student can pick under "Contest" in free practice, in the order of the school year.
// Regionals and statewides in the same month cover the same topics, so they go together. The
// ids come from the database function private.contest().

export const CONTESTS = [
  { id: "invitational", name: "Invitationals (fall)" },
  { id: "month_1", name: "January regionals & statewides" },
  { id: "month_2", name: "February regionals & statewides" },
  { id: "month_3", name: "March regionals & statewides" },
  { id: "state_convention", name: "State Convention (April)" },
  { id: "nationals", name: "Nationals" },
  { id: "prep", name: "Prep tests" },
] as const;
