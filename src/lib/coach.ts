import "server-only";
import { cache } from "react";
import type { Member } from "@/lib/account";
import { SAMPLE } from "@/lib/coach-sample";
import { createClient } from "@/lib/supabase/server";

// What the coach dashboard shows (tasks 2.1 and 2.2). The database functions check that the
// person is a coach, and they only give totals: never which answers a student gave.
//
// Site admins who aren't coaches get made-up students instead, so they can test the pages without
// seeing their teammates' numbers.

/** First tries in the last 4 weeks, and in the 4 weeks before that. */
export type Trend = {
  recent_tries: number;
  recent_right: number;
  before_tries: number;
  before_right: number;
};

export type CoachDivision = Trend & {
  division_id: string;
  division_name: string;
  students: number;
  practiced: number;
  has_questions: boolean;
  lowest_topic: string | null;
};
export type CoachTopic = Trend & {
  topic_id: string;
  topic_name: string;
  students: number;
  answered: number;
  correct: number;
};
export type CoachWeek = { week_start: string; tries: number; correct: number; practiced: number };
export type MissedQuestion = {
  question_id: string;
  source_name: string;
  source_detail: string | null;
  prompt: string;
  topics: string[] | null;
  tried: number;
  missed: number;
  common_wrong: string | null;
  correct_choice: string | null;
};
export type ContestTopic = {
  /** One of the ids in contests.ts. */
  contest: string;
  topic_id: string;
  topic_name: string;
  questions: number;
  contest_questions: number;
};
export type CoachStudent = { user_id: string; display_name: string; practiced: boolean };
export type StudentTopic = Trend & {
  topic_id: string;
  topic_name: string;
  answered: number;
  correct: number;
  percent: number | null;
};
export type StudentPage = {
  display_name: string;
  division_id: string;
  division_name: string;
  practiced: boolean;
  topics: StudentTopic[];
  mocks: { taken_on: string; score: number; best: number }[];
};

/** Only coaches see real students. */
export const seesRealStudents = (member: Member) => member.role === "coach";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Calls one database function. We have no generated database types, so `Row` says what it returns. */
async function ask<Row>(name: string, input: Record<string, string>): Promise<Row[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(name, input);
  if (error) throw new Error("Couldn't load the team's progress.");
  return (data ?? []) as Row[];
}

// `cache` because a division's page needs this list too, for the division's name.
const askDivisions = cache((teamId: string) =>
  ask<CoachDivision>("coach_divisions", { target_team_id: teamId }),
);

export async function getCoachDivisions(member: Member): Promise<CoachDivision[]> {
  return seesRealStudents(member) ? askDivisions(member.team.id) : SAMPLE.divisions;
}

/** Everything on one division's page, or null if there's no such division. */
export async function getCoachDivision(member: Member, divisionId: string) {
  const division = (await getCoachDivisions(member)).find((d) => d.division_id === divisionId);
  if (!division) return null;
  if (!seesRealStudents(member)) return { division, ...SAMPLE.division };

  const input = { target_team_id: member.team.id, target_division_id: divisionId };
  const [topics, weeks, missed, contestTopics, students] = await Promise.all([
    ask<CoachTopic>("coach_topics", input),
    ask<CoachWeek>("coach_weeks", input),
    ask<MissedQuestion>("coach_missed_questions", input),
    ask<ContestTopic>("coach_contest_topics", input),
    ask<CoachStudent>("coach_students", input),
  ]);
  return { division, topics, weeks, missed, contestTopics, students };
}

/** One student's page, or null if they aren't a current student on the team. */
export async function getCoachStudent(member: Member, userId: string): Promise<StudentPage | null> {
  if (!seesRealStudents(member)) return SAMPLE.students[userId] ?? null;
  if (!UUID.test(userId)) return null;

  const input = { target_team_id: member.team.id, target_user_id: userId };
  const [people, topics, mocks] = await Promise.all([
    ask<Omit<StudentPage, "topics" | "mocks">>("coach_student", input),
    ask<StudentTopic>("coach_student_topics", input),
    ask<StudentPage["mocks"][number]>("coach_student_mocks", input),
  ]);
  return people.length > 0 ? { ...people[0], topics, mocks } : null;
}
