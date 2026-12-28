import type { Metadata } from "next";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { Notice } from "@/components/Notice";
import { requireMember } from "@/lib/account";
import { getCipheringFormat, getOpenRound } from "@/lib/ciphering";
import { getRealTests } from "@/lib/real-tests";
import { getPastTests } from "@/lib/results";
import {
  getMockFormats,
  getReadyDivisions,
  getTopicChoices,
  getTopicFormats,
  getUnfinished,
} from "@/lib/timed-set";
import { TestForm, type Kind } from "./TestForm";
import { TestList } from "./TestList";

export const metadata: Metadata = { title: "Tests" };

export default function TestsPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Tests</h1>
        <p className="text-muted">Timed tests and ciphering rounds, scored like the real thing.</p>
      </div>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Tests />
      </Suspense>
    </div>
  );
}

async function Tests() {
  const { userId, team, division } = await requireMember();
  const unfinished = await getUnfinished(userId, team.id);

  if (unfinished && !unfinished.timeRanOut) {
    return (
      <Notice text="You have a test going, and the clock is running." href={`/tests/${unfinished.id}`} link="Go back to your test" />
    );
  }

  const [formats, topicFormats, divisions, topics, recent, ciphering, typed, round] = await Promise.all([
    getMockFormats(),
    getTopicFormats(),
    getReadyDivisions(team.id),
    getTopicChoices(team.id),
    getPastTests(userId, team.id, 5),
    getCipheringFormat(),
    getReadyDivisions(team.id, "ciphering"),
    getOpenRound(userId, team.id),
  ]);
  // Needs the formats, which say how many questions a real test can be missing.
  const realTests = await getRealTests(team.id, {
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
      {kinds.length > 0 ? (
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
          <TestList tests={recent} divisions={divisions} />
          <TextLink href="/tests/history">All past tests, ciphering rounds and your score graph</TextLink>
        </section>
      )}
    </>
  );
}
