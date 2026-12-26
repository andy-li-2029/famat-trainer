import type { LeaderboardRow } from "@/lib/progress";

// The leaderboard's boards. "All" ranks by total points, and each other one by one part of them.
// The daily problem ranks by how many were solved, because its points are too few to notice.

type Count = "points" | "mock_points" | "topic_points" | "ciphering_points" | "practice_points" | "daily_solved";
export type Board = { id: string; label: string; column: Count; about: string };

export const BOARDS: Board[] = [
  {
    id: "all",
    label: "All",
    column: "points",
    about:
      "Tests and ciphering earn their FAMAT score, and practice earns 5 for each right answer. A practice or ciphering question only counts the first time you get it right.",
  },
  { id: "mock", label: "Mock tests", column: "mock_points", about: "Points from mock tests." },
  { id: "topic", label: "Topic tests", column: "topic_points", about: "Points from topic tests." },
  { id: "ciphering", label: "Ciphering", column: "ciphering_points", about: "Points from ciphering rounds." },
  {
    id: "practice",
    label: "Practice",
    column: "practice_points",
    about: "Points from practice, including the daily problem.",
  },
  {
    id: "daily",
    label: "Daily problem",
    column: "daily_solved",
    about: "How many daily problems each person got right.",
  },
];

/** The parts of someone's total, for the split. */
export const PARTS = BOARDS.filter(({ id }) => id !== "all" && id !== "daily");

/**
 * The rows for one board, best first, with ties sharing a place. "All" lists everyone. The others
 * leave out people with nothing on them, so nobody is shown sitting at 0.
 */
export function rankFor(board: Board, rows: LeaderboardRow[]): LeaderboardRow[] {
  if (board.id === "all") return rows; // the database already ranked these
  const listed = rows
    .filter((row) => row[board.column] > 0)
    .sort(
      (a, b) => b[board.column] - a[board.column] || a.display_name.localeCompare(b.display_name),
    );
  return listed.map((row) => ({
    ...row,
    place: listed.findIndex((other) => other[board.column] === row[board.column]) + 1,
  }));
}
