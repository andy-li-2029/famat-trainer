import type { Metadata } from "next";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { Notice } from "@/components/Notice";
import { AmcCredit } from "@/components/AmcCredit";
import { ContestSwitch } from "@/components/ContestSwitch";
import { getAmcLevel, getDivisions, requireMember } from "@/lib/account";
import { getCipheringFormat, getOpenRound } from "@/lib/ciphering";
import { programFrom } from "@/lib/programs";
import { getRealTests } from "@/lib/real-tests";
import { getPastTests } from "@/lib/results";
import {
  getAmcFormats,
  getMockFormats,
  getReadyDivisions,
  getTopicChoices,
  getTopicFormats,
  getUnfinished,
} from "@/lib/timed-set";
import { TestForm, type Kind } from "./TestForm";
import { TestList } from "./TestList";

export const metadata: Metadata = { title: "Tests" };

// "?contest=amc" shows the AMC tests.
export default function TestsPage({ searchParams }: PageProps<"/tests">) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Tests</h1>
        <p className="text-muted">Timed tests and ciphering rounds, scored like the real thing.</p>
      </div>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Tests searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Tests({ searchParams }: Pick<PageProps<"/tests">, "searchParams">) {
  const [{ userId, team, division }, { contest }] = await Promise.all([requireMember(), searchParams]);
  const unfinished = await getUnfinished(userId, team.id);

  if (unfinished && !unfinished.timeRanOut) {
    return (
      <Notice text="You have a test going, and the clock is running." href={`/tests/${unfinished.id}`} link="Go back to your test" />
    );
  }

  const [amcLevels, formats, topicFormats, divisions, topics, recent, ciphering, typed, round] = await Promise.all([
    getDivisions("amc"),
    getMockFormats(),
    getTopicFormats(),
    getReadyDivisions(team.id),
    getTopicChoices(team.id),
    getPastTests(userId, team.id, 5),
    getCipheringFormat(),
    getReadyDivisions(team.id, "ciphering"),
    getOpenRound(userId, team.id),
  ]);
  const program = amcLevels.length > 0 ? programFrom(contest) : "famat";
  // Needs the formats, which say how many questions a real test can be missing.
  const realTests = program === "amc" ? [] : await getRealTests(team.id, {
    mock: formats[0] ?? null,
    topic: topicFormats[0] ?? null,
    ciphering,
  });
  const kinds: Kind[] = [
    ...formats.map((format) => ({ mode: "mock" as const, format })),
    ...topicFormats.map((format) => ({ mode: "topic" as const, format })),
  ];
  // Left out during a round, and until someone has checked a ciphering question.
  if (ciphering && !round && typed.some(({ ready }) => ready > 0)) {
    kinds.push({ mode: "ciphering", format: ciphering });
  }
  return (
    <>
      {amcLevels.length > 0 && <ContestSwitch path="/tests" current={program} />}
      {unfinished && (
        <Notice
          text="Time ran out on your last test, so we graded the answers you saved."
          href={`/tests/${unfinished.id}`}
          link="See your score"
        />
      )}
      {round && (
        <Notice
          text={
            round.isRunning
              ? "You have a ciphering question open, and the clock is running."
              : `You have a ciphering round going: ${round.done} of ${round.total} done.`
          }
          href={`/tests/ciphering/${round.id}`}
          link="Go back to your round"
        />
      )}
      {program === "amc" ? (
        <AmcTests userId={userId} teamId={team.id} />
      ) : kinds.length > 0 ? (
        <TestForm
          key={userId} // a fresh form for each person (see setup/page.tsx)
          kinds={kinds}
          divisions={divisions}
          cipheringDivisions={typed}
          topics={topics}
          realTests={realTests}
          myDivisionId={division.id}
        />
      ) : (
        <p>Tests are turned off right now.</p>
      )}
      {recent.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">Recent tests</h2>
          <TestList tests={recent} divisions={[...divisions, ...amcLevels]} />
          <TextLink href="/tests/history">All past tests, ciphering rounds and your score graph</TextLink>
        </section>
      )}
    </>
  );
}

/** Real AMC tests, starting on the student's own level. */
async function AmcTests({ userId, teamId }: { userId: string; teamId: string }) {
  const [[format], levels, { levelId }] = await Promise.all([
    getAmcFormats(),
    getReadyDivisions(teamId, "tests", "amc"),
    getAmcLevel(teamId),
  ]);
  if (!format) return <p>AMC tests are turned off right now.</p>;
  const realTests = await getRealTests(teamId, { mock: format, topic: null, ciphering: null }, "amc");
  if (realTests.length === 0) return <p>There aren&apos;t any AMC tests yet.</p>;
  return (
    <>
      <TestForm
        key={`${userId}|amc`}
        program="amc"
        kinds={[{ mode: "mock", format }]}
        divisions={levels}
        cipheringDivisions={[]}
        topics={[]}
        realTests={realTests}
        myDivisionId={levelId ?? ""}
      />
      <AmcCredit />
    </>
  );
}
