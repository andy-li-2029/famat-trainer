// The two contests the app has questions for. Each division belongs to one of them: Theta is FAMAT,
// "AMC 10" is AMC. The database keeps them apart (supabase/migrations/*_amc.sql).

export type Program = "famat" | "amc";

/** Which one a page's address asks for: "/tests?contest=amc". Anything else is FAMAT. */
export const programFrom = (contest: string | string[] | undefined): Program =>
  contest === "amc" ? "amc" : "famat";
