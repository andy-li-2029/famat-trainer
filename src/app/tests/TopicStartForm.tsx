"use client";

import { useState } from "react";
import { AuthForm } from "@/components/AuthForm";
import { RadioCards } from "@/components/RadioCards";
import { withSign } from "@/lib/points";
import { startMock } from "@/lib/timed-set-actions";
import type { ReadyDivision, TestFormat, TopicChoice } from "@/lib/timed-set";

// A topic test (task 1.13): the same timed-set engine as the mock test, with a topic picked
// too. Pick a division, then one of its topics. Only topics that have at least one question
// are listed; ones without enough for a full test show how many are ready and can't be picked.
export function TopicStartForm({
  format,
  divisions,
  topics,
  myDivisionId,
}: {
  format: TestFormat;
  divisions: ReadyDivision[];
  topics: TopicChoice[];
  myDivisionId: string;
}) {
  const { question_count: count, scoring } = format;
  const listed = topics.filter((topic) => topic.ready > 0);
  const readyIn = (divisionId: string) =>
    listed.filter((topic) => topic.divisionId === divisionId && topic.ready >= count).length;
  const usable = divisions.filter((division) => readyIn(division.id) > 0);

  // Start on the student's own division if it has a ready topic, otherwise the first that does.
  const [divisionId, setDivisionId] = useState(
    usable.find((division) => division.id === myDivisionId)?.id ?? usable[0]?.id,
  );

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4">
      <div>
        <h2 className="text-lg font-semibold">{format.name}</h2>
        <p className="text-muted">
          {count} questions on one topic · {Math.round(format.time_limit_seconds / 60)} minutes
        </p>
        <p className="text-muted">
          {withSign(scoring.correct)} right · {withSign(scoring.wrong)} wrong · {withSign(scoring.blank)} blank
        </p>
      </div>

      {usable.length === 0 ? (
        <p className="text-muted">
          No topic has {count} questions yet. Topic tests open once enough questions are
          tagged with a topic.
        </p>
      ) : (
        <AuthForm action={startMock} button="Start test">
          {() => (
            <>
              <input type="hidden" name="format" value={format.id} />
              {/* Change events bubble up, so this hears which division got picked. */}
              <div onChange={(event) => setDivisionId((event.target as HTMLInputElement).value)}>
                <RadioCards
                  legend="Division"
                  name="division"
                  selected={divisionId}
                  cards={divisions.map((division) => {
                    const ready = readyIn(division.id);
                    return {
                      value: division.id,
                      label: division.name,
                      note: ready === 0 ? "No topics ready" : `${ready} ${ready === 1 ? "topic" : "topics"} ready`,
                      disabled: ready === 0,
                    };
                  })}
                />
              </div>
              {/* The key gives a fresh list (nothing picked) whenever the division changes. */}
              <RadioCards
                key={divisionId}
                legend="Topic"
                name="topic"
                cards={listed
                  .filter((topic) => topic.divisionId === divisionId)
                  .map((topic) => ({
                    value: topic.id,
                    label: topic.name,
                    note: topic.ready >= count ? "Ready" : `${topic.ready} of ${count} questions ready`,
                    disabled: topic.ready < count,
                  }))}
              />
              <p className="text-sm text-muted">
                The clock starts right away and keeps going if you leave.
              </p>
            </>
          )}
        </AuthForm>
      )}
    </section>
  );
}
