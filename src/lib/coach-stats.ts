import type { Trend } from "@/lib/coach";

// Small sums for the coach dashboard. No database here.

/** A division's topic needs this many answers before its percent means much. The database uses
 *  the same number to pick a division's lowest topic (see coach_divisions). */
export const ENOUGH_TEAM_ANSWERS = 10;

/** A week or a 4-week stretch needs this many first tries before it counts in a trend. */
const ENOUGH_TRIES = 10;

export const percent = (right: number, total: number) => Math.round((100 * right) / total);

/** The percent right for each 4 weeks, or null while there isn't enough to compare. */
export function getTrend(trend: Trend, enough = ENOUGH_TRIES) {
  if (trend.recent_tries < enough || trend.before_tries < enough) return null;
  return {
    before: percent(trend.before_right, trend.before_tries),
    recent: percent(trend.recent_right, trend.recent_tries),
  };
}

/** "First tries: 52% → 61%", or null while there isn't enough to compare. */
export function trendText(trend: Trend, enough = ENOUGH_TRIES) {
  const shown = getTrend(trend, enough);
  return shown && `First tries: ${shown.before}% → ${shown.recent}%`;
}

/** Weeks with enough first tries to be a point on the graph. */
export const countedWeeks = <Week extends { tries: number }>(weeks: Week[]) =>
  weeks.filter(({ tries }) => tries >= ENOUGH_TRIES);

/** "2027-01-04" to "Jan 4". A plain date has no time zone, so UTC keeps it on the same day. */
export const shortDay = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

/** Which contest to show first, by month (1 to 12). Only a starting guess: coaches can pick another.
 *  The months come from the names in contests.ts. */
export function likelyContest(month: number) {
  if (month === 12 || month === 1) return "month_1";
  if (month === 2 || month === 3) return `month_${month}`;
  if (month === 4) return "state_convention";
  return month <= 7 ? "nationals" : "invitational";
}
