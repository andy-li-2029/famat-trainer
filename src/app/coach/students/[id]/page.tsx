import type { Metadata } from "next";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { LineGraph } from "@/components/LineGraph";
import { requireEditor } from "@/lib/account";
import { getCoachStudent, seesRealStudents, type StudentPage, type StudentTopic } from "@/lib/coach";
import { shortDay, trendText } from "@/lib/coach-stats";
import { ENOUGH_ANSWERS } from "@/lib/topic-stats";
import { Closed, SampleNotice, Section, TopicRow } from "../../parts";

export const metadata: Metadata = { title: "Student progress" };

/** The same line "Your topics" uses for a weak topic. */
const DOING_WELL = 80;

/** A few of each is enough to help someone. A long list of low topics only looks discouraging. */
const SHOWN = 3;

// One student for a coach: their topics, and their mock scores closed at the bottom. Never their
// answers, points, or anyone to compare them with.
export default function CoachStudentPage({ params }: PageProps<"/coach/students/[id]">) {
  return (
    <div className="flex flex-col gap-6">
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Student params={params} />
      </Suspense>
    </div>
  );
}

async function Student({ params }: Pick<PageProps<"/coach/students/[id]">, "params">) {
  const [member, { id }] = await Promise.all([requireEditor(), params]);
  const student = await getCoachStudent(member, id);
  if (!student) {
    return (
      <>
        <p>This student isn&apos;t on the team anymore.</p>
        <TextLink href="/coach?all=1">All divisions</TextLink>
      </>
    );
  }

  const ranked = student.topics
    .filter(({ answered }) => answered >= ENOUGH_ANSWERS)
    .sort((a, b) => (a.percent ?? 0) - (b.percent ?? 0) || b.answered - a.answered);
  const low = ranked.filter(({ percent }) => (percent ?? 0) < DOING_WELL).slice(0, SHOWN);
  const high = ranked
    .filter(({ percent }) => (percent ?? 0) >= DOING_WELL)
    .slice(-SHOWN)
    .reverse();
  const others = ranked.filter((topic) => !low.includes(topic) && !high.includes(topic));
  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold wrap-anywhere">{student.display_name}</h1>
        <p className="text-muted">
          {student.division_name} ·{" "}
          {student.practiced ? "Practiced this week" : "Hasn't practiced yet this week"}
        </p>
      </div>
      {!seesRealStudents(member) && <SampleNotice />}
      {ranked.length === 0 && (
        <p>
          Not enough answers yet. A topic shows up here after {ENOUGH_ANSWERS} questions.
        </p>
      )}
      {low.length > 0 && (
        <Section title="Could use help with">
          <TopicList topics={low} />
        </Section>
      )}
      {high.length > 0 && (
        <Section title="Doing well in">
          <TopicList topics={high} />
        </Section>
      )}
      {others.length > 0 && (
        <Closed title={`Other topics (${others.length})`}>
          <TopicList topics={others} />
        </Closed>
      )}
      <Closed title="Mock test scores">
        <Mocks mocks={student.mocks} />
      </Closed>
      <TextLink href={`/coach/${student.division_id}`}>Back to {student.division_name}</TextLink>
    </>
  );
}

function TopicList({ topics }: { topics: StudentTopic[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {topics.map((topic) => (
        <TopicRow
          key={topic.topic_id}
          name={topic.topic_name}
          percent={topic.percent}
          notes={[
            `${topic.answered} ${topic.answered === 1 ? "answer" : "answers"}`,
            // One person has fewer answers than a division, so this needs fewer too.
            trendText(topic, ENOUGH_ANSWERS),
          ]}
        />
      ))}
    </ul>
  );
}

function Mocks({ mocks }: { mocks: StudentPage["mocks"] }) {
  const first = mocks.at(0);
  const last = mocks.at(-1);
  if (!first || !last) return <p>No mock tests yet.</p>;
  return (
    <>
      <p className="text-sm text-muted">
        Students take these anywhere. Some mix questions from many tests, and some are real past
        tests, without retakes. Use them for a talk with this student, not to compare.
      </p>
      <LineGraph
        label={`Mock test scores: ${first.score} out of ${first.best} on ${shortDay(first.taken_on)}, ${last.score} out of ${last.best} on ${shortDay(last.taken_on)}.`}
        points={mocks.map(({ taken_on, score, best }) => ({
          // Some scoring takes points off, so a score can be below zero.
          height: Math.max(0, score / best),
          caption: `${shortDay(taken_on)}: ${score} out of ${best}`,
        }))}
        scale={["0%", "50%", "100%"]}
        start={shortDay(first.taken_on)}
        end={shortDay(last.taken_on)}
        dots
      />
    </>
  );
}
