import "server-only";
import type { Program } from "@/lib/programs";
import { createClient } from "@/lib/supabase/server";

// Real past tests a student can take whole (task 3.10). The database counts them: see
// supabase/migrations/*_real_tests.sql.

/** One real test in one division. */
export type RealTest = {
  id: string;
  name: string;
  divisionId: string;
  /** "mock" is an individual test, the kind a mock test copies. */
  mode: "mock" | "topic" | "ciphering";
  year: number | null;
  /** A practice test, not one from a contest. */
  isPrep: boolean;
  /** How many of its questions are checked and ready. */
  ready: number;
  /** How many the real one had, if we're missing some. */
  outOf: number | null;
  /** How many of the ready ones this student has had before, anywhere. */
  seen: number;
  /** They've handed it in this season, so this time would be a retake. */
  taken: boolean;
};

/** The parts of a test format that decide which real tests fit it. */
type Format = { question_count: number; real_test_minimum: number | null };

const LEVEL_ORDER = ["invitational", "regional", "statewide", "state_convention", "nationals"];

/**
 * Every real test of one contest with enough questions to take: newest year first, then in school-year order.
 * Pass the format for each kind, or null if there isn't one.
 */
export async function getRealTests(
  teamId: string,
  formats: Record<RealTest["mode"], Format | null>,
  program: Program = "famat",
): Promise<RealTest[]> {
  type Row = {
    id: string;
    name: string;
    division_id: string;
    mode: RealTest["mode"];
    level: string;
    year: number | null;
    month: number | null;
    ready: number;
    seen: number;
    last_number: number | null;
    taken: boolean;
  };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("real_tests", { target_team_id: teamId });
  if (error) throw new Error("Couldn't load the past tests.");

  // Invitationals first, then January to March, then State Convention and Nationals.
  const season = ({ level, month }: Row) => {
    if (level === "invitational") return 0;
    if (level === "state_convention") return 13;
    if (level === "nationals") return 14;
    return month ?? 15;
  };
  return (data as Row[])
    .filter(({ mode, ready, level }) => {
      if ((level === "amc") !== (program === "amc")) return false;
      const format = formats[mode];
      if (!format?.real_test_minimum || ready < format.real_test_minimum) return false;
      // A real ciphering round can be longer than our random ones. A written test can't.
      return mode === "ciphering" || ready <= format.question_count;
    })
    .sort(
      (a, b) =>
        (b.year ?? 0) - (a.year ?? 0) ||
        season(a) - season(b) ||
        LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level) ||
        a.name.localeCompare(b.name),
    )
    .map(({ id, name, division_id, mode, level, year, ready, seen, last_number, taken }) => {
      // Rounds come in different lengths, so theirs is the number on the last question.
      const full = mode === "ciphering" ? (last_number ?? 0) : (formats[mode]?.question_count ?? 0);
      return {
        id, name, divisionId: division_id, mode, year, ready, seen, taken,
        isPrep: level === "prep",
        outOf: ready < full ? full : null,
      };
    });
}
