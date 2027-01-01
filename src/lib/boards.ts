import type { LeaderboardRow } from "@/lib/progress";

// The leaderboard's boards. "Everything" ranks by total points, and each other one by one part of them.
// The daily problem ranks by how many were solved, because its points are too few to notice.

type Count = "points" | "mock_points" | "topic_points" | "ciphering_points" | "practice_points" | "amc_points" | "daily_solved" | "amc_daily_solved";
export type Board = {
  id: string;
  label: string;
  column: Count;
  about: string;
  /** Counts problems solved, not points. */
  isCount?: boolean;
  /** Left out while AMC is switched off. */
  isAmc?: boolean;
};

export const BOARDS: Board[] = [
  {
    id: "all",
    label: "Everything",
    column: "points",
    about: "Every kind of point together.", // Home explains how points are earned
  },
  { id: "mock", label: "Mock tests", column: "mock_points", about: "Points from mock tests." },
  { id: "topic", label: "Topic tests", column: "topic_points", about: "Points from topic tests." },
  { id: "ciphering", label: "Ciphering", column: "ciphering_points", about: "Points from ciphering rounds." },
  {
    id: "practice",
    label: "Practice",
    column: "practice_points",
    about: "Points from practice, including the Daily FAMAT Problem.",
  },
  {
    id: "amc",
    label: "AMC",
    column: "amc_points",
    about: "Points from AMC tests, practice and the Daily AMC Problem.",
    isAmc: true,
  },
  {
    id: "daily",
    label: "Daily FAMAT Problem",
    column: "daily_solved",
    about: "How many Daily FAMAT Problems each person got right.",
    isCount: true,
  },
  {
    id: "amc_daily",
    label: "Daily AMC Problem",
    column: "amc_daily_solved",
    about: "How many Daily AMC Problems each person got right.",
    isCount: true,
    isAmc: true,
  },
];

/** The parts of someone's total, for the split. */
export const PARTS = BOARDS.filter(({ id, isCount }) => id !== "all" && !isCount);

/**
 * The rows for one board, best first, with ties sharing a place. Picking divisions leaves out
 * everyone else and ranks who's left. No divisions picked means the whole team.
 *
 * "Everything" lists people with 0 points too. The others leave them out, so nobody is shown
 * sitting at 0.
 */
export function rankFor(
  board: Board,
  rows: LeaderboardRow[],
  divisionIds: string[],
): LeaderboardRow[] {
  const listed = rows
    .filter((row) => board.id === "all" || row[board.column] > 0)
    .filter(
      (row) =>
        divisionIds.length === 0 ||
        (row.division_id !== null && divisionIds.includes(row.division_id)),
    )
    .sort(
      (a, b) => b[board.column] - a[board.column] || a.display_name.localeCompare(b.display_name),
    );
  return listed.map((row) => ({
    ...row,
    place: listed.findIndex((other) => other[board.column] === row[board.column]) + 1,
  }));
}
