/** Points with their sign, the way the scoring rules are written: +5, 0, -1. */
export const withSign = (points: number) => (points > 0 ? `+${points}` : String(points));
