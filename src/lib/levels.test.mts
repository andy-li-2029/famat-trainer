// Checks levels and leaderboard places with made-up people. Run: npm run test:answers
import assert from "node:assert/strict";
import { test } from "node:test";
import { BOARDS, rankFor } from "./boards.ts";
import { LEVELS, levelFor } from "./levels.ts";
import type { LeaderboardRow } from "./progress.ts";

test("each level starts exactly at its cutoff", () => {
  LEVELS.forEach(({ name, from }, i) => {
    assert.equal(levelFor(from).level.name, name);
    if (i > 0) {
      const before = levelFor(from - 1);
      assert.equal(before.level.name, LEVELS[i - 1].name);
      assert.equal(before.next?.name, name);
      assert.equal(before.toGo, 1);
    }
  });
});

test("the two ends of the list", () => {
  assert.equal(levelFor(-5).level.name, "Fingers");
  assert.deepEqual(levelFor(0).toGo, 50);
  const top = levelFor(999_999);
  assert.equal(top.level.name, "Human Calculator");
  assert.equal(top.next, null);
});

const row = (display_name: string, division_id: string | null, points: number, mock_points = 0): LeaderboardRow => ({
  place: 0, display_name, division_id, points, mock_points, points_ever: points, is_me: false,
  topic_points: 0, ciphering_points: 0, practice_points: points - mock_points, daily_solved: 0,
  amc_points: 0, amc_daily_solved: 0,
});
const TEAM = [row("Dee", "mu", 90), row("Cal", "alpha", 50, 50), row("Abe", "alpha", 50), row("Eve", null, 20), row("Bo", "alpha", 0)];
const [everything, mock] = BOARDS;
const seen = (...args: Parameters<typeof rankFor>) => rankFor(...args).map((r) => `${r.place} ${r.display_name}`);

test("no divisions picked shows the whole team, with ties sharing a place", () => {
  assert.deepEqual(seen(everything, TEAM, []), ["1 Dee", "2 Abe", "2 Cal", "4 Eve", "5 Bo"]);
});

test("picking divisions ranks only the people in them", () => {
  assert.deepEqual(seen(everything, TEAM, ["alpha"]), ["1 Abe", "1 Cal", "3 Bo"]);
  assert.deepEqual(seen(everything, TEAM, ["alpha", "mu"]), ["1 Dee", "2 Abe", "2 Cal", "4 Bo"]);
  assert.deepEqual(seen(mock, TEAM, ["alpha"]), ["1 Cal"], "other boards still leave out people at 0");
  assert.deepEqual(seen(mock, TEAM, ["mu"]), []);
});
