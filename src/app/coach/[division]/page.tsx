import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { TextLink } from "@/components/AuthForm";
import { LineGraph } from "@/components/LineGraph";
import { MathText } from "@/components/MathText";
import { requireEditor } from "@/lib/account";
import {
  getCoachDivision,
  seesRealStudents,
  type CoachStudent,
  type CoachTopic,
  type CoachWeek,
  type ContestTopic,
  type MissedQuestion,
} from "@/lib/coach";
import {
  countedWeeks,
  ENOUGH_TEAM_ANSWERS,
  likelyContest,
  percent,
  shortDay,
  trendText,
} from "@/lib/coach-stats";
import { CONTESTS } from "@/lib/contests";
import { Closed, Section, SampleNotice, TopicRow } from "../parts";
import { RememberDivision } from "../RememberDivision";
import { ContestTopics } from "./ContestTopics";

export const metadata: Metadata = { title: "Division progress" };

/** How many rows a list shows before the rest go in a closed box, so the page stays short. */
const SHOWN = 5;

// One division for a coach. Topics come first, and scores aren't here at all.
export default function DivisionPage({ params }: PageProps<"/coach/[division]">) {
  return (
    <div className="flex flex-col gap-6">
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Division params={params} />
      </Suspense>
      <TextLink href="/coach?all=1">All divisions</TextLink>
    </div>
  );
}

async function Division({ params }: Pick<PageProps<"/coach/[division]">, "params">) {
  const [member, { division: id }] = await Promise.all([requireEditor(), params]);
  const found = await getCoachDivision(member, id);
  if (!found) return <p>This division isn&apos;t here anymore.</p>;

  const { division, topics, weeks, missed, contestTopics, students } = found;
  const isReal = seesRealStudents(member);
  return (
    <>
      <RememberDivision id={division.division_id} />
      <h1 className="text-2xl font-semibold">{division.division_name}</h1>
      {!isReal && <SampleNotice />}
      {contestTopics.length > 0 && <Contests rows={contestTopics} topics={topics} />}
      <Topics topics={topics} />
      <Missed questions={missed} canOpen={isReal} />
      <OverTime weeks={weeks} />
      <Practice students={students} />
    </>
  );
}

const topicPercent = ({ answered, correct }: CoachTopic) =>
  answered >= ENOUGH_TEAM_ANSWERS ? percent(correct, answered) : null;

const answersFrom = ({ students, answered }: CoachTopic) =>
  `${answered} ${answered === 1 ? "answer" : "answers"} from ${students} ${students === 1 ? "student" : "students"}`;

function Contests({ rows, topics }: { rows: ContestTopic[]; topics: CoachTopic[] }) {
  const contests = CONTESTS.flatMap(({ id, name }) => {
    // The database puts the most common topics first.
    const asked = rows.filter(({ contest }) => contest === id).slice(0, SHOWN);
    if (asked.length === 0) return [];
    return {
      id,
      name,
      topics: asked.map((row) => {
        const topic = topics.find(({ topic_id }) => topic_id === row.topic_id);
        const share = percent(row.questions, row.contest_questions);
        return {
          id: row.topic_id,
          name: row.topic_name,
          percent: topic ? topicPercent(topic) : null,
          notes: [
            share > 0 ? `${share}% of past questions` : "Under 1% of past questions",
            topic && topicPercent(topic) !== null ? trendText(topic) : "Not enough answers yet",
          ],
        };
      }),
    };
  });
  if (contests.length === 0) return null;
  return (
    <Section
      title="Topics for a contest"
      about="What came up most on past ones, and how this division does on it."
    >
      <ContestTopics contests={contests} first={likelyContest(new Date().getMonth() + 1)} />
    </Section>
  );
}

function Topics({ topics }: { topics: CoachTopic[] }) {
  const ranked = topics
    .filter((topic) => topicPercent(topic) !== null)
    .sort((a, b) => a.correct / a.answered - b.correct / b.answered || b.answered - a.answered);
  const rest = topics.filter((topic) => topicPercent(topic) === null);
  const list = (some: CoachTopic[]) => (
    <ul className="flex flex-col gap-2">
      {some.map((topic) => (
        <TopicRow
          key={topic.topic_id}
          name={topic.topic_name}
          percent={topicPercent(topic)}
          notes={[answersFrom(topic), trendText(topic)]}
        />
      ))}
    </ul>
  );
  return (
    <Section title="Topics" about={ranked.length > 0 ? "Lowest first." : undefined}>
      {topics.length === 0 && <p>There aren&apos;t any questions ready for this division yet.</p>}
      {ranked.length > 0 && list(ranked.slice(0, SHOWN))}
      {ranked.length > SHOWN && (
        <Closed title={`Other topics (${ranked.length - SHOWN})`}>{list(ranked.slice(SHOWN))}</Closed>
      )}
      {rest.length > 0 && (
        <Closed title={`Not enough answers yet (${rest.length})`}>
          <p className="text-sm text-muted">
            A topic needs {ENOUGH_TEAM_ANSWERS} answers from the whole division.
          </p>
          <ul className="flex flex-col gap-2">
            {rest.map((topic) => (
              <li key={topic.topic_id} className="flex justify-between gap-4">
                <span className="min-w-0 break-words">{topic.topic_name}</span>
                <span className="shrink-0 text-muted">{topic.answered}</span>
              </li>
            ))}
          </ul>
        </Closed>
      )}
      {ranked.length > 0 && (
        <p className="text-sm text-muted">
          The big percent uses each student&apos;s latest answer to each question. “First tries”
          compares the 4 weeks before with the last 4 weeks, counting only the first time someone
          saw a question.
        </p>
      )}
    </Section>
  );
}

