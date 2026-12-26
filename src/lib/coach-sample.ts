import type {
  CoachDivision,
  CoachStudent,
  CoachTopic,
  CoachWeek,
  ContestTopic,
  MissedQuestion,
  StudentPage,
} from "@/lib/coach";

// Made-up numbers for site admins who aren't coaches. Every name, topic and question here is
// invented, because this file is public.

const topic = (
  id: number,
  students: number,
  answered: number,
  correct: number,
  [before_tries, before_right, recent_tries, recent_right]: number[],
): CoachTopic => ({
  topic_id: `topic-${id}`,
  topic_name: `Sample topic ${id}`,
  students,
  answered,
  correct,
  before_tries,
  before_right,
  recent_tries,
  recent_right,
});

const TOPICS: CoachTopic[] = [
  topic(1, 5, 140, 67, [60, 23, 58, 28]),
  topic(2, 4, 96, 71, [40, 29, 44, 33]),
  topic(3, 5, 88, 50, [41, 25, 39, 21]),
  topic(4, 3, 52, 43, [20, 15, 26, 22]),
  topic(5, 4, 61, 44, [30, 21, 6, 4]),
  topic(6, 2, 7, 3, [0, 0, 7, 3]),
];

const division = (
  id: number,
  name: string,
  students: number,
  practiced: number,
  [before_tries, before_right, recent_tries, recent_right]: number[],
): CoachDivision => ({
  division_id: `sample-${id}`,
  division_name: name,
  students,
  practiced,
  has_questions: recent_tries > 0,
  before_tries,
  before_right,
  recent_tries,
  recent_right,
  lowest_topic: recent_tries > 0 ? "Sample topic 1" : null,
});

const STUDENTS: CoachStudent[] = [
  { user_id: "sample-a", display_name: "Student A", practiced: true },
  { user_id: "sample-b", display_name: "Student B", practiced: true },
  { user_id: "sample-c", display_name: "Student C", practiced: true },
  { user_id: "sample-d", display_name: "Student D", practiced: false },
  { user_id: "sample-e", display_name: "Student E", practiced: false },
];

const WEEKS: CoachWeek[] = [
  ["2026-10-05", 42, 21, 3], ["2026-10-12", 61, 33, 4], ["2026-10-19", 55, 29, 4],
  ["2026-10-26", 70, 41, 5], ["2026-11-02", 48, 27, 3], ["2026-11-09", 66, 41, 4],
  ["2026-11-16", 73, 47, 5], ["2026-11-23", 4, 3, 1], ["2026-11-30", 58, 38, 4],
  ["2026-12-07", 64, 44, 4], ["2026-12-14", 71, 47, 5], ["2026-12-21", 33, 24, 3],
].map(([week_start, tries, correct, practiced]) => ({
  week_start: String(week_start),
  tries: Number(tries),
  correct: Number(correct),
  practiced: Number(practiced),
}));

const MISSED: MissedQuestion[] = [
  {
    question_id: "sample-1",
    source_name: "Made-up test",
    source_detail: "#14",
    prompt: "What is $\\frac{1}{2} + \\frac{1}{3}$?",
    topics: ["Sample topic 1"],
    tried: 5,
    missed: 4,
    common_wrong: "B",
    correct_choice: "D",
  },
  {
    question_id: "sample-2",
    source_name: "Made-up test",
    source_detail: "#22",
    prompt: "How many solutions does $x^2 = 9$ have?",
    topics: ["Sample topic 3"],
    tried: 4,
    missed: 2,
    common_wrong: null,
    correct_choice: "C",
  },
];

const CONTEST_TOPICS: ContestTopic[] = [
  ...[[1, 66], [3, 48], [2, 39], [6, 21], [4, 12]].map(([id, questions]) => ({
    contest: "month_1", topic_id: `topic-${id}`, topic_name: `Sample topic ${id}`, questions,
    contest_questions: 300,
  })),
  ...[[5, 60], [2, 44], [1, 30]].map(([id, questions]) => ({
    contest: "month_2", topic_id: `topic-${id}`, topic_name: `Sample topic ${id}`, questions,
    contest_questions: 240,
  })),
];

/** Student A has done plenty, and each one after that a bit less. Student E hasn't started. */
const studentPage = ({ display_name, practiced }: CoachStudent, index: number): StudentPage => ({
  display_name,
  practiced,
  division_id: "sample-1",
  division_name: "Alpha",
  topics: TOPICS.map(({ topic_id, topic_name, answered, correct }, i) => {
    const count = index === 4 ? 0 : Math.max(0, Math.round(answered / 5) - index * 3);
    const right = Math.round((count * correct) / answered);
    const tries = count >= 10 ? Math.floor(count / 2) : 0;
    return {
      topic_id,
      topic_name,
      answered: count,
      correct: right,
      percent: count > 0 ? Math.round((100 * right) / count) : null,
      before_tries: tries,
      before_right: Math.floor(tries / 3) + (i % 2),
      recent_tries: tries,
      recent_right: Math.ceil(tries / 2),
    };
  }),
  mocks: [
    { taken_on: "2026-10-14", score: 52, best: 150 },
    { taken_on: "2026-11-04", score: 66, best: 150 },
    { taken_on: "2026-11-18", score: 63, best: 150 },
    { taken_on: "2026-12-09", score: 88, best: 150 },
  ].slice(0, 4 - index),
});

export const SAMPLE = {
  divisions: [
    division(1, "Alpha", 5, 3, [191, 113, 180, 111]),
    division(2, "Mu", 5, 2, [120, 82, 131, 86]),
    division(3, "Theta", 5, 4, [8, 5, 95, 70]),
    division(4, "Statistics", 0, 0, [0, 0, 0, 0]),
  ],
  // The same page for every made-up division.
  division: {
    topics: TOPICS,
    weeks: WEEKS,
    missed: MISSED,
    contestTopics: CONTEST_TOPICS,
    students: STUDENTS,
  },
  students: Object.fromEntries(
    STUDENTS.map((student, i) => [student.user_id, studentPage(student, i)]),
  ) as Record<string, StudentPage | undefined>,
};
