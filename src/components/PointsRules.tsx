/** How points work, for Home and the levels page. The rules themselves are in the database. */
export function PointsRules() {
  return (
    <p className="text-sm text-muted">
      A test earns its score. In practice, a question earns 5 points
      the first time you get it right each season. The Daily FAMAT Problem earns 5 points too.
      AMC questions, including the Daily AMC Problem, earn 6.
      Taking the same whole test again only pays for questions you hadn&apos;t gotten right yet that
      season.
    </p>
  );
}
