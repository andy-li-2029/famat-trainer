import { LineGraph } from "@/components/LineGraph";
import type { PastTest } from "@/lib/results";

/** Mock test scores, oldest on the left. Pass at least one, oldest first. */
export function ScoreGraph({ division, tests }: { division: string; tests: PastTest[] }) {
  const first = tests[0];
  const last = tests[tests.length - 1];
  // Tests of different lengths can't share a scale in points, so then it's in percent.
  const sameLength = tests.every(({ best }) => best === first.best);

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
      <h2 className="font-semibold">{division} mock test scores</h2>
      <LineGraph
        label={`${division} mock test scores: ${first.score} out of ${first.best} on ${first.date}, ${last.score} out of ${last.best} on ${last.date}.`}
        points={tests.map(({ date, score, best }) => ({
          // Some scoring takes points off, so a score can be below zero.
          height: Math.max(0, score / best),
          caption: `${date}: ${score} out of ${best}`,
        }))}
        scale={sameLength ? ["0", String(first.best / 2), String(first.best)] : ["0%", "50%", "100%"]}
        start={first.date}
        end={last.date}
        dots
      />
    </section>
  );
}