function Missed({ questions, canOpen }: { questions: MissedQuestion[]; canOpen: boolean }) {
  const list = (some: MissedQuestion[]) => (
    <ul className="flex flex-col gap-3">
      {some.map((question) => (
        <li key={question.question_id}>
          <MissedCard question={question} canOpen={canOpen} />
        </li>
      ))}
    </ul>
  );
  return (
    <Section
      title="Most-missed questions"
      about="From the last 8 weeks. At least 3 students tried each one, and at least half missed it."
    >
      {questions.length === 0 && <p>None right now.</p>}
      {questions.length > 0 && list(questions.slice(0, SHOWN))}
      {questions.length > SHOWN && (
        <Closed title={`More (${questions.length - SHOWN})`}>{list(questions.slice(SHOWN))}</Closed>
      )}
    </Section>
  );
}

/** The link's invisible "after" layer makes the whole card tappable. Made-up questions have no page. */
function MissedCard({ question, canOpen }: { question: MissedQuestion; canOpen: boolean }) {
  const { question_id, source_name, source_detail, topics, tried, missed } = question;
  const title = `${source_detail ?? ""} ${source_name}`.trim();
  return (
    <article className="relative flex flex-col gap-2 rounded-lg border border-line bg-surface p-4 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent">
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 font-semibold break-words">
          {canOpen ? (
            <Link
              href={`/questions/${question_id}`}
              prefetch={false}
              className="outline-none after:absolute after:inset-0 after:content-['']"
            >
              {title}
            </Link>
          ) : (
            title
          )}
        </h3>
        <span className="shrink-0 font-semibold">
          {missed} of {tried} missed
        </span>
      </div>
      {topics && <p className="text-sm text-muted">{topics.join(", ")}</p>}
      <div className="max-h-32 overflow-hidden">
        <MathText text={question.prompt} />
      </div>
      {/* Typed questions have no letters. Their answer is on the question's own page. */}
      {question.correct_choice && (
        <p className="text-sm text-muted">
          {question.common_wrong && `Most common wrong answer: ${question.common_wrong}. `}
          Correct answer: {question.correct_choice}.
        </p>
      )}
    </article>
  );
}

function OverTime({ weeks }: { weeks: CoachWeek[] }) {
  const counted = countedWeeks(weeks);
  const first = counted.at(0);
  const last = counted.at(-1);
  return (
    <Section
      title="Over time"
      about="How many questions the division got right on the first try, week by week."
    >
      {first && last && first !== last ? (
        <div className="rounded-lg border border-line bg-surface p-4">
          <LineGraph
            label={`${percent(first.correct, first.tries)}% right the week of ${shortDay(first.week_start)}, ${percent(last.correct, last.tries)}% the week of ${shortDay(last.week_start)}.`}
            points={counted.map(({ week_start, tries, correct, practiced }) => ({
              height: correct / tries,
              caption: `Week of ${shortDay(week_start)}: ${percent(correct, tries)}% of ${tries} right, ${practiced} ${practiced === 1 ? "student" : "students"} practiced`,
            }))}
            scale={["0%", "50%", "100%"]}
            start={shortDay(first.week_start)}
            end={shortDay(last.week_start)}
            dots
          />
        </div>
      ) : (
        <p>The graph starts once two weeks have at least 10 new questions each.</p>
      )}
    </Section>
  );
}

function Practice({ students }: { students: CoachStudent[] }) {
  const groups = [
    { title: "Practiced", students: students.filter(({ practiced }) => practiced) },
    { title: "Not yet", students: students.filter(({ practiced }) => !practiced) },
  ];
  return (
    <Section title="Practice this week" about="The week starts Monday. Tap a name to see their topics.">
      {students.length === 0 && <p>No students in this division yet.</p>}
      {groups.map(
        ({ title, students }) =>
          students.length > 0 && (
            <Closed key={title} title={`${title} (${students.length})`}>
              <ul className="flex flex-col">
                {students.map(({ user_id, display_name }) => (
                  <li key={user_id} className="wrap-anywhere">
                    <TextLink href={`/coach/students/${user_id}`}>{display_name}</TextLink>
                  </li>
                ))}
              </ul>
            </Closed>
          ),
      )}
    </Section>
  );
}
