import type { Metadata } from "next";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { Notice } from "@/components/Notice";
import { getDivisions, requireMember } from "@/lib/account";
import { countSolved, getPastTests } from "@/lib/results";
import { getUnfinished } from "@/lib/timed-set";
import { TestList } from "../TestList";
import { ScoreGraph } from "./ScoreGraph";

export const metadata: Metadata = { title: "Past tests" };

// Every test the student has handed in, and a graph of their mock test scores.
export default function HistoryPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Past tests</h1>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <History />
      </Suspense>
      <TextLink href="/tests">Back to Tests</TextLink>
    </div>
  );
}

async function History() {
  const { userId, team, division } = await requireMember();
  // Old tests show their answers, so they wait until this one is over.
  const unfinished = await getUnfinished(userId, team.id);
  if (unfinished && !unfinished.timeRanOut) {
    return (
      <Notice
        text="You can look at past tests after you finish this one."
        href={`/tests/${unfinished.id}`}
        link="Go back to your test"
      />
    );
  }

  const [tests, solved, divisions, amcLevels] = await Promise.all([
    getPastTests(userId, team.id),
    countSolved(userId, team.id),
    getDivisions(),
    getDivisions("amc"),
  ]);
  // One division at a time, because a score means something different in each. Someone who just
  // switched sees their old division until they take a mock test in the new one. Real individual
  // tests count too, but not retakes: they've just seen the answers.
  const isAmc = (id: string | null) => amcLevels.some((level) => level.id === id);
  const scored = tests.filter(({ kind, divisionId, isRetake }) => kind === "mock" && divisionId && !isRetake);
  const mocks = scored.filter(({ divisionId }) => !isAmc(divisionId));
  const shown = mocks.some(({ divisionId }) => divisionId === division.id)
    ? division.id
    : mocks[0]?.divisionId;
  const graphed = mocks.filter(({ divisionId }) => divisionId === shown).reverse();
  // One graph per AMC level they've taken.
  const amcGraphs = amcLevels
    .map(({ id, name }) => ({ id, name, tests: scored.filter(({ divisionId }) => divisionId === id).reverse() }))
    .filter((graph) => graph.tests.length > 0);

  return (
    <>
      <dl className="grid grid-cols-2 gap-3">
        <Stat label="Tests handed in" value={tests.filter(({ kind }) => kind !== "ciphering").length} />
        <Stat label="Questions solved" value={solved} />
      </dl>
      <p className="text-sm text-muted">
        “Solved” means different questions you&apos;ve gotten right, in tests, practice and ciphering.
        Your graph has mock tests and real individual tests, but not retakes. Coaches can see those
        scores, but never your exact answers.
      </p>
      {graphed.length > 0 ? (
        <ScoreGraph
          title={`${divisions.find(({ id }) => id === shown)?.name ?? "Your"} mock test scores`}
          tests={graphed}
        />
      ) : (
        <p>Hand in a mock test or a real individual test to start your score graph.</p>
      )}
      {amcGraphs.map(({ id, name, tests: taken }) => (
        <ScoreGraph key={id} title={`${name} scores`} tests={taken} />
      ))}
      {tests.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">All tests and ciphering rounds</h2>
          <TestList tests={tests} divisions={[...divisions, ...amcLevels]} />
        </section>
      )}
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-line bg-surface p-4">
      <dt className="text-sm font-semibold text-muted">{label}</dt>
      <dd className="text-2xl font-semibold">{value.toLocaleString("en-US")}</dd>
    </div>
  );
}
