// Checks the database access rules with made-up users. Run: npm run test:db
//
// It starts a small Postgres in memory (PGlite), applies the real migration files, then
// pretends to be different people. Nothing here touches our Supabase project, and every
// name and question is invented.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { before, beforeEach, afterEach, describe, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { isRight, keyFor } from "../../src/lib/typed-answer.ts";

const here = (path) => new URL(path, import.meta.url);
// PGlite gives decimals back as text. Our real API sends them as numbers, so do the same here.
const db = new PGlite({ parsers: { 1700: Number } });

// Readable fake ids: id("a1") -> 00000000-0000-0000-0000-0000000000a1
const id = (short) => `00000000-0000-0000-0000-${short.padStart(12, "0")}`;

// Team 1: a coach and two students. Team 2 is at another school.
const COACH = id("c1");
const ANA = id("a1");
const BEN = id("a2");
const COACH_2 = id("c2");
const ZOE = id("a3");
const ADMIN = id("ad"); // site admin, and also a normal student on team 1
const NEWBIE = id("a4"); // has a profile but no team
const TEAM_1 = id("71");
const TEAM_2 = id("72");
const DIVISION = id("d1");
const AMC_10 = "00000000-0000-4000-8000-000000000111"; // these two come from a migration
const AMC_12 = "00000000-0000-4000-8000-000000000112";
const TOPIC = id("70");
const TOPIC_TEAM_2 = id("702");
const SOURCE_1 = id("51");
const SOURCE_2 = id("52");
const Q_ANSWERED = id("e1"); // verified, Ana has been graded on it
const Q_IN_PROGRESS = id("e2"); // verified, in Ana's unfinished set
const Q_NEVER_SEEN = id("e3"); // verified, Ana hasn't tried it
const Q_UNVERIFIED = id("e4");
const Q_TEAM_2 = id("e5"); // verified, but team 2's
const ATTEMPT_DONE = id("b1");
const ATTEMPT_OPEN = id("b2");
const ATTEMPT_BEN = id("b3");
const ATTEMPT_ZOE = id("b4");

const OWNER = "postgres";

/** Run SQL as someone: a user id, "anon" (logged out), "server", "auth" (Supabase's own
 *  login system) or OWNER. */
async function as(who, sql, params = []) {
  await db.exec("reset role");
  const role = { anon: "anon", server: "service_role", auth: "supabase_auth_admin", [OWNER]: null };
  const isUser = !(who in role);
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [isUser ? who : ""]);
  const dbRole = isUser ? "authenticated" : role[who];
  if (dbRole) await db.exec(`set role ${dbRole}`);
  // A savepoint lets a test carry on after an error it expected.
  await db.exec("savepoint step");
  try {
    return await db.query(sql, params);
  } catch (error) {
    await db.exec("rollback to savepoint step");
    throw error;
  } finally {
    await db.exec("reset role");
  }
}

const rows = async (...args) => (await as(...args)).rows;
/** First column of every row, sorted, for easy comparing. */
const list = async (...args) => (await rows(...args)).map((r) => Object.values(r)[0]).sort();
const changed = async (...args) => (await as(...args)).affectedRows;
const DENIED = /permission denied|row-level security/;

/** Makes the season start 300 days ago, so a test about "last week" still works in early August. */
const longSeason = () => as(OWNER, `create or replace function private.season_start(target_team_id uuid, moment timestamptz)
  returns timestamptz language sql stable as $$ select moment - interval '300 days' $$`);

before(async () => {
  await db.exec(readFileSync(here("fake-supabase.sql"), "utf8"));
  const folder = here("../migrations/");
  for (const file of readdirSync(folder).sort()) {
    await db.exec(readFileSync(new URL(file, folder), "utf8"));
  }

  await db.exec(`
    insert into auth.users select unnest(array['${[
      COACH, ANA, BEN, COACH_2, ZOE, ADMIN, NEWBIE,
    ].join("','")}']::uuid[]);
    insert into public.profiles (id, display_name) values
      ('${COACH}', 'Coach One'), ('${ANA}', 'Ana'), ('${BEN}', 'Ben'),
      ('${COACH_2}', 'Coach Two'), ('${ZOE}', 'Zoe'), ('${ADMIN}', 'Admin'),
      ('${NEWBIE}', 'Newbie');
    insert into public.site_admins (user_id) values ('${ADMIN}');
    insert into public.schools (id, name) values
      ('${id("1")}', 'Example High'), ('${id("2")}', 'Sample High');
    insert into public.teams (id, school_id, name) values
      ('${TEAM_1}', '${id("1")}', 'Team One'), ('${TEAM_2}', '${id("2")}', 'Team Two');
    insert into public.team_memberships (team_id, user_id, role) values
      ('${TEAM_1}', '${COACH}', 'coach'), ('${TEAM_1}', '${ANA}', 'student'),
      ('${TEAM_1}', '${BEN}', 'student'), ('${TEAM_1}', '${ADMIN}', 'student'),
      ('${TEAM_2}', '${COACH_2}', 'coach'), ('${TEAM_2}', '${ZOE}', 'student');

    insert into public.divisions (id, name) values ('${DIVISION}', 'Made-up Division');
    insert into public.topics (id, team_id, name) values
      ('${TOPIC}', null, 'Made-up shared topic'),
      ('${TOPIC_TEAM_2}', '${TEAM_2}', 'Made-up private topic');
    insert into public.topic_divisions values
      ('${TOPIC}', '${DIVISION}'), ('${TOPIC_TEAM_2}', '${DIVISION}');
    insert into public.sources (id, team_id, kind, name) values
      ('${SOURCE_1}', '${TEAM_1}', 'other', 'Made-up test'),
      ('${SOURCE_2}', '${TEAM_2}', 'other', 'Another made-up test');

    insert into public.questions (id, team_id, division_id, source_id, prompt, choices)
    select q::uuid, t::uuid, '${DIVISION}', s::uuid, 'What is $1 + 1$?', '{1,2,3,4,5}'
    from (values
      ('${Q_ANSWERED}', '${TEAM_1}', '${SOURCE_1}'),
      ('${Q_IN_PROGRESS}', '${TEAM_1}', '${SOURCE_1}'),
      ('${Q_NEVER_SEEN}', '${TEAM_1}', '${SOURCE_1}'),
      ('${Q_UNVERIFIED}', '${TEAM_1}', '${SOURCE_1}'),
      ('${Q_TEAM_2}', '${TEAM_2}', '${SOURCE_2}')) v(q, t, s);
    insert into public.question_answers (question_id, correct_choice, solution)
      select id, 'B', 'Count.' from public.questions;
    update public.questions set verified = true where id <> '${Q_UNVERIFIED}';
    insert into public.question_topics select id, '${TOPIC}' from public.questions;

    insert into public.set_templates (name, team_id, mode, scoring) values
      ('Shared format', null, 'mock', '{"shape":"per_answer","correct":5,"wrong":0,"blank":1}'),
      ('Team 2 format', '${TEAM_2}', 'mock', '{"shape":"per_answer","correct":5,"wrong":0,"blank":1}');
    insert into public.attempts (id, user_id, team_id, mode, scoring, status, submitted_at, score) values
      ('${ATTEMPT_DONE}', '${ANA}', '${TEAM_1}', 'mock', '{}', 'submitted', now(), 5),
      ('${ATTEMPT_OPEN}', '${ANA}', '${TEAM_1}', 'mock', '{}', 'in_progress', null, null),
      ('${ATTEMPT_BEN}', '${BEN}', '${TEAM_1}', 'mock', '{}', 'submitted', now(), 0),
      ('${ATTEMPT_ZOE}', '${ZOE}', '${TEAM_2}', 'mock', '{}', 'submitted', now(), 5);
    insert into public.responses
      (attempt_id, question_id, position, answer, is_correct, points, graded_at) values
      ('${ATTEMPT_DONE}', '${Q_ANSWERED}', 1, 'B', true, 5, now()),
      ('${ATTEMPT_OPEN}', '${Q_IN_PROGRESS}', 1, 'B', null, null, null),
      -- Ben WAS graded on the question Ana never saw. That must not unlock it for Ana.
      ('${ATTEMPT_BEN}', '${Q_NEVER_SEEN}', 1, 'A', false, 0, now()),
      ('${ATTEMPT_ZOE}', '${Q_TEAM_2}', 1, 'B', true, 5, now());
    insert into public.points_ledger (user_id, team_id, amount, reason) values
      ('${ANA}', '${TEAM_1}', 10, 'test'), ('${BEN}', '${TEAM_1}', 5, 'test'),
      ('${ZOE}', '${TEAM_2}', 7, 'test');
    insert into public.daily_activity (user_id, team_id, activity_date) values
      ('${ANA}', '${TEAM_1}', '2099-01-05'), ('${BEN}', '${TEAM_1}', '2099-01-05'),
      ('${ZOE}', '${TEAM_2}', '2099-01-05');
  `);
});

// Each test's changes are undone afterwards, so tests can't affect each other.
beforeEach(() => db.exec("begin"));
afterEach(() => db.exec("rollback"));

describe("every table", () => {
  test("has RLS turned on", async () => {
    const tables = await rows(OWNER, `
      select relname, relrowsecurity from pg_class
      where relnamespace = 'public'::regnamespace and relkind = 'r'`);
    assert.equal(tables.length, 27);
    assert.deepEqual(tables.filter((t) => !t.relrowsecurity), []);
  });

  test("is closed to people who aren't logged in", async () => {
    const tables = await list(OWNER, `select relname from pg_class
      where relnamespace = 'public'::regnamespace and relkind = 'r'`);
    for (const table of tables) {
      await assert.rejects(as("anon", `select * from public.${table}`), /permission denied/, table);
    }
    await assert.rejects(as("anon", "select public.join_team('ABCDEFGH')"), /permission denied/);
  });

  test("created later is closed to browsers until someone grants access", async () => {
    await as(OWNER, "create table public.future_table (secret text)");
    await as(OWNER, "create function public.future_function() returns int language sql as 'select 1'");
    for (const who of ["anon", ANA]) {
      await assert.rejects(as(who, "select * from public.future_table"), /permission denied/);
      await assert.rejects(as(who, "select public.future_function()"), /permission denied/);
    }
    await as("server", "select * from public.future_table");
  });
});

describe("questions", () => {
  test("a student sees only their team's verified questions", async () => {
    assert.deepEqual(await list(ANA, "select id from public.questions"),
      [Q_ANSWERED, Q_IN_PROGRESS, Q_NEVER_SEEN]);
    assert.deepEqual(await list(ZOE, "select id from public.questions"), [Q_TEAM_2]);
    assert.deepEqual(await list(NEWBIE, "select id from public.questions"), []);
  });

  test("topic tags don't reveal hidden questions", async () => {
    assert.deepEqual(await list(ANA, "select question_id from public.question_topics"),
      [Q_ANSWERED, Q_IN_PROGRESS, Q_NEVER_SEEN]);
  });

  test("a coach sees their team's unverified questions, but not another team's", async () => {
    assert.deepEqual(await list(COACH, "select id from public.questions"),
      [Q_ANSWERED, Q_IN_PROGRESS, Q_NEVER_SEEN, Q_UNVERIFIED]);
  });

  test("a student can't add, edit, verify or delete questions", async () => {
    await assert.rejects(as(ANA, `insert into public.questions
      (team_id, division_id, source_id, prompt, choices)
      values ('${TEAM_1}', '${DIVISION}', '${SOURCE_1}', 'x', '{1,2}')`), DENIED);
    assert.equal(await changed(ANA, "update public.questions set prompt = 'hacked'"), 0);
    assert.equal(await changed(ANA, "update public.questions set verified = true"), 0);
    assert.equal(await changed(ANA, "delete from public.questions"), 0);
  });

  test("a coach can't edit another team's questions or give them away", async () => {
    assert.equal(await changed(COACH, "update public.questions set prompt = 'x' where id = $1", [Q_TEAM_2]), 0);
    await assert.rejects(as(COACH, `update public.questions
      set team_id = '${TEAM_2}', source_id = '${SOURCE_2}' where id = $1`, [Q_UNVERIFIED]), DENIED);
  });

  test("a coach can add a question, its answer, and verify it", async () => {
    const [{ id: q }] = await rows(COACH, `insert into public.questions
      (team_id, division_id, source_id, prompt, choices)
      values ('${TEAM_1}', '${DIVISION}', '${SOURCE_1}', 'New', '{1,2,3,4}') returning id`);
    const verify = [COACH, "update public.questions set verified = true where id = $1", [q]];
    await assert.rejects(as(...verify), /needs_matching_answer/, "no answer yet");
    await as(COACH, "insert into public.question_answers (question_id, correct_choice) values ($1, 'E')", [q]);
    await assert.rejects(as(...verify), /needs_matching_answer/, "E, but only four choices");
    await as(COACH, "update public.question_answers set correct_choice = 'D' where question_id = $1", [q]);
    await as(...verify);
    const [saved] = await rows(COACH, "select verified_by, verified_at, created_by from public.questions where id = $1", [q]);
    assert.equal(saved.verified_by, COACH);
    assert.equal(saved.created_by, COACH);
    assert.ok(saved.verified_at);
    // Once verified, the answer can't be broken or deleted.
    await assert.rejects(as(COACH, "update public.question_answers set correct_choice = 'E' where question_id = $1", [q]), /needs_matching_answer/);
    await assert.rejects(as("server", "delete from public.question_answers where question_id = $1", [q]), /needs_matching_answer/);
    assert.equal(await changed(COACH, "delete from public.questions where id = $1", [q]), 1);
  });

  test("free-response questions need a list of answers instead of choices", async () => {
    const [{ id: q }] = await rows(COACH, `insert into public.questions
      (team_id, division_id, source_id, prompt, question_type)
      values ('${TEAM_1}', '${DIVISION}', '${SOURCE_1}', 'New', 'free_response') returning id`);
    await assert.rejects(as(COACH, "insert into public.question_answers (question_id, accepted_answers) values ($1, '{}')", [q]), /one_kind_of_answer|a_key_for_each_answer/);
    await assert.rejects(as(COACH, "insert into public.question_answers (question_id, accepted_answers) values ($1, '{7/2}')", [q]), /a_key_for_each_answer/);
    await as(COACH, `insert into public.question_answers (question_id, accepted_answers, answer_keys)
      values ($1, '{7/2}', $2)`, [q, JSON.stringify([keyFor("7/2")])]);
    await assert.rejects(as(COACH, "update public.question_answers set accepted_answers = '{7/2,9/2}' where question_id = $1", [q]), /a_key_for_each_answer/);
    assert.equal(await changed(COACH, "update public.questions set verified = true where id = $1", [q]), 1);
  });
});

describe("correct answers", () => {
  const seen = "select question_id from public.question_answers";

  test("a student sees one only after being graded on that question", async () => {
    assert.deepEqual(await list(ANA, seen), [Q_ANSWERED]);
    assert.deepEqual(await list(BEN, seen), [Q_NEVER_SEEN]);
    assert.deepEqual(await list(NEWBIE, seen), []);
  });

  test("grading unlocks it", async () => {
    await as("server", `update public.responses set is_correct = true, points = 5, graded_at = now()
      where attempt_id = '${ATTEMPT_OPEN}'`);
    assert.deepEqual(await list(ANA, seen), [Q_ANSWERED, Q_IN_PROGRESS]);
  });

  test("it locks again if the question is unverified or the student is removed", async () => {
    await as(COACH, "update public.questions set verified = false where id = $1", [Q_ANSWERED]);
    assert.deepEqual(await list(ANA, seen), []);
    await as(COACH, "update public.team_memberships set removed_at = now() where user_id = $1", [BEN]);
    assert.deepEqual(await list(BEN, seen), []);
  });

  test("a coach sees all of their own team's, and only those", async () => {
    assert.deepEqual(await list(COACH, seen), [Q_ANSWERED, Q_IN_PROGRESS, Q_NEVER_SEEN, Q_UNVERIFIED]);
  });

  test("a student can't change or add one", async () => {
    assert.equal(await changed(ANA, "update public.question_answers set correct_choice = 'A'"), 0);
    await as(OWNER, "delete from public.question_answers where question_id = $1", [Q_UNVERIFIED]);
    await assert.rejects(as(ANA, "insert into public.question_answers (question_id, correct_choice) values ($1, 'A')", [Q_UNVERIFIED]), DENIED);
  });
});

describe("lessons and steps", () => {
  const LESSON = id("1e1"); // Ana's graded question uses it, and so does one she hasn't seen
  const LESSON_EXTRA = id("1e2"); // the second lesson for her graded question
  const LESSON_HIDDEN = id("1e3"); // only used by questions Ana hasn't been graded on
  const LESSON_UNUSED = id("1e4");
  const LESSON_TEAM_2 = id("1e5");
  const lessons = "select id from public.lessons";
  const steps = "select question_id from public.question_steps";

  // Everything starts out checked, so each test shows what else keeps it hidden.
  beforeEach(() => db.exec(`
    insert into public.lessons (id, team_id, import_key, title, big_idea, verified)
    select l::uuid, t::uuid, 'lesson-' || l, 'Made-up lesson', 'Count on your fingers.', true
    from (values ('${LESSON}', '${TEAM_1}'), ('${LESSON_EXTRA}', '${TEAM_1}'),
      ('${LESSON_HIDDEN}', '${TEAM_1}'), ('${LESSON_UNUSED}', '${TEAM_1}'),
      ('${LESSON_TEAM_2}', '${TEAM_2}')) v(l, t);
    insert into public.question_steps
      (question_id, team_id, lesson_id, extra_lesson_id, steps, verified) values
      ('${Q_ANSWERED}', '${TEAM_1}', '${LESSON}', '${LESSON_EXTRA}', '1. Count.', true),
      ('${Q_IN_PROGRESS}', '${TEAM_1}', '${LESSON_HIDDEN}', null, '1. Count.', true),
      ('${Q_NEVER_SEEN}', '${TEAM_1}', '${LESSON_HIDDEN}', '${LESSON}', '1. Count.', true),
      ('${Q_UNVERIFIED}', '${TEAM_1}', '${LESSON_HIDDEN}', null, '1. Count.', true),
      ('${Q_TEAM_2}', '${TEAM_2}', '${LESSON_TEAM_2}', null, '1. Count.', true);
  `));

  test("a student sees them only for questions they were graded on", async () => {
    assert.deepEqual(await list(ANA, steps), [Q_ANSWERED]);
    assert.deepEqual(await list(ANA, lessons), [LESSON, LESSON_EXTRA]);
    assert.deepEqual(await list(BEN, steps), [Q_NEVER_SEEN]);
    assert.deepEqual(await list(BEN, lessons), [LESSON, LESSON_HIDDEN]);
    assert.deepEqual(await list(ZOE, steps), [Q_TEAM_2]);
    assert.deepEqual(await list(ZOE, lessons), [LESSON_TEAM_2]);
    assert.deepEqual(await list(NEWBIE, steps), []);
    assert.deepEqual(await list(NEWBIE, lessons), []);
  });

  test("grading unlocks them", async () => {
    await as("server", `update public.responses set is_correct = true, points = 5, graded_at = now()
      where question_id = $1`, [Q_IN_PROGRESS]);
    assert.deepEqual(await list(ANA, steps), [Q_ANSWERED, Q_IN_PROGRESS]);
    assert.deepEqual(await list(ANA, lessons), [LESSON, LESSON_EXTRA, LESSON_HIDDEN]);
  });

  test("a student sees only checked ones", async () => {
    await as(COACH, "update public.lessons set verified = false where id = $1", [LESSON]);
    assert.deepEqual(await list(ANA, lessons), [LESSON_EXTRA]);
    assert.deepEqual(await list(ANA, steps), [Q_ANSWERED], "the steps were checked separately");

    await as(COACH, "update public.question_steps set verified = false where question_id = $1", [Q_ANSWERED]);
    assert.deepEqual(await list(ANA, steps), []);
    assert.deepEqual(await list(ANA, lessons), [], "nothing Ana can see uses these anymore");
  });

  test("they lock again if the question is unverified or the student is removed", async () => {
    await as(OWNER, "update public.questions set verified = false where id = $1", [Q_ANSWERED]);
    assert.deepEqual(await list(ANA, steps), []);
    assert.deepEqual(await list(ANA, lessons), []);
    await as(OWNER, "update public.team_memberships set removed_at = now() where user_id = $1", [BEN]);
    assert.deepEqual(await list(BEN, steps), []);
    assert.deepEqual(await list(BEN, lessons), []);
  });

  test("a coach sees and edits all of their own team's, and only those", async () => {
    await as(OWNER, "update public.lessons set verified = false");
    await as(OWNER, "update public.question_steps set verified = false");
    assert.deepEqual(await list(COACH, lessons), [LESSON, LESSON_EXTRA, LESSON_HIDDEN, LESSON_UNUSED]);
    assert.deepEqual(await list(COACH, steps), [Q_ANSWERED, Q_IN_PROGRESS, Q_NEVER_SEEN, Q_UNVERIFIED]);
    assert.deepEqual(await list(COACH_2, lessons), [LESSON_TEAM_2]);
    assert.deepEqual(await list(COACH_2, steps), [Q_TEAM_2]);
    assert.equal((await list(ADMIN, lessons)).length, 5);

    assert.equal(await changed(COACH, "update public.lessons set title = 'Better title'"), 4);
    assert.equal(await changed(COACH, "update public.question_steps set easy_mistake = 'Miscounting'"), 4);
    await assert.rejects(as(COACH, "update public.lessons set team_id = $1 where id = $2", [TEAM_2, LESSON_UNUSED]), DENIED);
    await assert.rejects(as(COACH, `insert into public.lessons (team_id, import_key, title, big_idea)
      values ($1, 'new', 'New', 'New')`, [TEAM_2]), DENIED);
  });

  test("a student can't add, edit, check or delete them", async () => {
    for (const table of ["lessons", "question_steps"]) {
      assert.equal(await changed(ANA, `update public.${table} set verified = false`), 0, table);
      assert.equal(await changed(ANA, `delete from public.${table}`), 0, table);
    }
    await assert.rejects(as(ANA, `insert into public.lessons (team_id, import_key, title, big_idea)
      values ($1, 'mine', 'Mine', 'Mine')`, [TEAM_1]), DENIED);
    await as(OWNER, "delete from public.question_steps where question_id = $1", [Q_ANSWERED]);
    await assert.rejects(as(ANA, `insert into public.question_steps (question_id, team_id, lesson_id, steps)
      values ($1, $2, $3, 'Mine')`, [Q_ANSWERED, TEAM_1, LESSON]), DENIED);
  });

  test("a question can't use another team's lesson", async () => {
    // Not even a site admin, who can edit both teams.
    for (const column of ["lesson_id", "extra_lesson_id"]) {
      await assert.rejects(as(ADMIN, `update public.question_steps set ${column} = $1 where question_id = $2`,
        [LESSON_TEAM_2, Q_ANSWERED]), /foreign key/, column);
    }
    await assert.rejects(as(ADMIN, "update public.question_steps set team_id = $1 where question_id = $2",
      [TEAM_2, Q_ANSWERED]), /foreign key/);
    await assert.rejects(as(COACH, "update public.question_steps set extra_lesson_id = lesson_id"), /two_different_lessons/);
  });

  test("the database records who checked one, and forgets if it's unchecked", async () => {
    for (const [table, key, row] of [["lessons", "id", LESSON_UNUSED], ["question_steps", "question_id", Q_ANSWERED]]) {
      const check = (who, verified) => as(who, `update public.${table}
        set verified = $1, verified_by = $2 where ${key} = $3`, [verified, BEN, row]);
      const record = async () => (await rows(OWNER, `select verified_by, verified_at from public.${table} where ${key} = $1`, [row]))[0];

      await check(COACH, false);
      assert.deepEqual(await record(), { verified_by: null, verified_at: null }, table);
      await check(COACH, true); // says it was Ben, but it wasn't
      assert.equal((await record()).verified_by, COACH, table);
      assert.ok((await record()).verified_at, table);
      await check(ADMIN, true); // already checked, so the first person stays
      assert.equal((await record()).verified_by, COACH, table);
    }
    await as(OWNER, "delete from auth.users where id = $1", [COACH]);
    const [left] = await rows(OWNER, "select verified, verified_by from public.lessons where id = $1", [LESSON_UNUSED]);
    assert.deepEqual(left, { verified: true, verified_by: null }, "deleting the checker's login keeps it checked");
  });

  test("adding or removing them leaves the question verified", async () => {
    const question = async () =>
      (await rows(OWNER, "select verified, verified_at from public.questions where id = $1", [Q_ANSWERED]))[0];
    const original = await question();
    await as(COACH, "update public.question_steps set steps = 'Better' where question_id = $1", [Q_ANSWERED]);
    await as(COACH, "delete from public.question_steps where question_id = $1", [Q_ANSWERED]);
    await as(COACH, `insert into public.question_steps (question_id, team_id, lesson_id, steps)
      values ($1, $2, $3, '1. Count.')`, [Q_ANSWERED, TEAM_1, LESSON]);
    assert.equal(original.verified, true);
    assert.deepEqual(await question(), original);
  });

  test("a lesson in use can't be deleted, and a deleted question takes its steps along", async () => {
    await assert.rejects(as(COACH, "delete from public.lessons where id = $1", [LESSON]), /foreign key/);
    assert.equal(await changed(COACH, "delete from public.lessons where id = $1", [LESSON_UNUSED]), 1);
    await as(COACH, "delete from public.questions where id = $1", [Q_UNVERIFIED]);
    assert.deepEqual(await list(COACH, steps), [Q_ANSWERED, Q_IN_PROGRESS, Q_NEVER_SEEN]);
    assert.ok((await list(COACH, lessons)).includes(LESSON_HIDDEN), "the shared lesson stays");
  });
});

describe("the lessons page", () => {
  const LONG = id("2e1"); // checked
  const LONG_DRAFT = id("2e2");
  const LONG_TEAM_2 = id("2e3");
  const SHORT = id("2e4"); // checked, but only for the questions that use it
  const lessons = "select id from public.lessons";
  const places = "select lesson_id from public.lesson_topics";
  const place = (lesson, topic = TOPIC) =>
    [`insert into public.lesson_topics (lesson_id, division_id, topic_id) values ($1, $2, $3)`, [lesson, DIVISION, topic]];

  beforeEach(() => db.exec(`
    insert into public.lessons (id, team_id, import_key, title, body, big_idea, verified) values
      ('${LONG}', '${TEAM_1}', 'long', 'Made-up', 'Count.', null, true),
      ('${LONG_DRAFT}', '${TEAM_1}', 'draft', 'Made-up', 'Count.', null, false),
      ('${LONG_TEAM_2}', '${TEAM_2}', 'long', 'Made-up', 'Count.', null, true),
      ('${SHORT}', '${TEAM_1}', 'short', 'Made-up', null, 'Count.', true);
    insert into public.lesson_topics (lesson_id, division_id, topic_id)
      select id, '${DIVISION}', '${TOPIC}' from public.lessons;`));

  test("students see their own team's checked long lessons, and where they're listed", async () => {
    for (const who of [ANA, BEN]) {
      assert.deepEqual(await list(who, lessons), [LONG]);
      assert.deepEqual(await list(who, places), [LONG]);
    }
    assert.deepEqual(await list(ZOE, lessons), [LONG_TEAM_2]);
    assert.deepEqual(await list(ZOE, places), [LONG_TEAM_2]);
    assert.deepEqual(await list(NEWBIE, lessons), []);
    assert.deepEqual(await list(NEWBIE, places), []);
  });

  test("coaches see and list their own team's, checked or not", async () => {
    assert.deepEqual(await list(COACH, places), [LONG, LONG_DRAFT, SHORT]);
    assert.equal(await changed(COACH, "delete from public.lesson_topics"), 3);
    assert.equal(await changed(COACH, ...place(LONG)), 1);
    await assert.rejects(as(COACH, ...place(LONG_TEAM_2)), DENIED);
  });

  test("students can't change where lessons are listed", async () => {
    assert.equal(await changed(ANA, "delete from public.lesson_topics"), 0);
    await as(OWNER, "delete from public.lesson_topics");
    await assert.rejects(as(ANA, ...place(LONG)), DENIED);
  });

  test("a lesson needs words, and a topic its division really has", async () => {
    await assert.rejects(as(COACH, `insert into public.lessons (team_id, import_key, title)
      values ($1, 'empty', 'Made-up')`, [TEAM_1]), /lesson_has_words/);
    await as(OWNER, "delete from public.topic_divisions where topic_id = $1", [TOPIC_TEAM_2]);
    await assert.rejects(as(OWNER, ...place(LONG, TOPIC_TEAM_2)), /foreign key/);
  });
});

describe("attempts, points and streaks", () => {
  test("a student sees only their own", async () => {
    assert.deepEqual(await list(ANA, "select id from public.attempts"), [ATTEMPT_DONE, ATTEMPT_OPEN]);
    assert.deepEqual(await list(ANA, "select attempt_id from public.responses"), [ATTEMPT_DONE, ATTEMPT_OPEN]);
    assert.deepEqual(await list(ANA, "select user_id from public.points_ledger"), [ANA]);
    assert.deepEqual(await list(ANA, "select user_id from public.daily_activity"), [ANA]);
  });

  // Coaches get totals from the dashboard's functions instead (see "coach dashboard").
  test("coaches and site admins can't read anyone else's", async () => {
    for (const who of [COACH, ADMIN]) {
      for (const table of ["attempts", "responses", "points_ledger", "daily_activity", "ciphering_rounds"]) {
        assert.deepEqual(await rows(who, `select * from public.${table}`), [], table);
      }
    }
  });

  test("a student can't write any of them, not even their own", async () => {
    for (const sql of [
      `insert into public.attempts (user_id, team_id, mode, scoring) values ('${ANA}', '${TEAM_1}', 'mock', '{}')`,
      "update public.attempts set score = 120",
      "update public.responses set answer = 'B'",
      `insert into public.responses (attempt_id, question_id, position) values ('${ATTEMPT_OPEN}', '${Q_NEVER_SEEN}', 2)`,
      `insert into public.points_ledger (user_id, team_id, amount, reason) values ('${ANA}', '${TEAM_1}', 999, 'x')`,
      `insert into public.daily_activity values ('${TEAM_1}', '${ANA}', '2027-01-06')`,
      "delete from public.attempts",
    ]) {
      await assert.rejects(as(ANA, sql), /permission denied/, sql);
    }
  });

  test("the server can write them, but not for a team the student isn't in", async () => {
    const start = "insert into public.attempts (user_id, team_id, mode, scoring) values ($1, $2, 'mock', '{}')";
    await as("server", start, [ANA, TEAM_1]);
    await assert.rejects(as("server", start, [ANA, TEAM_2]), /foreign key/);
  });

  test("a response can't be half graded", async () => {
    await assert.rejects(as("server", `update public.responses set is_correct = true
      where attempt_id = '${ATTEMPT_OPEN}'`), /graded_all_at_once/);
  });
});

describe("signing up", () => {
  const codeOf = async (team) =>
    (await rows(OWNER, "select code from public.team_invites where team_id = $1", [team]))[0].code;
  // What Supabase sends the hook just before it saves a new account.
  const signUp = async (metadata, who = "auth") => {
    const event = { metadata: { name: "before-user-created" }, user: { user_metadata: metadata } };
    return (await rows(who, "select private.require_invite_code($1) as answer", [event]))[0].answer;
  };
  const REFUSED = { error: { http_code: 403, message: "invalid_invite_code" } };

  test("works with any open team's code, however it's typed", async () => {
    const code = await codeOf(TEAM_1);
    assert.deepEqual(await signUp({ invite_code: code }), {});
    assert.deepEqual(await signUp({ invite_code: ` ${code.slice(0, 4).toLowerCase()}-${code.slice(4)} ` }), {});
    assert.deepEqual(await signUp({ invite_code: await codeOf(TEAM_2) }), {});
  });

  test("is refused with a wrong, empty or missing code", async () => {
    for (const metadata of [
      { invite_code: "WRQNGCDE" }, { invite_code: "" }, { invite_code: null }, { invite_code: ["x"] },
      { name: "What Google sends" }, {}, null,
    ]) {
      assert.deepEqual(await signUp(metadata), REFUSED, JSON.stringify(metadata));
    }
    assert.deepEqual((await rows("auth", "select private.require_invite_code('{}') as answer"))[0].answer, REFUSED);
    assert.deepEqual((await rows("auth", "select private.require_invite_code(null) as answer"))[0].answer, REFUSED);
  });

  test("is refused once the code is replaced or joining is closed", async () => {
    const old = await codeOf(TEAM_1);
    await rows(COACH, "select public.change_invite_code($1)", [TEAM_1]);
    assert.deepEqual(await signUp({ invite_code: old }), REFUSED);
    await as(COACH, "update public.team_invites set is_open = false");
    assert.deepEqual(await signUp({ invite_code: await codeOf(TEAM_1) }), REFUSED);
  });

  test("nobody but Supabase's login system can test codes this way", async () => {
    for (const who of ["anon", ANA, COACH]) {
      await assert.rejects(signUp({ invite_code: "ABCDEFGH" }, who), /permission denied/);
    }
    // And that system gets nothing else from us.
    await assert.rejects(as("auth", "select * from public.team_invites"), /permission denied/);
  });
});

describe("joining a team", () => {
  const codeOf = async (team) =>
    (await rows(OWNER, "select code from public.team_invites where team_id = $1", [team]))[0].code;
  const join = (who, code) => rows(who, "select public.join_team($1) as team", [code]);

  test("every team gets its own readable code", async () => {
    const codes = [await codeOf(TEAM_1), await codeOf(TEAM_2)];
    for (const code of codes) assert.match(code, /^[A-HJ-NP-Z2-9]{8}$/);
    assert.notEqual(codes[0], codes[1]);
  });

  test("students can't read codes; coaches read only their own team's", async () => {
    assert.deepEqual(await rows(ANA, "select * from public.team_invites"), []);
    assert.deepEqual(await rows(NEWBIE, "select * from public.team_invites"), []);
    assert.deepEqual(await list(COACH, "select team_id from public.team_invites"), [TEAM_1]);
  });

  test("a code adds you as a student, however it's typed", async () => {
    const code = await codeOf(TEAM_1);
    const typed = ` ${code.slice(0, 4).toLowerCase()}-${code.slice(4)} `;
    assert.deepEqual(await join(NEWBIE, typed), [{ team: TEAM_1 }]);
    assert.deepEqual(await list(NEWBIE, "select role from public.team_memberships where user_id = $1", [NEWBIE]), ["student"]);
    assert.deepEqual(await join(NEWBIE, code), [{ team: TEAM_1 }], "joining twice is harmless");
  });

  test("re-entering the code doesn't demote a coach", async () => {
    await join(COACH, await codeOf(TEAM_1));
    assert.deepEqual(await list(COACH, "select role from public.team_memberships where user_id = $1", [COACH]), ["coach"]);
  });

  test("wrong, empty and switched-off codes don't work", async () => {
    await assert.rejects(join(NEWBIE, "WRQNGCDE"), /invalid_code/);
    await assert.rejects(join(NEWBIE, null), /invalid_code/);
    await as(COACH, "update public.team_invites set is_open = false");
    await assert.rejects(join(NEWBIE, await codeOf(TEAM_1)), /invalid_code/);
  });

  test("a leaked code can be replaced, by the right people only", async () => {
    const old = await codeOf(TEAM_1);
    const change = (who, team) => rows(who, "select public.change_invite_code($1) as code", [team]);
    await assert.rejects(change(ANA, TEAM_1), /not_allowed/);
    await assert.rejects(change(COACH_2, TEAM_1), /not_allowed/);
    const [{ code }] = await change(COACH, TEAM_1);
    assert.notEqual(code, old);
    await assert.rejects(join(NEWBIE, old), /invalid_code/);
    assert.deepEqual(await join(NEWBIE, code), [{ team: TEAM_1 }]);
  });

  test("nobody can skip the code or choose their own role", async () => {
    await assert.rejects(as(NEWBIE, `insert into public.team_memberships (team_id, user_id, role)
      values ('${TEAM_1}', '${NEWBIE}', 'coach')`), DENIED);
    assert.equal(await changed(ANA, "update public.team_memberships set role = 'coach'"), 0);
    await assert.rejects(as(ANA, `insert into public.site_admins (user_id) values ('${ANA}')`), DENIED);
    await assert.rejects(as(COACH, `insert into public.site_admins (user_id) values ('${COACH}')`), DENIED);
  });

  test("coaches and site admins can change roles and restore someone; students can't", async () => {
    const roleOf = async () => (await rows(OWNER, "select role from public.team_memberships where user_id = $1", [BEN]))[0].role;
    const promote = "update public.team_memberships set role = 'coach' where user_id = $1";
    assert.equal(await changed(ANA, promote, [BEN]), 0);
    for (const who of [COACH, ADMIN]) {
      assert.equal(await changed(who, promote, [BEN]), 1);
      assert.equal(await roleOf(), "coach");
      assert.equal(await changed(who, "update public.team_memberships set role = 'student' where user_id = $1", [BEN]), 1);
      assert.equal(await roleOf(), "student");

      assert.equal(await changed(who, "update public.team_memberships set removed_at = now() where user_id = $1", [BEN]), 1);
      assert.deepEqual(await rows(BEN, "select * from public.teams"), []);
      assert.equal(await changed(who, "update public.team_memberships set removed_at = null where user_id = $1", [BEN]), 1);
      assert.deepEqual(await list(BEN, "select name from public.teams"), ["Team One"]);
    }
  });

  test("a removed member loses access, keeps their scores, and can't rejoin", async () => {
    assert.equal(await changed(COACH, "update public.team_memberships set removed_at = now() where user_id = $1", [ANA]), 1);
    assert.deepEqual(await rows(ANA, "select * from public.questions"), []);
    assert.deepEqual(await rows(ANA, "select * from public.teams"), []);
    assert.deepEqual(await list(ANA, "select display_name from public.profiles"), ["Ana"]);
    await assert.rejects(join(ANA, await codeOf(TEAM_1)), /removed_from_team/);
    assert.equal(await changed(ANA, "update public.team_memberships set removed_at = null"), 0);
    // The scores are still there, and the coach still sees the name that goes with them.
    assert.equal((await rows(OWNER, "select * from public.attempts where user_id = $1", [ANA])).length, 2);
    assert.equal((await rows(COACH, "select * from public.profiles where id = $1", [ANA])).length, 1);
  });
});

describe("teams and people", () => {
  test("a student sees their own team, school and teammates only", async () => {
    assert.deepEqual(await list(ANA, "select name from public.teams"), ["Team One"]);
    assert.deepEqual(await list(ANA, "select name from public.schools"), ["Example High"]);
    assert.deepEqual(await list(ANA, "select display_name from public.profiles"), ["Admin", "Ana", "Ben", "Coach One"]);
    assert.deepEqual(await list(ANA, "select distinct team_id from public.team_memberships"), [TEAM_1]);
  });

  test("people edit only their own profile", async () => {
    assert.equal(await changed(ANA, "update public.profiles set display_name = 'Ana B'"), 1);
    assert.equal(await changed(COACH, "update public.profiles set display_name = 'x' where id = $1", [ANA]), 0);
    await as(OWNER, "insert into auth.users values ($1)", [id("99")]);
    await assert.rejects(as(ANA, "insert into public.profiles (id, display_name) values ($1, 'Fake')", [id("99")]), DENIED);
    await as(id("99"), "insert into public.profiles (id, display_name, division_id) values ($1, 'Real', $2)", [id("99"), DIVISION]);
  });

  test("a coach can't touch another team's members or settings", async () => {
    assert.equal(await changed(COACH, "update public.team_memberships set role = 'coach' where team_id = $1", [TEAM_2]), 0);
    assert.equal(await changed(COACH, "update public.teams set name = 'x'"), 1);
    await assert.rejects(as(COACH, `insert into public.teams (school_id, name) values ('${id("1")}', 'New')`), DENIED);
    await assert.rejects(as(COACH, "insert into public.schools (name) values ('New')"), DENIED);
  });

  test("a site admin can set up a school, a team and its coach", async () => {
    const [{ id: school }] = await rows(ADMIN, "insert into public.schools (name) values ('New High') returning id");
    const [{ id: team }] = await rows(ADMIN, "insert into public.teams (school_id, name) values ($1, 'New') returning id", [school]);
    await as(ADMIN, "insert into public.team_memberships (team_id, user_id, role) values ($1, $2, 'coach')", [team, NEWBIE]);
    assert.equal((await rows(NEWBIE, "select code from public.team_invites")).length, 1);
  });

  test("deleting a login deletes that person's data and nothing else", async () => {
    await as(OWNER, "delete from auth.users where id = $1", [ANA]);
    for (const table of ["attempts", "points_ledger", "daily_activity", "team_memberships"]) {
      assert.equal((await rows(OWNER, `select * from public.${table} where user_id = $1`, [ANA])).length, 0, table);
    }
    assert.equal((await rows(OWNER, "select * from public.attempts")).length, 2);
    // Someone who verified questions can be deleted too; the questions stay.
    await as(COACH, "update public.questions set verified = true where id = $1", [Q_UNVERIFIED]);
    await as(OWNER, "delete from auth.users where id = $1", [COACH]);
    const [q] = await rows(OWNER, "select verified, verified_by from public.questions where id = $1", [Q_UNVERIFIED]);
    assert.deepEqual(q, { verified: true, verified_by: null });
  });
});

describe("divisions, topics and practice formats", () => {
  test("everyone sees shared ones; team-only ones stay with that team", async () => {
    assert.deepEqual(await list(NEWBIE, "select id from public.divisions"), [DIVISION, AMC_10, AMC_12]);
    assert.deepEqual(await list(ANA, "select id from public.topics"), [TOPIC]);
    assert.deepEqual(await list(COACH, "select id from public.topics"), [TOPIC]);
    assert.deepEqual(await list(ANA, "select topic_id from public.topic_divisions"), [TOPIC]);
    assert.deepEqual(await list(ZOE, "select id from public.topics"), [TOPIC, TOPIC_TEAM_2]);
    assert.deepEqual(await list(ANA, "select name from public.set_templates"),
      ["AMC practice", "AMC test", "Ciphering", "Free practice", "Shared format"]);
    assert.deepEqual(await list(ANA, "select id from public.sources"), [SOURCE_1]);
  });

  test("coaches add their own but can't edit shared ones; site admins can", async () => {
    await as(COACH, "insert into public.divisions (team_id, name) values ($1, 'Extra')", [TEAM_1]);
    await assert.rejects(as(COACH, "insert into public.divisions (name) values ('Extra 2')"), DENIED);
    assert.equal(await changed(COACH, "update public.divisions set name = name || 'x' where team_id is null"), 0);
    assert.equal(await changed(ADMIN, "update public.divisions set name = name || 'x' where team_id is null"), 3);
    assert.equal(await changed(ADMIN, "update public.questions set difficulty = 3 where id = $1", [Q_UNVERIFIED]), 1);
  });

  test("students can't edit any", async () => {
    for (const table of ["divisions", "topics", "topic_divisions", "sources", "question_topics", "set_templates"]) {
      assert.equal(await changed(ANA, `delete from public.${table}`), 0, table);
    }
    await assert.rejects(as(ANA, "insert into public.topics (team_id, name) values ($1, 'x')", [TEAM_1]), DENIED);
  });

  test("a test's level can be any the app offers, or empty, and nothing else", async () => {
    // Reads the app's own list, so the two can't drift apart.
    const { SOURCE_LEVELS } = await import("../../src/lib/source-levels.ts");
    const add = (level) => as(COACH, "insert into public.sources (team_id, kind, level, name) values ($1, 'other', $2, $3)",
      [TEAM_1, level, `Made-up ${level}`]);
    for (const level of SOURCE_LEVELS) await add(level);
    await add(null);
    await assert.rejects(add("made_up"), /sources_level_check/);
  });

  test("a scoring rule must have a known shape", async () => {
    await assert.rejects(as(ADMIN, "insert into public.set_templates (name, mode, scoring) values ('x', 'mock', '{}')"), /check constraint/);
  });
});

// Used by both timed sets and free practice.
const FORMAT = id("f1");
const RULES = { shape: "per_answer", correct: 5, wrong: 0, blank: 1 };

/** Adds a format that asks for this many questions, plus any changes. */
const addFormat = (count, changes = {}) => {
  const format = {
    id: FORMAT, name: "Quick test", mode: "mock", question_count: count,
    time_limit_seconds: 3600, scoring: RULES, ...changes,
  };
  const columns = Object.keys(format);
  return as(OWNER, `insert into public.set_templates (${columns})
    values (${columns.map((_, i) => `$${i + 1}`)})`, Object.values(format));
};
/** Adds verified questions to team 1. B is always correct. Returns their ids. */
const addQuestions = async (count, choices = "{1,2,3,4,5}") => {
  const added = await list(OWNER, `insert into public.questions
    (team_id, division_id, source_id, prompt, choices)
    select $1, $2, $3, 'Made-up question', $4::text[] from generate_series(1, ${count})
    returning id`, [TEAM_1, DIVISION, SOURCE_1, choices]);
  await as(OWNER, "insert into public.question_answers (question_id, correct_choice) select unnest($1::uuid[]), 'B'", [added]);
  await as(OWNER, "update public.questions set verified = true where id = any($1::uuid[])", [added]);
  return added;
};
/** Adds verified typed questions to team 1, one for each answer. Returns their ids in order. */
const addTyped = async (accepted, { exact = false, number = null } = {}) => {
  const added = [];
  for (const answer of accepted) {
    const [{ id: q }] = await rows(OWNER, `insert into public.questions
      (team_id, division_id, source_id, prompt, question_type, source_detail)
      values ($1, $2, $3, 'Made-up question', 'free_response', $4) returning id`,
      [TEAM_1, DIVISION, SOURCE_1, number]);
    await as(OWNER, `insert into public.question_answers
      (question_id, accepted_answers, answer_keys, exact_form) values ($1, $2, $3, $4)`,
      [q, [answer], JSON.stringify([keyFor(answer)]), exact]);
    await as(OWNER, "update public.questions set verified = true where id = $1", [q]);
    added.push(q);
  }
  return added;
};
const start = async (who, { team = TEAM_1, format = FORMAT, division = DIVISION, topic = null } = {}) =>
  (await rows(who, "select public.start_set($1, $2, $3, $4) as id", [team, format, division, topic]))[0].id;
const save = (who, attempt, position, answer) =>
  as(who, "select public.save_answer($1, $2, $3)", [attempt, position, answer]);
const submit = async (who, attempt, unsaved = {}) =>
  (await rows(who, "select public.submit_set($1, $2) as score", [attempt, JSON.stringify(unsaved)]))[0].score;
const attemptRow = async (attempt) =>
  (await rows(OWNER, "select * from public.attempts where id = $1", [attempt]))[0];
const responses = (attempt) =>
  rows(OWNER, "select * from public.responses where attempt_id = $1 order by position", [attempt]);
const answers = async (attempt) => (await responses(attempt)).map((r) => r.answer);
/** Pretends this many seconds have passed since the deadline. */
const secondsLate = (attempt, seconds) => as(OWNER, `update public.attempts set
  started_at = now() - interval '2 hours',
  deadline_at = now() - make_interval(secs => $2) where id = $1`, [attempt, seconds]);

describe("timed sets", () => {
  test("starting picks this team's verified questions and sets the clock", async () => {
    await addFormat(3);
    const attempt = await start(BEN);
    const row = await attemptRow(attempt);
    assert.equal(row.user_id, BEN);
    assert.equal(row.team_id, TEAM_1);
    assert.equal(row.status, "in_progress");
    assert.equal(row.deadline_at - row.started_at, 3600 * 1000);
    assert.deepEqual(row.scoring, RULES);
    const picked = await responses(attempt);
    assert.deepEqual(picked.map((r) => r.position), [1, 2, 3]);
    // Team 1 has exactly three verified questions. The unverified one and team 2's stay out.
    assert.deepEqual(picked.map((r) => r.question_id).sort(), [Q_ANSWERED, Q_IN_PROGRESS, Q_NEVER_SEEN]);
    // The student can read their own, and no answers came along with them.
    assert.equal((await rows(BEN, "select * from public.responses where attempt_id = $1", [attempt])).length, 3);
    assert.deepEqual(await list(BEN, "select question_id from public.question_answers"), [Q_NEVER_SEEN], "only the one graded before");
  });

  test("the real mock test needs 30 verified questions", async () => {
    await db.exec(readFileSync(here("../seed.sql"), "utf8"));
    const [mock] = await list(OWNER, "select id from public.set_templates where name = 'Mock test'");
    await addQuestions(26); // plus the three from before = 29
    const before = await list(OWNER, "select id from public.attempts");
    await assert.rejects(start(BEN, { format: mock }), /not_enough_questions/);
    assert.deepEqual(await list(OWNER, "select id from public.attempts"), before, "nothing left behind");
    await addQuestions(1);
    const attempt = await start(BEN, { format: mock });
    assert.equal(new Set((await responses(attempt)).map((r) => r.question_id)).size, 30);
    assert.equal(await submit(BEN, attempt), 30, "all blank, one point each");
  });

  test("questions you haven't had come first, then the ones you've had least", async () => {
    await addFormat(1);
    const next = async () => {
      const attempt = await start(ANA);
      const [{ question_id }] = await responses(attempt);
      await submit(ANA, attempt);
      return question_id;
    };
    // Ana has already had the other two, one of them in an unfinished set.
    const fresh = [Q_NEVER_SEEN, ...await addQuestions(9)].sort();
    // One question at a time, so by luck alone this would almost never work out.
    const got = [];
    for (let i = 0; i < 10; i++) got.push(await next());
    assert.deepEqual(got.sort(), fresh);
    // Now she's had all twelve once, so repeats start. A new one still jumps the line.
    await next();
    const [newest] = await addQuestions(1);
    assert.equal(await next(), newest);
  });

  test("the order is mixed up", async () => {
    await addFormat(20);
    await addQuestions(20);
    const orders = new Set();
    for (let i = 0; i < 3; i++) {
      const attempt = await start(BEN);
      orders.add((await responses(attempt)).map((r) => r.question_id).join());
      await as(OWNER, "delete from public.attempts where id = $1", [attempt]);
    }
    assert.equal(orders.size, 3);
  });

  test("starting again gives back the test you have going", async () => {
    await addFormat(2);
    const attempt = await start(BEN);
    assert.equal(await start(BEN), attempt);
    assert.notEqual(await start(ANA), attempt, "someone else gets their own");
    await assert.rejects(as("server", `insert into public.attempts (user_id, team_id, mode, scoring, deadline_at)
      values ('${BEN}', '${TEAM_1}', 'mock', '{}', now())`), /one_timed_set_at_a_time/);
  });

  test("starting after time ran out grades the old test first", async () => {
    await addFormat(2);
    const old = await start(BEN);
    await save(BEN, old, 1, "B");
    await secondsLate(old, 1);
    assert.notEqual(await start(BEN), old);
    const row = await attemptRow(old);
    assert.equal(row.status, "submitted");
    assert.equal(row.score, 6);
    assert.deepEqual(row.submitted_at, row.deadline_at);
  });

  test("only current members can start one, and only with their own team's formats", async () => {
    await addFormat(1);
    const [theirs] = await list(OWNER, "select id from public.set_templates where name = 'Team 2 format'");
    await assert.rejects(start(NEWBIE), /not_on_team/);
    await assert.rejects(start(ZOE), /not_on_team/);
    await assert.rejects(start("anon"), DENIED);
    await assert.rejects(start(BEN, { format: theirs }), /format_not_found/);
    await assert.rejects(start(BEN, { division: null }), /division_required/);
    await as(OWNER, "update public.set_templates set is_active = false where id = $1", [FORMAT]);
    await assert.rejects(start(BEN), /format_not_found/);
    await as(COACH, "update public.team_memberships set removed_at = now() where user_id = $1", [BEN]);
    await assert.rejects(start(BEN), /not_on_team/);
  });

  test("formats the engine can't run yet are refused", async () => {
    await addFormat(1);
    for (const change of [
      "mode = 'ciphering'", "question_count = null", "time_limit_seconds = null",
      "one_at_a_time = true", "question_time_limit_seconds = 180",
      `filters = '{"difficulty": 3}'`, `scoring = '{"shape": "by_time"}'`,
      `scoring = '{"shape": "per_answer", "correct": 5, "wrong": 0}'`,
      `scoring = '{"shape": "per_answer", "correct": 4.25, "wrong": 0, "blank": 1}'`,
    ]) {
      await db.exec("savepoint format");
      await as(OWNER, `update public.set_templates set ${change} where id = '${FORMAT}'`);
      await assert.rejects(start(BEN), /format_not_supported/, change);
      await db.exec("rollback to savepoint format");
    }
    await start(BEN);
  });

  test("a topic test uses only that topic, and a format can choose for you", async () => {
    await addFormat(1, { mode: "topic" });
    await addQuestions(5); // these have no topic
    await assert.rejects(start(BEN), /topic_required/);
    await assert.rejects(start(BEN, { topic: TOPIC_TEAM_2 }), /not_enough_questions/);
    const attempt = await start(BEN, { topic: TOPIC });
    assert.ok([Q_ANSWERED, Q_IN_PROGRESS].includes((await responses(attempt))[0].question_id));
    await submit(BEN, attempt);

    await as(OWNER, "update public.set_templates set question_count = 3, filters = $1 where id = $2",
      [{ division_id: DIVISION, topic_id: TOPIC }, FORMAT]);
    // What the student sends doesn't override the format.
    const preset = await start(BEN, { division: id("999"), topic: TOPIC_TEAM_2 });
    assert.deepEqual((await responses(preset)).map((r) => r.question_id).sort(),
      [Q_ANSWERED, Q_IN_PROGRESS, Q_NEVER_SEEN]);
  });

  test("answers can be saved, changed and cleared", async () => {
    await addFormat(2);
    const attempt = await start(BEN);
    await save(BEN, attempt, 1, "A");
    await save(BEN, attempt, 1, "C");
    await save(BEN, attempt, 2, "D");
    assert.deepEqual(await answers(attempt), ["C", "D"]);
    await save(BEN, attempt, 2, null);
    const [, second] = await responses(attempt);
    assert.equal(second.answer, null);
    assert.equal(second.answered_at, null);
    assert.equal(second.graded_at, null, "saving doesn't grade");
  });

  test("answers that aren't a choice are refused", async () => {
    await as(OWNER, "update public.questions set verified = false");
    await addQuestions(1, "{1,2,3,4}");
    await addFormat(1);
    const attempt = await start(BEN);
    for (const wrong of ["E", "F", "a", "", "AB"]) {
      await assert.rejects(save(BEN, attempt, 1, wrong), /invalid_answer/, wrong);
    }
    await assert.rejects(save(BEN, attempt, 2, "A"), /question_not_found/);
    await save(BEN, attempt, 1, "D");
  });

  test("nobody can touch someone else's test, not even a coach", async () => {
    await addFormat(1);
    const attempt = await start(BEN);
    for (const who of [ANA, COACH, ADMIN, ZOE]) {
      await assert.rejects(save(who, attempt, 1, "B"), /attempt_not_found/);
      await assert.rejects(submit(who, attempt), /attempt_not_found/);
    }
    await assert.rejects(save("anon", attempt, 1, "B"), DENIED);
    await assert.rejects(submit("anon", attempt), DENIED);
    await as(COACH, "update public.team_memberships set removed_at = now() where user_id = $1", [BEN]);
    await assert.rejects(save(BEN, attempt, 1, "B"), /attempt_not_found/);
    await assert.rejects(submit(BEN, attempt), /attempt_not_found/);
  });

  test("the helper functions can't be called directly", async () => {
    await addFormat(1);
    const attempt = await start(BEN);
    await assert.rejects(as(BEN, "select private.grade_attempt($1)", [attempt]), DENIED);
    await assert.rejects(as(BEN, "select private.is_past_deadline(now())"), DENIED);
  });

  test("submitting scores right, wrong and blank, then unlocks the answers", async () => {
    await as(OWNER, "update public.questions set verified = false");
    const asked = await addQuestions(4);
    await addFormat(4, { scoring: { ...RULES, wrong: -2 } });
    const attempt = await start(BEN);
    // Editing the format now doesn't change a test that's already going.
    await as(OWNER, "update public.set_templates set scoring = $1 where id = $2", [{ ...RULES, correct: 99 }, FORMAT]);
    await save(BEN, attempt, 1, "B");
    await save(BEN, attempt, 2, "B");
    await save(BEN, attempt, 3, "A");
    const unlocked = "select question_id from public.question_answers";
    assert.deepEqual(await list(BEN, unlocked), []);

    assert.equal(await submit(BEN, attempt), 5 + 5 - 2 + 1);
    const graded = await responses(attempt);
    assert.deepEqual(graded.map((r) => r.points), [5, 5, -2, 1]);
    assert.deepEqual(graded.map((r) => r.is_correct), [true, true, false, false]);
    assert.ok(graded.every((r) => r.graded_at));
    const row = await attemptRow(attempt);
    assert.equal(row.status, "submitted");
    assert.equal(row.score, 9);
    assert.deepEqual(await list(BEN, unlocked), asked);
    assert.deepEqual(await list(ANA, unlocked), [], "only for the student who took it");
  });

  test("a submitted test can't be changed", async () => {
    await addFormat(1);
    const attempt = await start(BEN);
    await save(BEN, attempt, 1, "A");
    assert.equal(await submit(BEN, attempt), 0);
    await assert.rejects(save(BEN, attempt, 1, "B"), /already_submitted/);
    assert.equal(await submit(BEN, attempt, { 1: "B" }), 0, "submitting again only repeats the score");
    assert.deepEqual(await answers(attempt), ["A"]);
  });

  test("answers that never got saved are handed in with the test", async () => {
    await addFormat(3);
    const attempt = await start(BEN);
    await save(BEN, attempt, 1, "A");
    await save(BEN, attempt, 2, "B");
    // 1 changes, 2 isn't mentioned so it stays, and the nonsense is skipped.
    assert.equal(await submit(BEN, attempt, { 1: "B", 3: "Z", 9: "B", x: 1 }), 5 + 5 + 1);
    assert.deepEqual(await answers(attempt), ["B", "B", null]);
  });

  test("unsaved answers can be a cleared one, or missing entirely", async () => {
    await addFormat(2);
    const attempt = await start(BEN);
    await save(BEN, attempt, 1, "A");
    await save(BEN, attempt, 2, "B");
    assert.equal(await submit(BEN, attempt, { 1: null }), 1 + 5);
    const next = await start(BEN);
    assert.equal(await submit(BEN, next, "nonsense"), 2);
    const last = await start(BEN);
    assert.equal((await rows(BEN, "select public.submit_set($1) as score", [last]))[0].score, 2);
  });

  test("a few seconds late is fine, for slow Wi-Fi", async () => {
    await addFormat(2);
    const attempt = await start(BEN);
    await secondsLate(attempt, 5);
    await save(BEN, attempt, 1, "B");
    assert.equal(await submit(BEN, attempt, { 2: "B" }), 10);
  });

  test("after that, only what was saved in time counts", async () => {
    await addFormat(2);
    const attempt = await start(BEN);
    await save(BEN, attempt, 1, "B");
    await secondsLate(attempt, 60);
    await assert.rejects(save(BEN, attempt, 2, "B"), /time_is_up/);
    assert.equal(await submit(BEN, attempt, { 1: "A", 2: "B" }), 5 + 1);
    const row = await attemptRow(attempt);
    assert.deepEqual(row.submitted_at, row.deadline_at);
  });

  test("a question unverified or left without a key mid-test doesn't break it", async () => {
    await as(OWNER, "update public.questions set verified = false");
    const [first, second] = await addQuestions(2);
    await addFormat(2);
    const attempt = await start(BEN);
    await save(BEN, attempt, 1, "B");
    await save(BEN, attempt, 2, "B");
    await as(COACH, "update public.questions set verified = false where id = any($1::uuid[])", [[first, second]]);
    await as("server", "delete from public.question_answers where question_id = $1", [second]);
    assert.equal(await submit(BEN, attempt), 5 + 1, "no key counts as blank");
  });

  test("questions that were already graded keep their grade", async () => {
    await as(OWNER, "update public.attempts set scoring = $1 where id = $2", [RULES, ATTEMPT_OPEN]);
    await as("server", `update public.responses set answer = 'A', is_correct = false, points = 3, graded_at = now()
      where attempt_id = $1`, [ATTEMPT_OPEN]);
    await assert.rejects(save(ANA, ATTEMPT_OPEN, 1, "B"), /question_not_found/);
    // The rules give 0 for a wrong answer, so a 3 means nobody graded it again.
    assert.equal(await submit(ANA, ATTEMPT_OPEN, { 1: "B" }), 3);
    assert.deepEqual(await answers(ATTEMPT_OPEN), ["A"]);
  });

  const quit = (who, attempt) => as(who, "select public.quit_set($1)", [attempt]);

  test("quitting leaves no score and keeps the answers locked", async () => {
    await as(OWNER, "update public.questions set verified = false");
    const mine = await addQuestions(2);
    await addFormat(2);
    const attempt = await start(BEN);
    await save(BEN, attempt, 1, "B");
    await quit(BEN, attempt);
    await quit(BEN, attempt); // a double tap is harmless
    const row = await attemptRow(attempt);
    assert.deepEqual([row.status, row.score, row.submitted_at], ["quit", null, null]);
    assert.ok((await responses(attempt)).every((r) => r.graded_at === null && r.points === null));
    assert.deepEqual(await list(BEN,
      "select question_id from public.question_answers where question_id = any($1::uuid[])", [mine]), []);
  });

  test("a quit test can't be continued or scored", async () => {
    await addFormat(2);
    const attempt = await start(BEN);
    await quit(BEN, attempt);
    await assert.rejects(save(BEN, attempt, 1, "B"), /already_submitted/);
    await assert.rejects(submit(BEN, attempt, { 1: "B" }), /already_quit/);
    await secondsLate(attempt, 60);
    await assert.rejects(submit(BEN, attempt), /already_quit/);
    assert.equal((await attemptRow(attempt)).status, "quit");
    assert.notEqual(await start(BEN), attempt);
    assert.equal((await attemptRow(attempt)).status, "quit", "starting another doesn't grade it");
  });

  test("after quitting, the next test has different questions", async () => {
    await as(OWNER, "update public.questions set verified = false");
    await addQuestions(4);
    await addFormat(2);
    const first = await start(BEN);
    const seen = (await responses(first)).map((r) => r.question_id);
    await quit(BEN, first);
    const next = (await responses(await start(BEN))).map((r) => r.question_id);
    assert.ok(next.every((question) => !seen.includes(question)));
  });

  test("you can only quit your own test, and only while it's going", async () => {
    await addFormat(2);
    const attempt = await start(BEN);
    for (const who of [ANA, COACH, ZOE, ADMIN]) await assert.rejects(quit(who, attempt), /attempt_not_found/);
    await assert.rejects(quit("anon", attempt), DENIED);
    await secondsLate(attempt, 60);
    await assert.rejects(quit(BEN, attempt), /time_is_up/);
    await submit(BEN, attempt);
    await assert.rejects(quit(BEN, attempt), /already_submitted/);
    assert.equal((await attemptRow(attempt)).status, "submitted");
    // Free practice has no clock.
    await as(OWNER, "update public.attempts set deadline_at = null where id = $1", [ATTEMPT_OPEN]);
    await assert.rejects(quit(ANA, ATTEMPT_OPEN), /attempt_not_found/);
  });
});

describe("real tests", () => {
  const CIPHERING = "00000000-0000-4000-8000-000000000204";
  const REAL = id("5a");
  /** Adds a source and returns its id. */
  const addSource = async (source, name, level = "regional", team = TEAM_1) => {
    await as(OWNER, "insert into public.sources (id, team_id, kind, name, level, year) values ($1, $2, 'other', $3, $4, 2099)",
      [source, team, name, level]);
    return source;
  };
  /** Moves questions to a test and numbers them from last to first, so order has to be worked out. */
  const putIn = async (source, questions) => {
    for (const [i, q] of questions.entries()) {
      await as(OWNER, "update public.questions set source_id = $1, source_detail = $2, verified = true where id = $3",
        [source, `#${questions.length - i}`, q]);
    }
    return [...questions].reverse();
  };
  const startReal = async (who, source = REAL, { format = FORMAT, division = DIVISION, topic = null } = {}) =>
    (await rows(who, "select public.start_set($1, $2, $3, $4, $5) as id", [TEAM_1, format, division, topic, source]))[0].id;
  const tests = async (who, team = TEAM_1) =>
    (await rows(who, "select public.real_tests($1) as t", [team]))[0].t;
  const paid = (attempt) =>
    rows(OWNER, "select amount, reason from public.points_ledger where attempt_id = $1", [attempt]);
  /** Takes the test and gets these positions right. The rest stay blank. */
  const take = async (who, right, source = REAL) => {
    const attempt = await startReal(who, source);
    for (const position of right) await save(who, attempt, position, "B");
    await submit(who, attempt);
    return attempt;
  };
  let inOrder;

  // A real test with 12 of its questions ready (so #2 comes before #10), in a format for 10 to 12.
  beforeEach(async () => {
    await as(OWNER, "delete from public.attempts");
    await addFormat(12, { real_test_minimum: 10 });
    await addSource(REAL, "January Regional 2099, Made-up Individual");
    inOrder = await putIn(REAL, await addQuestions(12));
  });

  test("it has every question of that test, in its own order", async () => {
    await addQuestions(20); // from another test
    const attempt = await startReal(BEN);
    assert.deepEqual((await responses(attempt)).map((r) => r.question_id), inOrder);
    const row = await attemptRow(attempt);
    assert.deepEqual([row.source_id, row.is_retake, row.mode], [REAL, false, "mock"]);
    assert.equal(row.deadline_at - row.started_at, 3600 * 1000);
  });

  test("it can be missing a few questions, down to the format's minimum", async () => {
    const hide = (q) => as(OWNER, "update public.questions set verified = false where id = $1", [q]);
    await hide(inOrder[0]);
    await hide(inOrder[5]);
    const attempt = await startReal(BEN);
    assert.deepEqual((await responses(attempt)).map((r) => r.question_id),
      inOrder.filter((_, i) => i !== 0 && i !== 5));
    await as(BEN, "select public.quit_set($1)", [attempt]);
    await hide(inOrder[7]);
    await assert.rejects(startReal(BEN), /not_enough_questions/);
  });

  test("a pile of questions longer than the format isn't a test", async () => {
    await as(OWNER, "update public.set_templates set question_count = 11 where id = $1", [FORMAT]);
    await assert.rejects(startReal(BEN), /not_enough_questions/);
  });

  test("mocks after it use other questions until those run out", async () => {
    await submit(BEN, await startReal(BEN));
    const others = await addQuestions(12);
    await as(OWNER, "update public.questions set verified = false where source_id = $1 and not (id = any($2::uuid[]))",
      [SOURCE_1, others]);
    const mock = await start(BEN);
    assert.deepEqual((await responses(mock)).map((r) => r.question_id).sort(), others.sort());
  });

  test("individual and topic tests are told apart by level and name", async () => {
    const kind = async (name, level) => {
      await db.exec("savepoint kind");
      const source = await addSource(id("5b"), name, level);
      const [found] = await list(OWNER, "select test_kind from public.sources where id = $1", [source]);
      await db.exec("rollback to savepoint kind");
      return found;
    };
    assert.equal(await kind("February Statewide 2099, Made-up", "statewide"), "individual");
    assert.equal(await kind("Made-up Invitational 2099", "invitational"), "individual");
    assert.equal(await kind("State Convention 2099, Made-up Individual", "state_convention"), "individual");
    assert.equal(await kind("State Convention 2099, Made-up Open", "state_convention"), "individual");
    assert.equal(await kind("State Convention 2099, Made-up Topic", "state_convention"), "topic");
    assert.equal(await kind("National Convention 2099, Opening Moves", "nationals"), "topic", "whole words only");
    assert.equal(await kind("Made-up Topic, Prep A", "prep"), "topic");
    assert.equal(await kind("Made-up Individual, Prep A", "prep"), "individual");
    assert.equal(await kind("Made-up worksheet", null), null);
  });

  test("the format has to fit the kind of test, and a topic isn't needed", async () => {
    const topicFormat = id("f7");
    await addFormat(12, { id: topicFormat, name: "Topic", mode: "topic", real_test_minimum: 10 });
    const topicTest = await addSource(id("5b"), "State Convention 2099, Made-up Topic", "state_convention");
    await putIn(topicTest, await addQuestions(12));
    await assert.rejects(startReal(BEN, topicTest), /test_not_found/);
    await assert.rejects(startReal(BEN, REAL, { format: topicFormat }), /test_not_found/);
    const attempt = await startReal(BEN, topicTest, { format: topicFormat });
    assert.equal((await attemptRow(attempt)).mode, "topic");
  });

  test("some things aren't a real test you can take", async () => {
    const worksheet = await addSource(id("5b"), "Made-up worksheet", null);
    await putIn(worksheet, await addQuestions(12));
    await assert.rejects(startReal(BEN, worksheet), /test_not_found/);
    await assert.rejects(startReal(BEN, SOURCE_2), /test_not_found/, "another team's");
    await assert.rejects(startReal(BEN, id("999")), /test_not_found/);
    await assert.rejects(startReal(ZOE), /not_on_team/);
    await as(OWNER, "update public.set_templates set real_test_minimum = null where id = $1", [FORMAT]);
    await assert.rejects(startReal(BEN), /format_not_supported/, "turned off for this format");
    assert.deepEqual(await list(OWNER, "select id from public.attempts"), [], "nothing left behind");
  });

  describe("retakes", () => {
    test("the first time pays the whole score", async () => {
      assert.deepEqual(await paid(await take(BEN, [1, 2, 3])), [{ amount: 3 * 5 + 9, reason: "Test score" }]);
    });

    test("a retake pays only for questions they hadn't gotten right", async () => {
      await take(BEN, [1, 2, 3]);
      const again = await take(BEN, [1, 2, 3, 4, 5]);
      const row = await attemptRow(again);
      assert.deepEqual([row.is_retake, row.score], [true, 5 * 5 + 7], "the score still shows in full");
      assert.deepEqual(await paid(again), [{ amount: 10, reason: "Test retake" }]);
      assert.deepEqual(await paid(await take(BEN, [1, 2, 3, 4, 5])), [], "nothing new the third time");
      assert.deepEqual(await paid(await take(BEN, [5, 6])), [{ amount: 5, reason: "Test retake" }]);
    });

    test("getting one right in practice first counts too", async () => {
      await take(BEN, [1]);
      await as(OWNER, `insert into public.attempts (id, user_id, team_id, mode, scoring, status, submitted_at, score)
        values ('${id("b9")}', '${BEN}', '${TEAM_1}', 'free_practice', '{}', 'submitted', now(), 5)`);
      await as(OWNER, `insert into public.responses (attempt_id, question_id, position, answer, is_correct, points, graded_at)
        values ('${id("b9")}', '${inOrder[1]}', 1, 'B', true, 5, now())`);
      assert.deepEqual(await paid(await take(BEN, [1, 2, 3])), [{ amount: 5, reason: "Test retake" }]);
    });

    test("a question missed on a real test still pays in a mock", async () => {
      await take(BEN, [1]);
      await as(OWNER, "update public.questions set verified = false where source_id = $1", [SOURCE_1]);
      const mock = await start(BEN); // only the real test's questions are left
      for (let i = 1; i <= 12; i++) await save(BEN, mock, i, "B");
      await submit(BEN, mock);
      assert.deepEqual(await paid(mock), [{ amount: 60, reason: "Test score" }]);
    });

    test("quitting doesn't make the next one a retake, and neither does someone else's", async () => {
      await as(BEN, "select public.quit_set($1)", [await startReal(BEN)]);
      await take(ANA, [1]);
      assert.equal((await attemptRow(await startReal(BEN))).is_retake, false);
    });

    test("a new season starts over", async () => {
      const old = await take(BEN, [1, 2]);
      await as(OWNER, "update public.attempts set submitted_at = now() - interval '2 years' where id = $1", [old]);
      await as(OWNER, "update public.responses set graded_at = now() - interval '2 years' where attempt_id = $1", [old]);
      const again = await take(BEN, [1, 2]);
      assert.equal((await attemptRow(again)).is_retake, false);
      assert.deepEqual(await paid(again), [{ amount: 20, reason: "Test score" }]);
    });

    test("the coach's page leaves them out", async () => {
      await as(OWNER, "update public.profiles set division_id = $1 where id = $2", [DIVISION, BEN]);
      await take(BEN, [1]);
      await take(BEN, [1, 2, 3]);
      const mocks = await rows(COACH, "select * from public.coach_student_mocks($1, $2)", [TEAM_1, BEN]);
      assert.deepEqual(mocks.map((m) => [m.score, m.best]), [[16, 60]]);
    });
  });

  describe("the list", () => {
    const real = async (who = BEN) => (await tests(who)).find((t) => t.id === REAL);

    test("says what's ready, what they've had, and what they've taken", async () => {
      assert.deepEqual(await real(), {
        id: REAL, name: "January Regional 2099, Made-up Individual", division_id: DIVISION, mode: "mock",
        level: "regional", year: 2099, month: 1, ready: 12, seen: 0, last_number: 12, taken: false,
      });
      const attempt = await startReal(BEN);
      assert.deepEqual([(await real()).seen, (await real()).taken], [12, false], "not handed in yet");
      await submit(BEN, attempt);
      assert.equal((await real()).taken, true);
      assert.deepEqual([(await real(ANA)).seen, (await real(ANA)).taken], [0, false], "only your own");
    });

    test("counts only verified questions, for coaches too", async () => {
      await as(OWNER, "update public.questions set verified = false where id = $1", [inOrder[0]]);
      assert.equal((await real()).ready, 11);
      assert.equal((await real(COACH)).ready, 11);
      await as(OWNER, "update public.questions set verified = false where source_id = $1", [REAL]);
      assert.equal(await real(), undefined);
    });

    test("leaves out other teams and things that aren't from a contest", async () => {
      assert.deepEqual((await tests(BEN)).map((t) => t.id), [REAL], "the made-up tests from setup have no level");
      assert.deepEqual(await tests(ZOE), []);
      assert.deepEqual(await tests(NEWBIE), []);
      await assert.rejects(tests("anon"), DENIED);
    });
  });

  describe("ciphering", () => {
    const ROUND = id("5c");
    let typed;
    const begin = async (who, source = ROUND) =>
      (await rows(who, "select public.start_ciphering($1, $2, $3, $4) as id", [TEAM_1, CIPHERING, DIVISION, source]))[0].id;
    const play = async (who, round, count) => {
      for (let i = 1; i <= count; i++) {
        await as(who, "select public.open_ciphering($1, $2)", [round, i]);
        await as(who, "select public.answer_ciphering($1, $2, $3, $4)", [round, i, "7", JSON.stringify(keyFor("7"))]);
      }
    };

    // Question 0 and 11 others, plus a pile of typed questions from somewhere else.
    beforeEach(async () => {
      await addTyped(Array(10).fill("7"));
      await addSource(ROUND, "National Convention 2099, Made-up Ciphering", "nationals");
      typed = await putIn(ROUND, await addTyped(Array(11).fill("7")));
      const [zero] = await addTyped(["7"], { number: "#0" });
      await as(OWNER, "update public.questions set source_id = $1 where id = $2", [ROUND, zero]);
    });

    test("a real round is as long as the real one, in order, without question 0", async () => {
      const round = await begin(BEN);
      await play(BEN, round, 11);
      assert.deepEqual((await responses(round)).map((r) => r.question_id), typed);
      const row = await attemptRow(round);
      assert.deepEqual([row.status, row.source_id, row.is_retake], ["submitted", ROUND, false]);
      const listed = (await tests(BEN)).find((t) => t.id === ROUND);
      assert.deepEqual([listed.mode, listed.ready, listed.seen, listed.last_number, listed.taken],
        ["ciphering", 11, 11, 11, true]);
    });

    test("taking it again pays nothing for the same questions", async () => {
      await play(BEN, await begin(BEN), 11);
      const again = await begin(BEN);
      await play(BEN, again, 11);
      assert.equal((await attemptRow(again)).is_retake, true);
      assert.deepEqual(await paid(again), []);
    });

    test("it needs the format's minimum, and has to be this team's", async () => {
      await as(OWNER, "update public.questions set verified = false where id = any($1::uuid[])", [typed.slice(0, 4)]);
      await assert.rejects(begin(BEN), /not_enough_questions/);
      await assert.rejects(begin(BEN, SOURCE_2), /test_not_found/);
      await assert.rejects(begin(BEN, REAL), /not_enough_questions/, "a test with no typed questions");
      assert.ok(await begin(BEN, null), "a random round still works");
    });
  });

  test("the helper functions can't be called directly", async () => {
    await assert.rejects(as(BEN, "select * from private.real_tests_taken($1, $2)", [BEN, TEAM_1]), DENIED);
    await assert.rejects(as(BEN, "select private.ciphering_choices($1, $2, null)", [TEAM_1, DIVISION]), DENIED);
  });
});

describe("topic test picker counts", () => {
  const counts = (who, team = TEAM_1) =>
    rows(who, "select * from public.topic_question_counts($1)", [team]);

  test("counts this team's verified questions per topic and division", async () => {
    // Team 1 has three verified questions, all tagged with the shared topic. The unverified
    // one doesn't count, and team 2's private topic isn't visible at all.
    const expected = [{ division_id: DIVISION, topic_id: TOPIC, topic_name: "Made-up shared topic", ready: 3 }];
    assert.deepEqual(await counts(BEN), expected);
    assert.deepEqual(await counts(COACH), expected, "a coach sees unverified ones, but they don't count");
  });

  test("another team sees its own private topic and its own questions", async () => {
    assert.deepEqual((await counts(ZOE, TEAM_2)).map((r) => [r.topic_name, r.ready]),
      [["Made-up private topic", 0], ["Made-up shared topic", 1]]);
  });

  test("asking about another team's questions finds nothing", async () => {
    assert.deepEqual((await counts(BEN, TEAM_2)).map((r) => r.ready), [0]);
  });

  test("logged-out visitors can't call it", async () => {
    await assert.rejects(counts("anon"), DENIED);
  });
});

describe("practice test picker counts", () => {
  const counts = (who, team = TEAM_1) =>
    rows(who, "select * from public.source_question_counts($1)", [team]);

  test("counts this team's verified questions per test, for students and coaches", async () => {
    const expected = [{ division_id: DIVISION, source_id: SOURCE_1, source_name: "Made-up test",
      level: null, year: null, month: null, ready: 3 }];
    assert.deepEqual(await counts(BEN), expected);
    assert.deepEqual(await counts(COACH), expected, "a coach sees unverified ones, but they don't count");
  });

  test("a test with nothing verified isn't listed", async () => {
    await as(OWNER, "update public.questions set verified = false");
    assert.deepEqual(await counts(BEN), []);
  });

  test("nobody learns about another team's tests", async () => {
    assert.deepEqual(await counts(BEN, TEAM_2), []);
    assert.deepEqual((await counts(ZOE, TEAM_2)).map((r) => r.source_name), ["Another made-up test"]);
    await assert.rejects(counts("anon"), DENIED);
  });
});

describe("free practice", () => {
  const PRACTICE = "00000000-0000-4000-8000-000000000203"; // added by the migration
  const practice = async (who, { team = TEAM_1, format = PRACTICE, division = DIVISION, topic = null,
    from = null, to = null, missed = false, contest = null, source = null,
    count = null, endless = false, easyFirst = false, extra = {} } = {}) =>
    (await rows(who, "select public.start_practice($1, $2, $3::jsonb, $4, $5, $6) as id",
      [team, format, JSON.stringify({ division_id: division, topic_id: topic, lowest_number: from,
        highest_number: to, only_missed: missed, contest, source_id: source, ...extra }),
      count, endless, easyFirst]))[0].id;
  const check = (who, attempt, position, answer = null) =>
    as(who, "select public.check_answer($1, $2, $3)", [attempt, position, answer]);
  const finish = (who, attempt) => as(who, "select public.finish_practice($1)", [attempt]);
  const questions = async (attempt) => (await responses(attempt)).map((r) => r.question_id);
  const unlocked = (who) => list(who, "select question_id from public.question_answers");
  /** Leaves only the questions a test adds itself. */
  const hideOthers = () => as(OWNER, "update public.questions set verified = false");
  /** A whole test runs at one frozen moment, so move earlier grades back to keep them in order. */
  const anHourPasses = () => as(OWNER, "update public.responses set graded_at = graded_at - interval '1 hour'");

  test("starting picks 10 of this team's verified questions, with no clock", async () => {
    await addQuestions(20);
    const attempt = await practice(BEN);
    const row = await attemptRow(attempt);
    assert.deepEqual([row.user_id, row.team_id, row.mode, row.status, row.deadline_at],
      [BEN, TEAM_1, "free_practice", "in_progress", null]);
    const picked = await responses(attempt);
    assert.deepEqual(picked.map((r) => r.position), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.ok(picked.every((r) => r.graded_at === null));
    assert.deepEqual(await unlocked(BEN), [Q_NEVER_SEEN], "only the one graded before");
  });

  test("a set is shorter if fewer questions match, but never empty", async () => {
    const picked = await questions(await practice(BEN));
    // The unverified one and team 2's stay out.
    assert.deepEqual(picked.sort(), [Q_ANSWERED, Q_IN_PROGRESS, Q_NEVER_SEEN]);
    await hideOthers();
    await assert.rejects(practice(BEN), /no_questions/);
    await assert.rejects(practice(BEN, { division: null }), /division_required/);
    await assert.rejects(practice(BEN, { division: id("d9") }), /no_questions/);
  });

  describe("typed questions", () => {
    const TYPED = { extra: { question_type: "free_response" } };
    const type = (who, attempt, position, text, key = text && keyFor(text)) =>
      as(who, "select public.check_answer($1, $2, $3, $4)", [attempt, position, text, key && JSON.stringify(key)]);

    test("never mix with multiple choice", async () => {
      await hideOthers();
      const tapped = await addQuestions(2);
      const typed = await addTyped(["2", "3"], { number: "#0" });
      assert.deepEqual((await questions(await practice(BEN))).sort(), tapped);
      assert.deepEqual((await questions(await practice(BEN, TYPED))).sort(), typed.sort());
      await assert.rejects(practice(BEN, { extra: { question_type: "essay" } }), /unknown_filter/);
    });

    test("an unlimited set stays with typed questions", async () => {
      await addQuestions(3);
      const typed = await addTyped(["2", "2", "2"]);
      const set = await practice(BEN, { ...TYPED, endless: true });
      for (let n = 1; n <= 3; n++) await type(BEN, set, n, "2");
      assert.deepEqual((await questions(set)).sort(), typed.sort());
      assert.equal((await attemptRow(set)).status, "submitted");
    });

    test("each one is graded and kept, and only then shows its answer", async () => {
      await hideOthers();
      const [q] = await addTyped(["√3/2"]);
      const set = await practice(BEN, TYPED);
      assert.deepEqual(await unlocked(BEN), []);
      await type(BEN, set, 1, "1/2 sqrt(3)");
      const [row] = await responses(set);
      assert.deepEqual([row.answer, row.is_correct], ["1/2 sqrt(3)", true]);
      assert.deepEqual(await unlocked(BEN), [q]);
      assert.equal((await attemptRow(set)).score, 5);
    });

    test("there's only one try, and Show answer counts as blank", async () => {
      await addTyped(["2", "2"]);
      const set = await practice(BEN, TYPED);
      await type(BEN, set, 1, "3");
      await type(BEN, set, 1, "2");
      await type(BEN, set, 2, null);
      assert.deepEqual((await responses(set)).map((r) => [r.answer, r.is_correct]), [["3", false], [null, false]]);
    });

    test("the database and the app agree on what's right", async () => {
      const answers = ["1/2", "2/4", "0.5", "√8", "2√2", "3 or 5", "5, 3", "(3,5)", "x=5", "y=5", "5", "2x+2", "2(x+1)",
        "ln(4)", "2ln(2)", "no solution", "∞", "-∞", "1/2598960", "1/2598961", "3^40", "2+3i, 2-3i", "2±3i", "x>3", "3<x", "0", "10^300",
        "(1,2) ∪ (3,4)", "(3,4) U (1,2)", "[1,2;3,4]", "[1,3;2,4]", "6:00 PM", "6 pm", "<1,2>", "θ", "f(x)=2x+2", "7^1503", "7*7^1502", "PRQ", "QRP"];
      for (const exact of [false, true]) {
        for (const accepted of answers) {
          for (const given of answers) {
            const [{ fits }] = await rows(OWNER, "select private.typed_answer_fits($1, $2, $3) as fits",
              [JSON.stringify(keyFor(given)), JSON.stringify([keyFor("77"), keyFor(accepted)]), exact]);
            assert.equal(fits, isRight(keyFor(given), [keyFor(accepted)], exact), `${given} for ${accepted}, exact ${exact}`);
          }
        }
      }
    });

    test("the right letter or a made-up key gets nothing", async () => {
      const [typed] = await addTyped(["2"]);
      const set = await practice(BEN, TYPED);
      const key = keyFor("2");
      for (const [text, bad] of [["2", null], ["", key], ["2".repeat(121), key], ["2", {}], ["2", []],
        ["2", { ...key, values: ["2"] }], ["2", { ...key, values: 2 }], ["2", { ...key, form: "x".repeat(5000) }]]) {
        await assert.rejects(type(BEN, set, 1, text, bad), /invalid_answer/, JSON.stringify(bad));
      }
      await type(BEN, set, 1, "3");
      assert.equal((await responses(set))[0].is_correct, false);
      assert.ok(typed);
      const tapped = await practice(BEN);
      await assert.rejects(type(BEN, tapped, 1, "2"), /invalid_answer/);
      for (const who of [BEN, COACH, "anon"]) {
        await assert.rejects(as(who, "select private.typed_answer_fits('{}', '[]', false)"), /permission denied/);
      }
    });

    test("tests and the daily problem never use them", async () => {
      await hideOthers();
      await addTyped(["2", "3", "4"]);
      await addFormat(1);
      await assert.rejects(start(BEN), /no_questions|not_enough_questions/);
    });

    test("the pickers count each kind by itself", async () => {
      await hideOthers();
      await addQuestions(2);
      await addTyped(["2", "3", "4"]);
      const total = async (name, type) => (await rows(BEN, `select ready from public.${name}($1${type ? ", $2" : ""})`,
        type ? [TEAM_1, type] : [TEAM_1])).map((r) => r.ready);
      for (const name of ["practice_counts", "source_question_counts"]) {
        assert.equal((await total(name))[0], 2, name);
        assert.equal((await total(name, "free_response"))[0], 3, name);
      }
    });

    test("they count toward a topic", async () => {
      const [q] = await addTyped(["2"]);
      await as(OWNER, "insert into public.question_topics values ($1, $2)", [q, TOPIC]);
      await hideOthers();
      await as(OWNER, "update public.questions set verified = true where id = $1", [q]);
      const set = await practice(BEN, TYPED);
      await type(BEN, set, 1, "2");
      const [row] = await rows(BEN, "select answered, correct from public.my_topic_progress($1, $2)", [TEAM_1, DIVISION]);
      assert.deepEqual([row.answered, row.correct], [1, 1]);
    });
  });

  test("questions you haven't had come first", async () => {
    await hideOthers();
    await addQuestions(10);
    const first = await practice(BEN);
    for (let n = 1; n <= 10; n++) await check(BEN, first, n, "B");
    const fresh = await addQuestions(10);
    assert.deepEqual((await questions(await practice(BEN))).sort(), fresh);
  });

  test("filters by the question's number on its test", async () => {
    await hideOthers();
    const added = await addQuestions(33);
    const labels = [...Array.from({ length: 30 }, (_, i) => `#${i + 1}`), null, "Bonus", "#5a"];
    for (const [i, label] of labels.entries()) {
      await as(OWNER, "update public.questions set source_detail = $1 where id = $2", [label, added[i]]);
    }
    assert.deepEqual((await questions(await practice(BEN, { from: 1, to: 10 }))).sort(), added.slice(0, 10));
    assert.deepEqual((await questions(await practice(BEN, { from: 21, to: 30 }))).sort(), added.slice(20, 30));
    assert.deepEqual((await questions(await practice(BEN, { from: 29 }))).sort(), added.slice(28, 30));
    assert.deepEqual((await questions(await practice(BEN, { to: 2 }))).sort(), added.slice(0, 2));
    await assert.rejects(practice(BEN, { from: 31 }), /no_questions/);
  });

  test("filters by topic, and a format can choose for you", async () => {
    await hideOthers();
    const [tagged] = await addQuestions(3);
    await as(OWNER, "insert into public.question_topics values ($1, $2)", [tagged, TOPIC]);
    assert.deepEqual(await questions(await practice(BEN, { topic: TOPIC })), [tagged]);
    await addFormat(5, { mode: "free_practice", time_limit_seconds: null,
      filters: { division_id: DIVISION, topic_id: TOPIC } });
    assert.deepEqual(await questions(await practice(BEN, { format: FORMAT, division: id("d9"), topic: id("709") })), [tagged]);
  });

  /** Made-up tests: a January regional, a January statewide, a March regional and a nationals. */
  const addContests = async () => {
    const [jan, janState, march, nats] = ["53", "54", "55", "56"].map(id);
    await as(OWNER, `insert into public.sources (id, team_id, kind, level, name) values
      ('${jan}', '${TEAM_1}', 'other', 'regional', 'January Regional 2099'),
      ('${janState}', '${TEAM_1}', 'other', 'statewide', 'Made-up January Statewide 2099'),
      ('${march}', '${TEAM_1}', 'other', 'regional', 'March Regional 2099'),
      ('${nats}', '${TEAM_1}', 'other', 'nationals', 'Nationals 2099, held in January')`);
    return { jan, janState, march, nats };
  };
  const moveTo = (source, ...ids) =>
    as(OWNER, "update public.questions set source_id = $1 where id = any($2::uuid[])", [source, ids]);

  test("filters by contest and by test, together with the other filters", async () => {
    await hideOthers();
    const [a, b, c, d, e] = await addQuestions(5);
    const { jan, janState, march, nats } = await addContests();
    await moveTo(jan, a);
    await moveTo(janState, b);
    await moveTo(march, c);
    await moveTo(nats, d);
    await as(OWNER, "insert into public.question_topics values ($1, $3), ($2, $3)", [b, e, TOPIC]);
    const pick = async (options) => (await questions(await practice(BEN, options))).sort();

    assert.deepEqual(await pick({}), [a, b, c, d, e]);
    assert.deepEqual(await pick({ contest: "month_1" }), [a, b], "regionals and statewides together");
    assert.deepEqual(await pick({ contest: "month_3" }), [c]);
    assert.deepEqual(await pick({ contest: "nationals" }), [d], "a month in its name doesn't matter");
    assert.deepEqual(await pick({ contest: "month_1", topic: TOPIC }), [b]);
    assert.deepEqual(await pick({ source: jan }), [a]);
    assert.deepEqual(await pick({ source: SOURCE_1 }), [e], "a test without a level");
    await assert.rejects(practice(BEN, { contest: "month_2" }), /no_questions/);
    await assert.rejects(practice(BEN, { source: SOURCE_2 }), /no_questions/, "another team's test");
    await assert.rejects(practice(BEN, { extra: { made_up: 1 } }), /unknown_filter/);
  });

  test("the pickers' counts match what practice gives", async () => {
    await hideOthers();
    const [a, b, c, d] = await addQuestions(4);
    const { jan, janState, march } = await addContests();
    await moveTo(jan, a);
    await moveTo(janState, b);
    await moveTo(march, c);
    await as(OWNER, "insert into public.question_topics values ($1, $3), ($2, $3)", [b, d, TOPIC]);
    const counts = async (who, team = TEAM_1) =>
      (await rows(who, "select contest, topic_id, ready from public.practice_counts($1)", [team]))
        .map((r) => `${r.contest ?? "any"} ${r.topic_id ? "topic" : "all"} ${r.ready}`).sort();
    const expected = ["any all 4", "any topic 2", "month_1 all 2", "month_1 topic 1", "month_3 all 1"];
    assert.deepEqual(await counts(BEN), expected);
    assert.deepEqual(await counts(COACH), expected, "a coach's unverified ones don't count");
    assert.deepEqual(await counts(BEN, TEAM_2), [], "nothing about another team");
    await assert.rejects(counts("anon"), DENIED);
  });

  test("students choose how many questions, and can go easy to hard", async () => {
    await hideOthers();
    const added = await addQuestions(30);
    for (const [i, question] of added.entries()) {
      await as(OWNER, "update public.questions set source_detail = $1 where id = $2", [`#${i + 1}`, question]);
    }
    assert.equal((await questions(await practice(BEN, { count: 5 }))).length, 5);
    assert.equal((await questions(await practice(BEN))).length, 10, "the format's own number");
    assert.deepEqual(await questions(await practice(BEN, { count: 30, easyFirst: true })), added);
    for (const count of [0, -1, 101]) {
      await assert.rejects(practice(BEN, { count }), /invalid_count/);
    }
  });

  test("an unlimited set adds a question after each answer, never one twice", async () => {
    await hideOthers();
    const added = await addQuestions(3);
    await addQuestions(1).then(([q]) => as(OWNER, "update public.questions set source_detail = '#30' where id = $1", [q]));
    await as(OWNER, "update public.questions set source_detail = '#1' where id = any($1::uuid[])", [added]);
    const attempt = await practice(BEN, { endless: true, to: 10 });
    for (let n = 1; n <= 3; n++) {
      assert.equal((await questions(attempt)).length, n);
      assert.equal((await attemptRow(attempt)).status, "in_progress");
      await check(BEN, attempt, n, "B");
      await check(BEN, attempt, n, "B"); // a double tap adds nothing
    }
    assert.deepEqual((await questions(attempt)).sort(), added, "and it kept to the filters");
    assert.equal((await attemptRow(attempt)).status, "submitted", "it ends when nothing is left");
  });

  test("stopping an unlimited set drops the question they didn't answer", async () => {
    await hideOthers();
    await addQuestions(5);
    const attempt = await practice(BEN, { endless: true });
    await check(BEN, attempt, 1, "B");
    await finish(BEN, attempt);
    assert.equal((await questions(attempt)).length, 1);
    assert.equal((await attemptRow(attempt)).status, "submitted");
  });

  test("a practice question pays only the first time you get it right each season", async () => {
    await hideOthers();
    const [only] = await addQuestions(1);
    const earned = async (who) => (await rows(OWNER,
      "select coalesce(sum(amount), 0)::integer as n from public.points_ledger where user_id = $1 and reason = 'Practice question'", [who]))[0].n;
    const before = await earned(BEN);
    const answer = async (who, letter) => check(who, await practice(who), 1, letter);
    await answer(BEN, "A");
    assert.equal(await earned(BEN), before, "wrong pays nothing");
    await answer(BEN, "B");
    assert.equal(await earned(BEN), before + 5);
    await answer(BEN, "B");
    assert.equal(await earned(BEN), before + 5, "right again pays nothing");

    // Move everything so far to just before this season started.
    const start = `private.season_start('${TEAM_1}', now())`;
    await as(OWNER, `update public.responses set graded_at = ${start} - interval '1 minute' where graded_at is not null`);
    assert.equal(await earned(BEN), before + 5, "moving the dates pays nothing by itself");
    await answer(BEN, "B");
    assert.equal(await earned(BEN), before + 10, "a new season pays again");
    await answer(BEN, "B");
    assert.equal(await earned(BEN), before + 10, "but only once");

    const anas = await earned(ANA);
    await as(OWNER, "update public.attempts set status = 'submitted', submitted_at = now(), score = 0 where id = $1", [ATTEMPT_OPEN]);
    await answer(ANA, "B");
    assert.equal(await earned(ANA), anas + 5, "someone else still gets paid");
    assert.ok(only);
  });

  test("checking an answer grades and unlocks that question only", async () => {
    await hideOthers();
    await addQuestions(4);
    const attempt = await practice(BEN);
    const asked = await questions(attempt);
    await check(BEN, attempt, 2, "B");
    assert.deepEqual(await unlocked(BEN), [asked[1]]);
    assert.deepEqual(await unlocked(ANA), [], "only for the student who checked it");
    await check(BEN, attempt, 1, "A");
    await check(BEN, attempt, 3); // "Show answer"
    const graded = await responses(attempt);
    assert.deepEqual(graded.map((r) => r.answer), ["A", "B", null, null]);
    assert.deepEqual(graded.map((r) => r.is_correct), [false, true, false, null]);
    assert.deepEqual(graded.map((r) => r.points), [0, 5, 0, null]);
    assert.equal((await attemptRow(attempt)).status, "in_progress");
  });

  test("an answer can't be changed after seeing the right one", async () => {
    await addQuestions(2);
    const attempt = await practice(BEN);
    await check(BEN, attempt, 1, "A");
    await check(BEN, attempt, 1, "B"); // ignored, so a double tap is harmless
    await assert.rejects(save(BEN, attempt, 1, "B"), /question_not_found/);
    assert.deepEqual((await responses(attempt))[0].answer, "A");
    assert.equal((await responses(attempt))[0].is_correct, false);
  });

  test("answers that make no sense are refused, and unlock nothing", async () => {
    await hideOthers();
    await addQuestions(2, "{1,2,3,4}");
    const attempt = await practice(BEN);
    for (const answer of ["E", "b", "", "AB"]) await assert.rejects(check(BEN, attempt, 1, answer), /invalid_answer/);
    await assert.rejects(check(BEN, attempt, 3, "B"), /question_not_found/);
    assert.deepEqual(await unlocked(BEN), []);
  });

  test("checking the last question ends the set, and the score is 5 per right answer", async () => {
    await hideOthers();
    await addQuestions(3);
    const attempt = await practice(BEN);
    await check(BEN, attempt, 1, "B");
    await check(BEN, attempt, 2, "A");
    await check(BEN, attempt, 3, "B");
    const row = await attemptRow(attempt);
    assert.deepEqual([row.status, row.score], ["submitted", 10]);
    assert.ok(row.submitted_at);
    await check(BEN, attempt, 3, "A"); // a double tap on the last one
    assert.equal((await attemptRow(attempt)).score, 10);
  });

  test("finishing early drops the questions they never got to", async () => {
    await hideOthers();
    await addQuestions(5);
    const attempt = await practice(BEN);
    const [first, second, ...rest] = await questions(attempt);
    await check(BEN, attempt, 1, "B");
    await check(BEN, attempt, 2, "A");
    await finish(BEN, attempt);
    await finish(BEN, attempt); // a double tap is harmless
    const row = await attemptRow(attempt);
    assert.deepEqual([row.status, row.score], ["submitted", 5]);
    assert.deepEqual(await questions(attempt), [first, second]);
    await assert.rejects(check(BEN, attempt, 3, "B"), /question_not_found/);
    // They still count as new, so a mock test starts with them.
    await addFormat(3);
    assert.deepEqual((await questions(await start(BEN))).sort(), rest.sort());
  });

  test("a set with nothing checked doesn't count", async () => {
    const attempt = await practice(BEN);
    await finish(BEN, attempt);
    const row = await attemptRow(attempt);
    assert.deepEqual([row.status, row.score, row.submitted_at], ["quit", null, null]);
    assert.deepEqual(await responses(attempt), []);
  });

  test("starting again ends the old set, unless nothing matches", async () => {
    await addQuestions(5);
    const old = await practice(BEN);
    await check(BEN, old, 1, "B");
    await assert.rejects(practice(BEN, { from: 999 }), /no_questions/);
    assert.equal((await attemptRow(old)).status, "in_progress");
    const next = await practice(BEN);
    assert.notEqual(next, old);
    assert.deepEqual([(await attemptRow(old)).status, (await attemptRow(old)).score], ["submitted", 5]);
    assert.equal((await attemptRow(next)).status, "in_progress");
    await practice(ANA);
    assert.equal((await attemptRow(next)).status, "in_progress", "someone else's doesn't matter");
    await assert.rejects(as("server", `insert into public.attempts (user_id, team_id, mode, scoring)
      values ('${BEN}', '${TEAM_1}', 'free_practice', '{}')`), /one_practice_set_at_a_time/);
  });

  test("missed ones are those wrong or blank the last time", async () => {
    await hideOthers();
    const added = await addQuestions(4);
    const missed = async () => (await questions(await practice(BEN, { missed: true }))).sort();
    await assert.rejects(practice(BEN, { missed: true }), /no_questions/, "nothing graded yet");

    // A mock test: one right, one wrong, one blank. The fourth never comes up.
    await as(OWNER, "update public.questions set verified = false where id = $1", [added[3]]);
    await addFormat(3);
    const attempt = await start(BEN);
    const [right, wrong, blank] = await questions(attempt);
    await save(BEN, attempt, 1, "B");
    await save(BEN, attempt, 2, "A");
    await submit(BEN, attempt);
    await as(OWNER, "update public.questions set verified = true where id = $1", [added[3]]);
    await anHourPasses();
    assert.deepEqual(await missed(), [wrong, blank].sort());
    await assert.rejects(practice(ANA, { missed: true }), /no_questions/, "someone else's misses");

    // Getting one right takes it off the list. Missing one puts it on.
    const all = await practice(BEN);
    const asked = await questions(all);
    await check(BEN, all, asked.indexOf(wrong) + 1, "B");
    await check(BEN, all, asked.indexOf(right) + 1, "A");
    assert.deepEqual(await missed(), [right, blank].sort());
  });

  test("it's locked while you have a test going", async () => {
    await hideOthers();
    await addQuestions(3);
    await addFormat(3);
    const open = await practice(BEN);
    const attempt = await start(BEN); // the same three questions
    await assert.rejects(check(BEN, open, 1, "B"), /test_in_progress/);
    await assert.rejects(check(BEN, open, 1), /test_in_progress/);
    await assert.rejects(practice(BEN), /test_in_progress/);
    // submit_set() grades everything at once, so it must not work on practice.
    await assert.rejects(submit(BEN, open), /attempt_not_found/);
    // Saving or finishing is fine, because neither one shows an answer.
    await save(BEN, open, 1, "B");
    await finish(BEN, open);
    assert.deepEqual(await unlocked(BEN), []);
    await practice(ANA); // someone else's test doesn't matter

    // Answers can still arrive for 10 seconds after time runs out, so stay locked until then.
    await secondsLate(attempt, 5);
    await assert.rejects(practice(BEN), /test_in_progress/);
    await secondsLate(attempt, 60);
    await practice(BEN);
  });

  test("it opens again after handing in or quitting the test", async () => {
    await addFormat(1);
    await submit(BEN, await start(BEN));
    await practice(BEN);
    await as(BEN, "select public.quit_set($1)", [await start(BEN)]);
    await practice(BEN);
  });

  test("nobody can touch someone else's practice, not even a coach", async () => {
    const attempt = await practice(BEN);
    for (const who of [ANA, COACH, ADMIN, ZOE]) {
      await assert.rejects(check(who, attempt, 1, "B"), /attempt_not_found/);
      await assert.rejects(finish(who, attempt), /attempt_not_found/);
    }
    await assert.rejects(practice("anon"), DENIED);
    await assert.rejects(check("anon", attempt, 1, "B"), DENIED);
    await assert.rejects(finish("anon", attempt), DENIED);
    await as(COACH, "update public.team_memberships set removed_at = now() where user_id = $1", [BEN]);
    await assert.rejects(check(BEN, attempt, 1, "B"), /attempt_not_found/);
    await assert.rejects(finish(BEN, attempt), /attempt_not_found/);
    await assert.rejects(practice(BEN), /not_on_team/);
  });

  test("a mock test can't be checked one question at a time", async () => {
    await addFormat(2);
    const attempt = await start(BEN);
    await assert.rejects(check(BEN, attempt, 1, "B"), /attempt_not_found/);
    await assert.rejects(finish(BEN, attempt), /attempt_not_found/);
    await assert.rejects(practice(BEN, { team: TEAM_2 }), /not_on_team/);
  });

  test("only practice formats work, and only this team's active ones", async () => {
    const untimed = { mode: "free_practice", time_limit_seconds: null };
    const tryFormat = async (changes, error) => {
      await as(OWNER, "delete from public.set_templates where id = $1", [FORMAT]);
      await addFormat(2, changes);
      if (error) await assert.rejects(practice(BEN, { format: FORMAT }), error, JSON.stringify(changes));
      else await practice(BEN, { format: FORMAT });
    };
    await tryFormat(untimed);
    await tryFormat({}, /format_not_supported/); // a mock test
    await tryFormat({ mode: "free_practice" }, /format_not_supported/); // with a clock
    await tryFormat({ ...untimed, question_time_limit_seconds: 60 }, /format_not_supported/);
    await tryFormat({ ...untimed, question_count: null }, /format_not_supported/);
    await tryFormat({ ...untimed, filters: { source_id: SOURCE_1 } }, /format_not_supported/);
    await tryFormat({ ...untimed, scoring: { shape: "by_time" } }, /format_not_supported/);
    await tryFormat({ ...untimed, scoring: { shape: "per_answer", correct: 1, wrong: 0 } }, /format_not_supported/);
    await tryFormat({ ...untimed, is_active: false }, /format_not_found/);
    await tryFormat({ ...untimed, team_id: TEAM_2 }, /format_not_found/);
    await assert.rejects(start(BEN, { format: PRACTICE }), /format_not_supported/, "and it can't be a timed test");
  });

  test("a question unverified or left without a key partway through doesn't break it", async () => {
    await hideOthers();
    await addQuestions(2);
    const attempt = await practice(BEN);
    const [first, second] = await questions(attempt);
    await as(OWNER, "update public.questions set verified = false where id = any($1::uuid[])", [[first, second]]);
    await as("server", "delete from public.question_answers where question_id = $1", [second]);
    await check(BEN, attempt, 1);
    await check(BEN, attempt, 2, "B");
    const row = await attemptRow(attempt);
    assert.deepEqual([row.status, row.score], ["submitted", 0]);
    assert.deepEqual(await unlocked(BEN), []);
  });

  test("the helper functions can't be called directly", async () => {
    const attempt = await practice(BEN);
    for (const call of ["grade_responses($1)", "close_practice($1)", "lock_practice($1)", "require_no_timed_set($1, $1)"]) {
      await assert.rejects(as(BEN, `select private.${call}`, [attempt]), DENIED, call);
    }
  });
});

describe("points, streaks and the leaderboard", () => {
  const PRACTICE = "00000000-0000-4000-8000-000000000203"; // added by the free practice migration
  const practice = async (who) =>
    (await rows(who, "select public.start_practice($1, $2, $3::jsonb) as id",
      [TEAM_1, PRACTICE, JSON.stringify({ division_id: DIVISION })]))[0].id;
  const check = (who, attempt, position, answer) =>
    as(who, "select public.check_answer($1, $2, $3)", [attempt, position, answer]);
  const quit = (who, attempt) => as(who, "select public.quit_set($1)", [attempt]);
  const paid = (attempt) =>
    list(OWNER, "select amount from public.points_ledger where attempt_id = $1", [attempt]);
  /** Days marked for someone, as YYYY-MM-DD, leaving out the made-up ones from setup. */
  const days = async (who) =>
    list(OWNER, `select activity_date::text from public.daily_activity
      where user_id = $1 and activity_date < '2099-01-01'`, [who]);
  /** A date for team 1 (New York time), this many days ago. */
  const daysAgo = async (n) =>
    (await rows(OWNER, `select ((now() at time zone 'America/New_York')::date - $1::int)::text as d`, [n]))[0].d;
  const progress = async (who, team = TEAM_1) =>
    (await rows(who, "select * from public.my_progress($1)", [team]))[0];
  const board = (who, thisWeek = false, team = TEAM_1) =>
    rows(who, "select * from public.get_leaderboard($1, $2)", [team, thisWeek]);

  test("handing in a test earns exactly its FAMAT score and marks today", async () => {
    await addFormat(3);
    const attempt = await start(BEN);
    await save(BEN, attempt, 1, "B"); // right
    await save(BEN, attempt, 2, "A"); // wrong; question 3 stays blank
    assert.equal(await submit(BEN, attempt), 6, "5 + 0 + 1");
    assert.deepEqual(await paid(attempt), [6]);
    assert.deepEqual(await days(BEN), [await daysAgo(0)]);
    await submit(BEN, attempt);
    assert.deepEqual(await paid(attempt), [6], "handing in twice pays once");
  });

  test("an empty test earns its blank points and counts the day", async () => {
    await addFormat(3);
    const attempt = await start(BEN);
    await submit(BEN, attempt);
    assert.deepEqual(await paid(attempt), [3]);
    assert.deepEqual(await days(BEN), [await daysAgo(0)]);
  });

  test("points follow the format's own scoring, even below zero", async () => {
    await addFormat(3);
    await as(OWNER, "update public.set_templates set scoring = $1 where id = $2",
      [{ ...RULES, correct: 12, wrong: -1, blank: 0 }, FORMAT]);
    const attempt = await start(BEN);
    await save(BEN, attempt, 1, "B"); // right
    await save(BEN, attempt, 2, "A"); // wrong; question 3 stays blank
    assert.equal(await submit(BEN, attempt), 11);
    assert.deepEqual(await paid(attempt), [11]);

    const worse = await start(BEN);
    await save(BEN, worse, 1, "A");
    await submit(BEN, worse);
    assert.deepEqual(await paid(worse), [-1]);
  });

  test("a test that scores 0 adds no row but still counts the day", async () => {
    await addFormat(3);
    const attempt = await start(BEN);
    for (const position of [1, 2, 3]) await save(BEN, attempt, position, "A");
    assert.equal(await submit(BEN, attempt), 0);
    assert.deepEqual(await paid(attempt), []);
    assert.deepEqual(await days(BEN), [await daysAgo(0)]);
  });

  test("a quit test earns nothing and doesn't count the day", async () => {
    await addFormat(3);
    const attempt = await start(BEN);
    await save(BEN, attempt, 1, "B");
    await quit(BEN, attempt);
    assert.deepEqual(await paid(attempt), []);
    assert.deepEqual(await days(BEN), []);
  });

  test("a test graded after time ran out counts on the day it was taken", async () => {
    await addFormat(3);
    const old = await start(BEN);
    await save(BEN, old, 1, "B");
    await secondsLate(old, 3 * 24 * 3600);
    await start(BEN); // grades the old one
    assert.deepEqual(await paid(old), [7], "5 for the right one, 1 for each blank");
    assert.deepEqual(await days(BEN), [await daysAgo(3)]);
  });

  test("practice pays 5 for each right answer the moment it's checked", async () => {
    await addQuestions(5);
    const attempt = await practice(BEN);
    await check(BEN, attempt, 1, "B");
    assert.deepEqual(await paid(attempt), [5], "paid before the set is over");
    assert.deepEqual(await days(BEN), [await daysAgo(0)]);
    await check(BEN, attempt, 2, "A"); // wrong
    await check(BEN, attempt, 3, null); // "show me"
    await as(BEN, "select public.finish_practice($1)", [attempt]);
    assert.deepEqual(await paid(attempt), [5], "wrong, shown and finishing pay nothing");
  });

  test("my_progress adds up points and counts the streak back from today", async () => {
    // The admin is a normal student on team 1 with no points or days yet.
    assert.deepEqual(await progress(ADMIN),
      { points_total: 0, points_this_week: 0, streak_days: 0, practiced_today: false });

    await as(OWNER, `insert into public.points_ledger (user_id, team_id, amount, reason, created_at)
      values ($1, $2, 30, 'x', now()), ($1, $2, 20, 'x', now() - interval '10 days')`, [ADMIN, TEAM_1]);
    for (const n of [1, 2, 4]) {
      await as(OWNER, "insert into public.daily_activity values ($1, $2, $3)", [TEAM_1, ADMIN, await daysAgo(n)]);
    }
    // Yesterday and the day before, with a gap after: still alive today, not practiced yet.
    assert.deepEqual(await progress(ADMIN),
      { points_total: 50, points_this_week: 30, streak_days: 2, practiced_today: false });

    await as(OWNER, "insert into public.daily_activity values ($1, $2, $3)", [TEAM_1, ADMIN, await daysAgo(0)]);
    assert.equal((await progress(ADMIN)).streak_days, 3);
    assert.equal((await progress(ADMIN)).practiced_today, true);
  });

  test("a missed day resets the streak", async () => {
    await as(OWNER, "insert into public.daily_activity values ($1, $2, $3)", [TEAM_1, ADMIN, await daysAgo(2)]);
    assert.equal((await progress(ADMIN)).streak_days, 0);
  });

  test("the leaderboard lists current students with totals, ties sharing a place", async () => {
    // From setup: Ana 10, Ben 5. The admin has 0. The coach isn't listed.
    assert.deepEqual((await board(BEN)).map(
      ({ place, display_name, points, is_me }) => ({ place, display_name, points, is_me })), [
      { place: 1, display_name: "Ana", points: 10, is_me: false },
      { place: 2, display_name: "Ben", points: 5, is_me: true },
      { place: 3, display_name: "Admin", points: 0, is_me: false },
    ]);
    await as(OWNER, "insert into public.points_ledger (user_id, team_id, amount, reason) values ($1, $2, 5, 'x')", [ADMIN, TEAM_1]);
    assert.deepEqual((await board(COACH)).map((r) => [r.place, r.display_name]),
      [[1, "Ana"], [2, "Admin"], [2, "Ben"]], "a coach can see it too");
  });

  test("this week leaves out older points", async () => {
    await longSeason();
    await as(OWNER, `insert into public.points_ledger (user_id, team_id, amount, reason, created_at)
      values ($1, $2, 100, 'x', now() - interval '10 days')`, [BEN, TEAM_1]);
    assert.deepEqual((await board(ANA)).map((r) => [r.display_name, r.points]),
      [["Ben", 105], ["Ana", 10], ["Admin", 0]]);
    assert.deepEqual((await board(ANA, true)).map((r) => [r.display_name, r.points]),
      [["Ana", 10], ["Ben", 5], ["Admin", 0]]);
  });

  test("the split sorts every point into one of four kinds", async () => {
    await longSeason();
    const split = async (who, thisWeek = false) =>
      Object.fromEntries((await board(who, thisWeek)).map((r) => [r.display_name,
        [r.points, r.mock_points, r.topic_points, r.ciphering_points, r.practice_points]]));
    const earn = async (who, mode, amount, when = "now()", team = TEAM_1) => {
      const [{ id: attempt }] = await rows(OWNER, `insert into public.attempts
        (user_id, team_id, mode, scoring, status, submitted_at) values ($1, $2, $3, '{}', 'submitted', now())
        returning id`, [who, team, mode]);
      await as(OWNER, `insert into public.points_ledger (user_id, team_id, attempt_id, amount, reason, created_at)
        values ($1, $2, $3, $4, 'x', ${when})`, [who, team, attempt, amount]);
      return attempt;
    };
    await earn(BEN, "mock", 90);
    await earn(BEN, "mock", -1);
    await earn(BEN, "topic", 40);
    await earn(BEN, "ciphering", 12);
    await earn(BEN, "free_practice", 5);
    await earn(BEN, "topic", 1000, "now() - interval '10 days'");
    await as(OWNER, "insert into public.team_memberships (team_id, user_id, role) values ($1, $2, 'student')", [TEAM_2, BEN]);
    await earn(BEN, "mock", 7000, "now()", TEAM_2);
    // Setup gave Ben 5 points and Ana 10 with no set behind them. Those land in practice.
    assert.deepEqual(await split(ANA),
      { Ben: [1151, 89, 1040, 12, 10], Ana: [10, 0, 0, 0, 10], Admin: [0, 0, 0, 0, 0] });
    assert.deepEqual((await split(COACH, true)).Ben, [151, 89, 40, 12, 10]);

    // Real points land in the right place too, not just made-up rows.
    await addFormat(3, { mode: "topic", filters: { topic_id: TOPIC } });
    await as(OWNER, "insert into public.question_topics select unnest($1::uuid[]), $2", [await addQuestions(3), TOPIC]);
    await submit(ADMIN, await start(ADMIN, { topic: TOPIC }));
    assert.deepEqual((await split(ANA)).Admin, [3, 0, 3, 0, 0]);
  });

  test("a season starts August 1 at midnight, team time", async () => {
    const start = async (moment, team = TEAM_1) =>
      (await rows(OWNER, "select private.season_start($1, $2) as at", [team, moment]))[0].at.toISOString();
    const [y26, y27] = ["2026-08-01T04:00:00.000Z", "2027-08-01T04:00:00.000Z"]; // midnight in New York
    assert.equal(await start("2026-12-26T12:00:00Z"), y26);
    assert.equal(await start("2027-01-05T12:00:00Z"), y26, "the new year doesn't start one");
    assert.equal(await start("2027-08-01T03:59:59Z"), y26, "still July 31 for the team");
    assert.equal(await start("2027-08-01T04:00:00Z"), y27);
    await as(OWNER, "update public.teams set time_zone = 'America/Chicago' where id = $1", [TEAM_1]);
    assert.equal(await start("2027-08-01T04:00:00Z"), "2026-08-01T05:00:00.000Z", "still July 31 in Chicago");
  });

  test("the season board starts over, but points ever don't", async () => {
    const pay = (who, amount, when, team = TEAM_1) => as(OWNER, `insert into public.points_ledger
      (user_id, team_id, amount, reason, created_at) values ($1, $2, $3, 'x', ${when})`, [who, team, amount]);
    const start = `private.season_start('${TEAM_1}', now())`;
    await as(OWNER, "delete from public.points_ledger");
    await pay(BEN, 7, start);
    await pay(BEN, 1000, `${start} - interval '1 second'`);
    await pay(ANA, 20, "now()");
    await as(OWNER, "insert into public.team_memberships (team_id, user_id, role) values ($1, $2, 'student')", [TEAM_2, BEN]);
    await pay(BEN, 5000, "now()", TEAM_2);
    const seen = (list) => list.map((r) => [r.place, r.display_name, r.points, r.points_ever]);
    assert.deepEqual(seen(await board(ANA)), [[1, "Ana", 20, 20], [2, "Ben", 7, 1007], [3, "Admin", 0, 0]]);
    // The weekly board shows the same points ever, so a level looks the same on both.
    assert.equal((await board(ANA, true)).find((r) => r.display_name === "Ben").points_ever, 1007);
    // Home's total is the same number, so it can't show a different level.
    assert.equal((await progress(BEN)).points_total, 1007);
  });

  test("daily problems from last season don't count on the season board", async () => {
    await as(OWNER, "delete from public.attempts");
    for (const [question, before] of [[Q_ANSWERED, 0], [Q_IN_PROGRESS, 1]]) {
      const [{ id: attempt }] = await rows(OWNER, `insert into public.attempts
        (user_id, team_id, mode, scoring, status, submitted_at, daily_date) values ($1, $2, 'free_practice',
          '{}', 'submitted', now(), (private.season_start($2, now()) at time zone 'America/New_York')::date - $3::int)
        returning id`, [BEN, TEAM_1, before]);
      await as(OWNER, `insert into public.responses (attempt_id, question_id, position, answer, is_correct, points, graded_at)
        values ($1, $2, 1, 'B', true, 0, now())`, [attempt, question]);
    }
    assert.equal((await board(ANA)).find((r) => r.display_name === "Ben").daily_solved, 1);
  });

  test("each row says which division someone is in", async () => {
    await as(OWNER, "update public.profiles set division_id = null where id = $1", [ANA]);
    await as(OWNER, "update public.profiles set division_id = $1 where id = $2", [DIVISION, BEN]);
    const divisions = Object.fromEntries((await board(ANA)).map((r) => [r.display_name, r.division_id]));
    assert.equal(divisions.Ben, DIVISION);
    assert.equal(divisions.Ana, null, "someone without one is still listed");
  });

  test("only current members can see their own team's numbers", async () => {
    for (const call of [board, progress]) {
      await assert.rejects(call(ZOE), /not_on_team/, "another team");
      await assert.rejects(call(NEWBIE), /not_on_team/, "no team");
      await assert.rejects(call("anon"), DENIED, "logged out");
    }
    await as(OWNER, "update public.team_memberships set removed_at = now() where user_id = $1", [BEN]);
    await assert.rejects(board(BEN), /not_on_team/, "removed");
    assert.deepEqual((await board(ANA)).map((r) => r.display_name), ["Ana", "Admin"]);
  });

  test("the helper functions can't be called directly", async () => {
    for (const call of [`team_date('${TEAM_1}', now())`,
      `week_start('${TEAM_1}')`, `season_start('${TEAM_1}', now())`, `mark_day('${TEAM_1}', '${ANA}', now())`]) {
      await assert.rejects(as(ANA, `select private.${call}`), DENIED, call);
    }
  });
});

describe("seed.sql", () => {
  const seed = readFileSync(here("../seed.sql"), "utf8");
  const load = () => db.exec(seed);
  // Only the seed's own rows. The made-up ones above aren't part of it, and a migration adds
  // free practice.
  const divisions = () => rows(OWNER, `select * from public.divisions
    where id <> '${DIVISION}' and program = 'famat' order by sort_order`);
  const formats = () => rows(OWNER, `select * from public.set_templates
    where name not in ('Shared format', 'Team 2 format', 'Free practice', 'Ciphering') and program = 'famat' order by sort_order`);

  test("adds the six divisions and two test formats, shared with every team", async () => {
    await load();
    assert.deepEqual((await divisions()).map((d) => d.name),
      ["Algebra 1", "Geometry", "Theta", "Alpha", "Mu", "Statistics"]);
    assert.deepEqual((await formats()).map((f) => [f.name, f.mode]),
      [["Mock test", "mock"], ["Topic test", "topic"]]);
    for (const row of [...await divisions(), ...await formats()]) {
      assert.equal(row.team_id, null, row.name);
      assert.equal(row.is_active, true, row.name);
    }
    for (const format of await formats()) {
      assert.equal(format.question_count, 30);
      assert.equal(format.time_limit_seconds, 60 * 60);
      assert.deepEqual(format.scoring, { shape: "per_answer", correct: 5, wrong: 0, blank: 1 });
    }
    assert.equal((await rows(NEWBIE, "select * from public.set_templates where name = 'Mock test'")).length, 1);
  });

  test("loading it twice changes nothing", async () => {
    await load();
    const before = [await divisions(), await formats()];
    await load();
    assert.deepEqual([await divisions(), await formats()], before);
  });

  test("loading it again keeps edits, even a new name", async () => {
    await load();
    await as(ADMIN, "update public.divisions set name = 'Algebra 2', sort_order = 9 where name = 'Theta'");
    await as(ADMIN, "update public.set_templates set question_count = 20, is_active = false where name = 'Mock test'");
    const edited = [await divisions(), await formats()];
    await load();
    assert.deepEqual([await divisions(), await formats()], edited);
  });

  // Topic names can come from team-only materials, and this repo is public.
  test("adds no topics", async () => {
    const before = await list(OWNER, "select id from public.topics");
    await load();
    assert.deepEqual(await list(OWNER, "select id from public.topics"), before);
  });
});

describe("question pictures", () => {
  const file = (team, short) => `${team}/${id(short)}.png`;
  const add = (who, name, bucket = "question-images") =>
    as(who, "insert into storage.objects (bucket_id, name) values ($1, $2)", [bucket, name]);
  const seenBy = (who) => list(who, "select name from storage.objects");
  const attach = (question, name) =>
    as(OWNER, "update public.questions set images = $1 where id = $2", [
      JSON.stringify([{ path: name }]), question,
    ]);

  test("the bucket is private and only takes small pictures", async () => {
    const [bucket] = await rows(OWNER, "select * from storage.buckets");
    assert.equal(bucket.public, false);
    assert.equal(bucket.file_size_limit, 1000000);
    assert.deepEqual(bucket.allowed_mime_types, ["image/png", "image/jpeg"]);
  });

  test("only a team's coaches and site admins add pictures, to that team only", async () => {
    await add(COACH, file(TEAM_1, "f1"));
    await add(ADMIN, file(TEAM_1, "f2"));
    await assert.rejects(add(COACH_2, file(TEAM_1, "f3")), DENIED);
    await assert.rejects(add(ANA, file(TEAM_1, "f3")), DENIED);
    await assert.rejects(add("anon", file(TEAM_1, "f3")), DENIED);
    for (const name of ["f3.png", `${TEAM_1}/cat.png`, `${TEAM_1}/${id("f3")}.svg`,
      `${TEAM_1}/x/${id("f3")}.png`]) {
      await assert.rejects(add(COACH, name), DENIED, name);
    }
  });

  test("students see a picture only while it's on a verified question of their team", async () => {
    const [verified, unverified, loose, other] =
      [file(TEAM_1, "f1"), file(TEAM_1, "f2"), file(TEAM_1, "f3"), file(TEAM_2, "f4")];
    for (const name of [verified, unverified, loose, other]) await add(OWNER, name);
    await attach(Q_NEVER_SEEN, verified);
    await attach(Q_UNVERIFIED, unverified);
    await attach(Q_TEAM_2, other);

    assert.deepEqual(await seenBy(ANA), [verified]);
    assert.deepEqual(await seenBy(COACH), [verified, unverified, loose].sort());
    assert.deepEqual(await seenBy(ZOE), [other]);
    assert.deepEqual(await seenBy(COACH_2), [other]);
    assert.deepEqual(await seenBy(NEWBIE), []);
    assert.deepEqual(await seenBy(ADMIN), [verified, unverified, loose, other].sort());
    assert.deepEqual(await seenBy("anon").catch(() => []), []);

    await as(OWNER, "update public.questions set verified = false where id = $1", [Q_NEVER_SEEN]);
    assert.deepEqual(await seenBy(ANA), []);
  });

  test("listing another team's file on your own question doesn't open it", async () => {
    await add(OWNER, file(TEAM_1, "f1"));
    await attach(Q_TEAM_2, file(TEAM_1, "f1"));
    assert.deepEqual(await seenBy(COACH_2), []);
    assert.deepEqual(await seenBy(ZOE), []);
  });

  test("nobody can change a file, and only editors delete them", async () => {
    await add(OWNER, file(TEAM_1, "f1"));
    await attach(Q_NEVER_SEEN, file(TEAM_1, "f1"));
    for (const who of [ANA, COACH, COACH_2, ADMIN]) {
      assert.equal(await changed(who, "update storage.objects set name = 'x'"), 0);
    }
    assert.equal(await changed(ANA, "delete from storage.objects"), 0);
    assert.equal(await changed(COACH_2, "delete from storage.objects"), 0);
    assert.equal(await changed(COACH, "delete from storage.objects"), 1);
  });

  test("other buckets stay closed", async () => {
    await as(OWNER, "insert into storage.buckets (id, name) values ('other', 'other')");
    await assert.rejects(add(ADMIN, file(TEAM_1, "f1"), "other"), DENIED);
    await add(OWNER, file(TEAM_1, "f1"), "other");
    assert.deepEqual(await seenBy(ADMIN), []);
  });
});

describe("question reports", () => {
  const report = (who, question, reason = "typo", note = null) =>
    as(who, "select public.report_question($1, $2, $3)", [question, reason, note]);
  const seenBy = (who) => list(who, "select question_id from public.question_reports");

  test("a student can report a question once they've been graded on it", async () => {
    await report(ANA, Q_ANSWERED, "wrong_answer", "  It should be C.  ");
    const saved = await rows(OWNER, "select * from public.question_reports");
    assert.equal(saved.length, 1);
    assert.equal(saved[0].reporter_id, ANA);
    assert.equal(saved[0].reason, "wrong_answer");
    assert.equal(saved[0].note, "It should be C.");
    assert.equal(saved[0].resolved_at, null);
  });

  test("anything else is refused the same way, so it gives nothing away", async () => {
    for (const question of [Q_IN_PROGRESS, Q_NEVER_SEEN, Q_UNVERIFIED, Q_TEAM_2, id("99")]) {
      await assert.rejects(report(ANA, question), /question_not_found/);
    }
    await assert.rejects(report(NEWBIE, Q_ANSWERED), /question_not_found/);
    await assert.rejects(report("anon", Q_ANSWERED), /permission denied/);
    await as(OWNER, "update public.questions set verified = false where id = $1", [Q_ANSWERED]);
    await assert.rejects(report(ANA, Q_ANSWERED), /question_not_found/);
  });

  test("someone removed from the team can't report", async () => {
    await as(OWNER, "update public.team_memberships set removed_at = now() where user_id = $1", [ANA]);
    await assert.rejects(report(ANA, Q_ANSWERED), /question_not_found/);
  });

  test("the reason must be on the list, and notes have a limit", async () => {
    await assert.rejects(report(ANA, Q_ANSWERED, "boring"), /violates check/);
    await assert.rejects(report(ANA, Q_ANSWERED, null), /not-null/);
    await assert.rejects(report(ANA, Q_ANSWERED, "other", "x".repeat(501)), /violates check/);
    await report(ANA, Q_ANSWERED, "other", "x".repeat(500));
    await report(ANA, Q_ANSWERED, "other", "   ");
    assert.deepEqual(await list(OWNER, "select note from public.question_reports"), [null]);
  });

  test("reporting again replaces the open report, but not a resolved one", async () => {
    await report(ANA, Q_ANSWERED, "typo");
    await report(ANA, Q_ANSWERED, "picture");
    assert.deepEqual(await list(COACH, "select reason from public.question_reports"), ["picture"]);
    await as(COACH, "update public.question_reports set resolved_at = now()");
    await report(ANA, Q_ANSWERED, "other");
    assert.deepEqual(await list(COACH, "select reason from public.question_reports"), ["other", "picture"]);
  });

  test("only that team's coaches and site admins see reports", async () => {
    await report(ANA, Q_ANSWERED);
    await report(BEN, Q_NEVER_SEEN);
    await report(ZOE, Q_TEAM_2);
    assert.deepEqual(await seenBy(COACH), [Q_ANSWERED, Q_NEVER_SEEN]);
    assert.deepEqual(await seenBy(COACH_2), [Q_TEAM_2]);
    assert.deepEqual(await seenBy(ADMIN), [Q_ANSWERED, Q_NEVER_SEEN, Q_TEAM_2]);
    for (const who of [ANA, BEN, ZOE, NEWBIE]) assert.deepEqual(await seenBy(who), []);
  });

  test("editors see who reported, even after that student is removed", async () => {
    await report(ANA, Q_ANSWERED);
    const names = `select p.display_name from public.question_reports r
      join public.profiles p on p.id = r.reporter_id`;
    for (const who of [COACH, ADMIN]) assert.deepEqual(await list(who, names), ["Ana"]);
    for (const who of [ANA, BEN, COACH_2]) assert.deepEqual(await list(who, names), []);
    await as(OWNER, "update public.team_memberships set removed_at = now() where user_id = $1", [ANA]);
    for (const who of [COACH, ADMIN]) assert.deepEqual(await list(who, names), ["Ana"]);
  });

  test("editors can resolve a report and change nothing else", async () => {
    await report(ANA, Q_ANSWERED);
    const resolve = "update public.question_reports set resolved_at = now()";
    for (const who of [ANA, BEN, COACH_2]) assert.equal(await changed(who, resolve), 0);
    await assert.rejects(as("anon", resolve), /permission denied/);
    for (const who of [ANA, COACH, ADMIN]) {
      await assert.rejects(as(who, "update public.question_reports set note = 'x'"), /permission denied/);
      await assert.rejects(as(who, "delete from public.question_reports"), /permission denied/);
      await assert.rejects(as(who, `insert into public.question_reports (question_id, reporter_id, reason)
        values ('${Q_ANSWERED}', '${BEN}', 'typo')`), /permission denied/);
    }
    assert.equal(await changed(COACH, resolve), 1);
    assert.equal(await changed(ADMIN, resolve), 1);
  });
});

describe("topic progress", () => {
  const topics = (who, team = TEAM_1, division = DIVISION) =>
    rows(who, "select * from public.my_topic_progress($1, $2)", [team, division]);
  const mine = async (who) => {
    const [{ answered, correct, first_tries }] = await topics(who);
    return [answered, correct, first_tries];
  };
  let next = 0;
  /** Adds one graded answer. `minute` puts them in order. */
  async function answer(who, question, minute, isCorrect, { mode = "free_practice", blank = false } = {}) {
    const attempt = id(`f0${++next}`);
    const at = `2027-01-06 10:${String(minute).padStart(2, "0")}:00+00`;
    await as(OWNER, `insert into public.attempts
      (id, user_id, team_id, mode, scoring, status, submitted_at, started_at)
      values ($1, $2, '${TEAM_1}', $3, '{}', 'submitted', $4, $4)`, [attempt, who, mode, at]);
    await as(OWNER, `insert into public.responses
      (attempt_id, question_id, position, answer, is_correct, points, graded_at)
      values ($1, $2, 1, $3, $4, 0, $5)`, [attempt, question, blank ? null : "A", isCorrect, at]);
  }
  // Start without the answers every other test uses.
  beforeEach(() => as(OWNER, "delete from public.attempts"));

  test("lists every topic with a verified question, tried or not", async () => {
    assert.deepEqual(await topics(ANA), [{
      topic_id: TOPIC, topic_name: "Made-up shared topic", answered: 0, correct: 0, first_tries: [],
      recent_answered: 0, recent_correct: 0, percent: null, weak_rank: null,
    }]);
    assert.deepEqual(await topics(ANA, TEAM_1, id("99")), []);
  });

  test("the total uses the latest answer, and the graph uses the first", async () => {
    await answer(ANA, Q_ANSWERED, 1, false);
    await answer(ANA, Q_NEVER_SEEN, 2, true);
    assert.deepEqual(await mine(ANA), [2, 1, [false, true]]);
    await answer(ANA, Q_ANSWERED, 3, true);
    assert.deepEqual(await mine(ANA), [2, 2, [false, true]]);
    await answer(ANA, Q_NEVER_SEEN, 4, false);
    assert.deepEqual(await mine(ANA), [2, 1, [false, true]]);
  });

  test("a blank counts as a miss in practice, but not on a test", async () => {
    await answer(ANA, Q_ANSWERED, 1, false, { blank: true });
    assert.deepEqual(await mine(ANA), [1, 0, [false]]);
    await answer(ANA, Q_NEVER_SEEN, 2, false, { mode: "mock", blank: true });
    assert.deepEqual(await mine(ANA), [1, 0, [false]]);
    // They've seen the answer by now, so this counts for the total and not for the graph.
    await answer(ANA, Q_NEVER_SEEN, 3, true);
    assert.deepEqual(await mine(ANA), [2, 1, [false]]);
    // Leaving it blank on a later test doesn't undo that.
    await answer(ANA, Q_NEVER_SEEN, 4, false, { mode: "topic", blank: true });
    assert.deepEqual(await mine(ANA), [2, 1, [false]]);
  });

  test("answers that aren't graded yet don't count", async () => {
    await answer(ANA, Q_ANSWERED, 1, true);
    await as(OWNER, "update public.responses set graded_at = null, is_correct = null, points = null");
    assert.deepEqual(await mine(ANA), [0, 0, []]);
  });

  test("a question that gets unverified stops counting", async () => {
    await answer(ANA, Q_ANSWERED, 1, true);
    await as(OWNER, "update public.questions set verified = false where id = $1", [Q_ANSWERED]);
    assert.deepEqual(await mine(ANA), [0, 0, []]);
    await answer(COACH, Q_ANSWERED, 1, true);
    assert.deepEqual(await mine(COACH), [0, 0, []], "a coach can still see the question");
  });

  test("a question with two topics counts for both", async () => {
    await as(OWNER, `insert into public.topics (id, team_id, name) values ('${id("703")}', null, 'Another')`);
    await as(OWNER, `insert into public.question_topics values ('${Q_ANSWERED}', '${id("703")}')`);
    await answer(ANA, Q_ANSWERED, 1, true);
    assert.deepEqual((await topics(ANA)).map((t) => [t.topic_name, t.answered]),
      [["Another", 1], ["Made-up shared topic", 1]]);
  });

  test("everyone gets only their own numbers, coaches and admins too", async () => {
    await answer(ANA, Q_ANSWERED, 1, true);
    await answer(BEN, Q_ANSWERED, 2, false);
    assert.deepEqual(await mine(ANA), [1, 1, [true]]);
    assert.deepEqual(await mine(BEN), [1, 0, [false]]);
    for (const who of [COACH, ADMIN]) assert.deepEqual(await mine(who), [0, 0, []]);
  });

  test("nothing for another team, someone with no team, or someone signed out", async () => {
    await answer(ANA, Q_ANSWERED, 1, true);
    assert.deepEqual(await topics(ANA, TEAM_2), []);
    assert.deepEqual(await topics(NEWBIE), []);
    await assert.rejects(topics("anon"), /permission denied/);
    await as(OWNER, "update public.team_memberships set removed_at = now() where user_id = $1", [ANA]);
    assert.deepEqual(await topics(ANA), []);
  });
});

describe("coach dashboard", () => {
  const CARL = id("a5"); // a third student, so a question can have three tries
  const call = (who, name, ...args) =>
    rows(who, `select * from public.${name}(${args.map((_, i) => `$${i + 1}`)})`, args);
  const DASHBOARD = [
    ["coach_divisions", TEAM_1], ["coach_topics", TEAM_1, DIVISION], ["coach_weeks", TEAM_1, DIVISION],
    ["coach_missed_questions", TEAM_1, DIVISION], ["coach_contest_topics", TEAM_1, DIVISION],
    ["coach_students", TEAM_1, DIVISION], ["coach_student", TEAM_1, ANA],
    ["coach_student_topics", TEAM_1, ANA], ["coach_student_mocks", TEAM_1, ANA],
  ];
  let next = 0;
  /** Adds one graded answer from this many days ago. B is right. */
  async function answer(who, question, letter, daysAgo = 0, mode = "free_practice") {
    const attempt = id(`c0${++next}`);
    await as(OWNER, `insert into public.attempts
      (id, user_id, team_id, mode, scoring, status, submitted_at, started_at, score)
      values ($1, $2, '${TEAM_1}', $3, $4, 'submitted', now() - make_interval(days => $5),
        now() - make_interval(days => $5), $6)`,
      [attempt, who, mode, JSON.stringify(RULES), daysAgo, letter === "B" ? 5 : 0]);
    await as(OWNER, `insert into public.responses
      (attempt_id, question_id, position, answer, is_correct, points, graded_at)
      values ($1, $2, 1, $3, $4, 0, now() - make_interval(days => $5))`,
      [attempt, question, letter, letter === "B", daysAgo]);
  }
  const topic = async (who = COACH) => (await call(who, "coach_topics", TEAM_1, DIVISION))[0];

  beforeEach(async () => {
    await as(OWNER, "delete from public.attempts");
    await as(OWNER, "delete from public.daily_activity");
    await as(OWNER, "insert into auth.users values ($1)", [CARL]);
    await as(OWNER, "insert into public.profiles (id, display_name) values ($1, 'carl')", [CARL]);
    await as(OWNER, "insert into public.team_memberships (team_id, user_id) values ($1, $2)", [TEAM_1, CARL]);
    await as(OWNER, "update public.profiles set division_id = $1 where id = any($2::uuid[])",
      [DIVISION, [ANA, BEN, CARL, ZOE, COACH]]);
  });

  test("only a current coach of that team can use any of it", async () => {
    for (const [name, ...args] of DASHBOARD) {
      await call(COACH, name, ...args);
      for (const who of [ANA, ADMIN, COACH_2, NEWBIE]) {
        await assert.rejects(call(who, name, ...args), /not_a_coach/, name);
      }
      await assert.rejects(call("anon", name, ...args), /permission denied/, name);
      await assert.rejects(call(COACH, name, null, ...args.slice(1)), /not_a_coach/, name);
    }
    await as(OWNER, "update public.team_memberships set removed_at = now() where user_id = $1", [COACH]);
    for (const [name, ...args] of DASHBOARD) {
      await assert.rejects(call(COACH, name, ...args), /not_a_coach/, name);
    }
  });

  test("the helper functions can't be called directly", async () => {
    for (const sql of [
      `select private.require_coach('${TEAM_1}')`,
      `select * from private.division_students('${TEAM_1}')`,
      `select * from private.division_answers('${TEAM_1}', '${DIVISION}')`,
    ]) {
      for (const who of [ANA, COACH]) await assert.rejects(as(who, sql), /permission denied/, sql);
    }
    // This one can be, but it finds nothing about anyone else.
    await answer(ANA, Q_ANSWERED, "B");
    const about = (who) => rows(who, "select answered from private.topic_progress($1, $2, $3)",
      [ANA, TEAM_1, DIVISION]);
    assert.deepEqual(await about(ANA), [{ answered: 1 }]);
    for (const who of [BEN, COACH, ADMIN]) assert.deepEqual(await about(who), [{ answered: 0 }]);
  });

  test("topics use everyone's latest answers, and trends use first tries", async () => {
    await answer(ANA, Q_ANSWERED, "A", 40);
    await answer(ANA, Q_ANSWERED, "B", 2);
    await answer(BEN, Q_ANSWERED, "B", 1);
    await answer(BEN, Q_NEVER_SEEN, "C", 100);
    assert.deepEqual(await topic(), {
      topic_id: TOPIC, topic_name: "Made-up shared topic", students: 2, answered: 3, correct: 2,
      recent_tries: 1, recent_right: 1, before_tries: 1, before_right: 0,
    });
  });

  test("blanks on tests don't count, but Show answer in practice does", async () => {
    await answer(ANA, Q_ANSWERED, null, 1, "mock");
    assert.equal((await topic()).answered, 0);
    await answer(BEN, Q_ANSWERED, null, 1);
    const { answered, correct } = await topic();
    assert.deepEqual([answered, correct], [1, 0]);
  });

  test("coaches, removed students, other divisions and other teams aren't counted", async () => {
    await answer(COACH, Q_ANSWERED, "B");
    await answer(ANA, Q_ANSWERED, "B");
    await answer(BEN, Q_ANSWERED, "B");
    await as(OWNER, "update public.team_memberships set removed_at = now() where user_id = $1", [ANA]);
    await as(OWNER, "update public.profiles set division_id = null where id = $1", [BEN]);
    assert.equal((await topic()).answered, 0);
    assert.deepEqual((await call(COACH, "coach_students", TEAM_1, DIVISION)).map((s) => s.display_name), ["carl"]);
    for (const who of [ANA, COACH, ZOE]) {
      assert.deepEqual(await call(COACH, "coach_student", TEAM_1, who), []);
      assert.deepEqual(await call(COACH, "coach_student_topics", TEAM_1, who), []);
      assert.deepEqual(await call(COACH, "coach_student_mocks", TEAM_1, who), []);
    }
  });

  test("the first page lists every division, with its lowest topic once there's enough", async () => {
    const division = async () => (await call(COACH, "coach_divisions", TEAM_1))
      .find((d) => d.division_id === DIVISION);
    await as(OWNER, `insert into public.divisions (id, name) values ('${id("d2")}', 'Empty one')`);
    assert.equal((await call(COACH, "coach_divisions", TEAM_1)).find((d) => d.division_name === "Empty one").has_questions, false);

    await as(OWNER, "insert into public.daily_activity values ($1, $2, private.team_date($1, now()))", [TEAM_1, ANA]);
    await answer(ANA, Q_ANSWERED, "B", 1);
    await answer(BEN, Q_ANSWERED, "A", 30);
    // Two topics on one question still make one try.
    await as(OWNER, `insert into public.topics (id, team_id, name) values ('${id("703")}', null, 'Another')`);
    await as(OWNER, `insert into public.question_topics values ('${Q_ANSWERED}', '${id("703")}')`);
    assert.deepEqual(await division(), {
      division_id: DIVISION, division_name: "Made-up Division", students: 3, practiced: 1,
      has_questions: true, recent_tries: 1, recent_right: 1, before_tries: 1, before_right: 0,
      lowest_topic: null,
    });

    const more = await addQuestions(10);
    await as(OWNER, "insert into public.question_topics select unnest($1::uuid[]), $2", [more, TOPIC]);
    for (const question of more) await answer(ANA, question, "A", 1);
    assert.equal((await division()).lowest_topic, "Made-up shared topic");
  });

  test("weeks go back 12, oldest first", async () => {
    await as(OWNER, "insert into public.daily_activity values ($1, $2, private.team_date($1, now()))", [TEAM_1, ANA]);
    await answer(ANA, Q_ANSWERED, "B");
    await answer(BEN, Q_ANSWERED, "A", 21);
    const weeks = await call(COACH, "coach_weeks", TEAM_1, DIVISION);
    const numbers = weeks.map((w) => [w.tries, w.correct, w.practiced]);
    assert.equal(weeks.length, 12);
    assert.deepEqual(numbers.at(-1), [1, 1, 1]);
    assert.deepEqual(numbers.at(-4), [1, 0, 0]);
    assert.equal(numbers.flat().reduce((a, b) => a + b), 4);
  });

  test("a missed question needs 3 tries and half wrong, and never says who", async () => {
    const missed = () => call(COACH, "coach_missed_questions", TEAM_1, DIVISION);
    await answer(ANA, Q_ANSWERED, "A", 2);
    await answer(BEN, Q_ANSWERED, "A", 2);
    assert.deepEqual(await missed(), []);
    await answer(CARL, Q_ANSWERED, "B", 2);
    // Getting it right later doesn't change the first try.
    await answer(ANA, Q_ANSWERED, "B");
    assert.deepEqual(await missed(), [{
      question_id: Q_ANSWERED, source_name: "Made-up test", source_detail: null,
      prompt: "What is $1 + 1$?", topics: ["Made-up shared topic"], tried: 3, missed: 2,
      common_wrong: "A", correct_choice: "B",
    }]);
    // Only one person picked each wrong answer, so neither is common.
    await answer(ANA, Q_NEVER_SEEN, "A");
    await answer(BEN, Q_NEVER_SEEN, "C");
    await answer(CARL, Q_NEVER_SEEN, "B");
    assert.equal((await missed()).find((q) => q.question_id === Q_NEVER_SEEN).common_wrong, null);
    await as(OWNER, "update public.responses set graded_at = now() - interval '60 days'");
    assert.deepEqual(await missed(), []);
  });

  test("typed questions count too, without a common wrong answer", async () => {
    const [typed] = await addTyped(["2"]);
    await as(OWNER, "insert into public.question_topics values ($1, $2)", [typed, TOPIC]);
    for (const who of [ANA, BEN, CARL]) await answer(who, typed, "7", 1);
    assert.equal((await topic()).answered, 3);
    const [missed] = await call(COACH, "coach_missed_questions", TEAM_1, DIVISION);
    assert.deepEqual([missed.missed, missed.common_wrong, missed.correct_choice], [3, null, null]);
  });

  test("contest topics count what past contests asked, verified or not", async () => {
    const contests = () => call(COACH, "coach_contest_topics", TEAM_1, DIVISION);
    assert.deepEqual(await contests(), [], "this test has no contest");
    await as(OWNER, "update public.sources set level = 'regional', name = 'January Regional 2099' where id = $1", [SOURCE_1]);
    await as(OWNER, `insert into public.topics (id, team_id, name) values ('${id("703")}', null, 'Another')`);
    await as(OWNER, `insert into public.question_topics values ('${Q_UNVERIFIED}', '${id("703")}')`);
    assert.deepEqual(await contests(), [
      { contest: "month_1", topic_id: TOPIC, topic_name: "Made-up shared topic", questions: 4, contest_questions: 4 },
      { contest: "month_1", topic_id: id("703"), topic_name: "Another", questions: 1, contest_questions: 4 },
    ]);
  });

  test("a student's page has the percent they see, and nothing about single answers", async () => {
    await answer(ANA, Q_ANSWERED, "A", 40);
    await answer(ANA, Q_ANSWERED, "B", 1);
    await answer(ANA, Q_NEVER_SEEN, "A", 1);
    await answer(BEN, Q_NEVER_SEEN, "B", 1);
    const [theirs] = await rows(ANA, "select * from public.my_topic_progress($1, $2)", [TEAM_1, DIVISION]);
    const [shown] = await call(COACH, "coach_student_topics", TEAM_1, ANA);
    assert.equal(shown.percent, theirs.percent);
    assert.deepEqual(shown, {
      topic_id: TOPIC, topic_name: "Made-up shared topic", answered: 2, correct: 1, percent: 50,
      recent_tries: 1, recent_right: 0, before_tries: 1, before_right: 0,
    });
    assert.deepEqual(await call(COACH, "coach_student", TEAM_1, ANA), [{
      display_name: "Ana", division_id: DIVISION, division_name: "Made-up Division", practiced: false,
    }]);
  });

  test("mock scores are only handed-in mock tests, oldest first", async () => {
    await answer(ANA, Q_ANSWERED, "B", 1, "mock");
    await answer(ANA, Q_NEVER_SEEN, "A", 9, "mock");
    await answer(ANA, Q_ANSWERED, "B", 2, "topic");
    await answer(ANA, Q_ANSWERED, "B", 2);
    await answer(BEN, Q_ANSWERED, "B", 2, "mock");
    assert.deepEqual((await call(COACH, "coach_student_mocks", TEAM_1, ANA)).map((m) => [m.score, m.best]),
      [[0, 5], [5, 5]]);
  });
});

describe("daily problem", () => {
  const today = async (who, team = TEAM_1) =>
    (await rows(who, "select * from public.my_daily_problem($1)", [team]))[0];
  const answer = (who, question, letter = "B", team = TEAM_1) =>
    as(who, "select public.answer_daily_problem($1, $2, $3)", [team, question, letter]);
  const setDivision = (who, division = DIVISION) =>
    as(OWNER, "update public.profiles set division_id = $2 where id = $1", [who, division]);
  const ledger = (who) => rows(OWNER,
    "select amount, reason from public.points_ledger where user_id = $1 and attempt_id is not null", [who]);
  /** A whole test runs at one frozen moment, so this moves everything saved back a day. */
  async function nextDay() {
    await as(OWNER, "update public.daily_questions set question_date = question_date - 1000");
    await as(OWNER, "update public.daily_questions set question_date = question_date + 999");
    await as(OWNER, "update public.attempts set daily_date = daily_date - 1 where daily_date is not null");
    await as(OWNER, "delete from public.daily_activity");
  }
  const unverify = (question) =>
    as(OWNER, "update public.questions set verified = false where id = $1", [question]);
  let added;

  beforeEach(async () => {
    for (const who of [ANA, BEN, COACH, ADMIN, ZOE]) await setDivision(who);
    await as(OWNER, "update public.questions set verified = false");
    added = await addQuestions(30);
  });

  test("everyone in a division gets the same verified question, all day", async () => {
    const mine = await today(BEN);
    assert.ok(added.includes(mine.question_id));
    assert.deepEqual([mine.attempt_id, mine.is_correct], [null, null]);
    for (const who of [ADMIN, COACH, BEN]) assert.equal((await today(who)).question_id, mine.question_id);
  });

  test("a division needs 30 verified questions to start", async () => {
    await unverify(added[0]);
    assert.equal(await today(BEN), undefined);
    await assert.rejects(answer(BEN, added[1]), /daily_problem_changed/);
    await as(OWNER, "update public.questions set verified = true where id = $1", [added[0]]);
    assert.ok(await today(BEN));
    await setDivision(BEN, null);
    assert.equal(await today(BEN), undefined, "no division picked yet");
    assert.equal(await today(ZOE, TEAM_2), undefined, "another team's questions don't count");
  });

  test("no question comes back until they've all had a turn", async () => {
    const seen = [];
    for (let day = 0; day < 30; day++) {
      seen.push((await today(BEN)).question_id);
      await nextDay();
    }
    assert.deepEqual([...seen].sort(), [...added].sort());
    assert.ok(added.includes((await today(BEN)).question_id), "then it starts over");
  });

  test("a right answer pays 5, marks the day and shows as done", async () => {
    const { question_id } = await today(BEN);
    await answer(BEN, question_id);
    assert.deepEqual(await ledger(BEN), [{ amount: 5, reason: "Daily problem" }]);
    const done = await today(BEN);
    assert.deepEqual([done.question_id, done.is_correct], [question_id, true]);
    const row = await attemptRow(done.attempt_id);
    assert.deepEqual([row.status, row.mode, row.score, row.deadline_at], ["submitted", "free_practice", 5, null]);
    const [{ practiced_today }] = await rows(BEN, "select * from public.my_progress($1)", [TEAM_1]);
    assert.equal(practiced_today, true);
    assert.equal((await today(ADMIN)).attempt_id, null, "nobody else's changed");
  });

  test("a wrong answer pays nothing, but keeps the streak", async () => {
    await answer(BEN, (await today(BEN)).question_id, "A");
    assert.deepEqual(await ledger(BEN), []);
    assert.equal((await today(BEN)).is_correct, false);
    const [{ practiced_today }] = await rows(BEN, "select * from public.my_progress($1)", [TEAM_1]);
    assert.equal(practiced_today, true);
  });

  test("there's one try, even after switching divisions", async () => {
    const { question_id } = await today(BEN);
    await answer(BEN, question_id, "A");
    await answer(BEN, question_id, "B");
    assert.equal((await today(BEN)).is_correct, false);
    await as(OWNER, "insert into public.divisions (id, name) values ($1, 'Another division')", [id("d2")]);
    const others = await addQuestions(30);
    await as(OWNER, "update public.questions set division_id = $1 where id = any($2::uuid[])", [id("d2"), others]);
    await setDivision(BEN, id("d2"));
    await setDivision(ADMIN, id("d2"));
    assert.equal((await today(BEN)).question_id, question_id, "still shows the one they did");
    const theirs = (await today(ADMIN)).question_id;
    assert.ok(others.includes(theirs), "each division has its own");
    await answer(BEN, theirs);
    assert.deepEqual(await ledger(BEN), []);
  });

  test("it's gone the next day, and a late answer doesn't count", async () => {
    const old = (await today(BEN)).question_id;
    await answer(ADMIN, old);
    await nextDay();
    const fresh = await today(ADMIN);
    assert.notEqual(fresh.question_id, old);
    assert.equal(fresh.attempt_id, null, "they can do the new one");
    await assert.rejects(answer(BEN, old), /daily_problem_changed/);
    assert.deepEqual(await ledger(BEN), []);
    await answer(ADMIN, fresh.question_id);
    assert.equal((await ledger(ADMIN)).length, 2);
  });

  test("an unverified or deleted question gets replaced for whoever hasn't answered", async () => {
    const first = (await today(BEN)).question_id;
    await answer(BEN, first);
    await unverify(first); // 29 left, which is fine once the day has started
    const second = (await today(ADMIN)).question_id;
    assert.notEqual(second, first);
    assert.equal((await today(COACH)).question_id, second);
    assert.equal((await today(BEN)).question_id, first, "keeps the one they did");
    await assert.rejects(answer(ADMIN, first), /daily_problem_changed/);
    assert.equal(await changed(COACH, "delete from public.questions where id = $1", [second]), 1);
    await as(OWNER, "insert into public.daily_questions values ($1, $2, '2026-01-01', $3)", [TEAM_1, DIVISION, first]);
    assert.equal(await today(ADMIN), undefined, "28 left, and today has to start over");
  });

  test("it pays even if they already got it right in practice, and practice doesn't pay again", async () => {
    const { question_id } = await today(BEN);
    const PRACTICE = "00000000-0000-4000-8000-000000000203";
    const practiceIt = async (who) => {
      await as(OWNER, "update public.questions set verified = (id = $1)", [question_id]);
      const [{ id: set }] = await rows(who, "select public.start_practice($1, $2, $3::jsonb) as id",
        [TEAM_1, PRACTICE, JSON.stringify({ division_id: DIVISION })]);
      await as(who, "select public.check_answer($1, 1, 'B')", [set]);
      await as(OWNER, "update public.questions set verified = true where id = any($1::uuid[])", [added]);
    };
    await practiceIt(BEN);
    await answer(BEN, question_id);
    assert.deepEqual((await ledger(BEN)).map((l) => l.reason).sort(), ["Daily problem", "Practice question"]);
    await answer(ADMIN, question_id);
    await practiceIt(ADMIN);
    assert.deepEqual(await ledger(ADMIN), [{ amount: 5, reason: "Daily problem" }]);
  });

  test("an open practice set isn't touched", async () => {
    const [{ id: open }] = await rows(BEN, "select public.start_practice($1, $2, $3::jsonb) as id",
      [TEAM_1, "00000000-0000-4000-8000-000000000203", JSON.stringify({ division_id: DIVISION })]);
    await answer(BEN, (await today(BEN)).question_id);
    assert.equal((await attemptRow(open)).status, "in_progress");
    assert.equal((await responses(open)).length, 10);
  });

  test("the answer stays locked until they've answered, and during a test", async () => {
    const { question_id } = await today(BEN);
    const key = () => list(BEN, "select correct_choice from public.question_answers where question_id = $1", [question_id]);
    assert.deepEqual(await key(), []);
    await addFormat(3);
    const exam = await start(BEN);
    await assert.rejects(answer(BEN, question_id), /test_in_progress/);
    assert.deepEqual(await key(), []);
    await submit(BEN, exam);
    await answer(BEN, question_id);
    assert.deepEqual(await key(), ["B"]);
  });

  test("bad answers are refused without using up the try", async () => {
    const { question_id } = await today(BEN);
    for (const bad of [null, "F", "b", ""]) {
      await assert.rejects(answer(BEN, question_id, bad), /invalid_answer/);
    }
    const other = added.find((q) => q !== question_id);
    for (const bad of [null, other, Q_TEAM_2]) {
      await assert.rejects(answer(BEN, bad), /daily_problem_changed/);
    }
    assert.equal((await today(BEN)).attempt_id, null);
  });

  test("only current members get in, and nobody can touch the table", async () => {
    const { question_id } = await today(BEN);
    for (const who of [ZOE, NEWBIE]) {
      await assert.rejects(today(who), /not_on_team/);
      await assert.rejects(answer(who, question_id), /not_on_team/);
    }
    await assert.rejects(today(BEN, null), /not_on_team/);
    await assert.rejects(today("anon"), /permission denied/);
    await assert.rejects(answer("anon", question_id), /permission denied/);
    for (const who of [BEN, COACH, ADMIN, "anon"]) {
      await assert.rejects(as(who, "select * from public.daily_questions"), /permission denied/);
      await assert.rejects(as(who, "delete from public.daily_questions"), /permission denied/);
      await assert.rejects(as(who, "select private.daily_question($1, $2)", [TEAM_1, DIVISION]), /permission denied/);
    }
    await as(OWNER, "update public.team_memberships set removed_at = now() where user_id = $1", [BEN]);
    await assert.rejects(today(BEN), /not_on_team/);
    await assert.rejects(answer(BEN, question_id), /not_on_team/);
  });
});

describe("daily problem counts", () => {
  const count = async (who, team = TEAM_1) =>
    (await rows(who, "select * from public.my_daily_count($1)", [team]))[0];
  const solved = async (who, thisWeek = false) => Object.fromEntries(
    (await rows(who, "select * from public.get_leaderboard($1, $2)", [TEAM_1, thisWeek]))
      .map((r) => [r.display_name, r.daily_solved]));
  /** Someone's daily problem, this many days after this week's Monday (team time). */
  const did = async (who, day, gotIt, question = Q_ANSWERED, team = TEAM_1) => {
    const [{ id: attempt }] = await rows(OWNER, `insert into public.attempts
      (user_id, team_id, mode, scoring, status, submitted_at, daily_date)
      values ($1, $2, 'free_practice', '{}', 'submitted', now(),
        date_trunc('week', now() at time zone 'America/New_York')::date + $3::int) returning id`, [who, team, day]);
    await as(OWNER, `insert into public.responses
      (attempt_id, question_id, position, answer, is_correct, points, graded_at)
      values ($1, $2, 1, 'B', $3, 0, now())`, [attempt, question, gotIt]);
  };
  const none = [null, null, null, null, null, null, null];

  test("it starts at nothing", async () => {
    assert.deepEqual(await count(BEN), { solved: 0, week: none });
    assert.deepEqual(await solved(BEN), { Ana: 0, Ben: 0, Admin: 0 });
  });

  test("this week shows each day, and the total counts every right one", async () => {
    await longSeason();
    await did(BEN, 0, true); // Monday
    await did(BEN, 1, false);
    await did(BEN, 6, true); // Sunday
    await did(BEN, -1, true); // last Sunday
    await did(BEN, -30, true);
    await did(BEN, -31, false);
    assert.deepEqual(await count(BEN), { solved: 4, week: [true, false, null, null, null, null, true] });
    assert.deepEqual(await solved(ANA), { Ana: 0, Ben: 4, Admin: 0 });
    assert.deepEqual(await solved(ANA, true), { Ana: 0, Ben: 2, Admin: 0 });
  });

  test("ordinary practice doesn't count, and neither does another team", async () => {
    await as(OWNER, `insert into public.responses
      (attempt_id, question_id, position, answer, is_correct, points, graded_at)
      values ($1, $2, 2, 'B', true, 5, now())`, [ATTEMPT_BEN, Q_ANSWERED]);
    await as(OWNER, "insert into public.team_memberships (team_id, user_id, role) values ($1, $2, 'student')", [TEAM_2, BEN]);
    await did(BEN, 0, true, Q_TEAM_2, TEAM_2);
    assert.equal((await count(BEN, TEAM_2)).solved, 1);
    assert.deepEqual(await count(BEN), { solved: 0, week: none });
    assert.deepEqual(await solved(BEN), { Ana: 0, Ben: 0, Admin: 0 });
  });

  test("the days are only your own, and only for members", async () => {
    await did(BEN, 0, false);
    for (const who of [ANA, COACH, ADMIN]) assert.deepEqual(await count(who), { solved: 0, week: none });
    // Teammates never find out that he missed one.
    const ben = (await rows(ANA, "select * from public.get_leaderboard($1, false)", [TEAM_1]))
      .find((r) => r.display_name === "Ben");
    assert.equal(ben.daily_solved, 0);
    for (const who of [ZOE, NEWBIE]) await assert.rejects(count(who), /not_on_team/);
    await assert.rejects(count(BEN, null), /not_on_team/);
    await assert.rejects(count("anon"), DENIED);
    await as(OWNER, "update public.team_memberships set removed_at = now() where user_id = $1", [BEN]);
    await assert.rejects(count(BEN), /not_on_team/);
  });
});

describe("saved questions", () => {
  const keep = (who, question) =>
    as(who, "insert into public.saved_questions (question_id) values ($1)", [question]);
  const saved = (who) => list(who, "select question_id from public.saved_questions");
  const folder = async (who, name) =>
    (await rows(who, "insert into public.saved_folders (name) values ($1) returning id", [name]))[0].id;
  const file = (who, folderId, question) => as(who,
    "insert into public.saved_question_folders (folder_id, question_id) values ($1, $2)", [folderId, question]);
  const filed = (who) => rows(who,
    "select folder_id, question_id from public.saved_question_folders order by folder_id, question_id");
  /** Marks questions as answered, so they can be saved. */
  const answered = async (who, questions) => {
    const [{ id: attempt }] = await rows(OWNER, `insert into public.attempts
      (user_id, team_id, mode, scoring, status, submitted_at)
      values ($1, $2, 'free_practice', '{}', 'submitted', now()) returning id`, [who, TEAM_1]);
    await as(OWNER, `insert into public.responses
      (attempt_id, question_id, position, answer, is_correct, points, graded_at)
      select $1, q, n, 'B', true, 5, now() from unnest($2::uuid[]) with ordinality v(q, n)`, [attempt, questions]);
  };

  test("you can save a question once you've been graded on it, and unsave it", async () => {
    await keep(ANA, Q_ANSWERED);
    assert.deepEqual(await saved(ANA), [Q_ANSWERED]);
    await assert.rejects(keep(ANA, Q_ANSWERED), /duplicate key/);
    for (const question of [Q_IN_PROGRESS, Q_NEVER_SEEN, Q_UNVERIFIED, Q_TEAM_2, id("999")]) {
      await assert.rejects(keep(ANA, question), DENIED);
    }
    assert.equal(await changed(ANA, "delete from public.saved_questions"), 1);
    assert.deepEqual(await saved(ANA), []);
  });

  test("a coach can't save a question just because a student answered it", async () => {
    for (const who of [COACH, ADMIN]) await assert.rejects(keep(who, Q_ANSWERED), DENIED);
  });

  test("everything is private, even from coaches and admins", async () => {
    await keep(ANA, Q_ANSWERED);
    const mine = await folder(ANA, "Tricky concepts");
    await file(ANA, mine, Q_ANSWERED);
    for (const who of [BEN, COACH, ADMIN, ZOE, NEWBIE]) {
      for (const table of ["saved_questions", "saved_folders", "saved_question_folders"]) {
        assert.deepEqual(await rows(who, `select * from public.${table}`), []);
        assert.equal(await changed(who, `delete from public.${table}`), 0);
      }
      assert.equal(await changed(who, "update public.saved_folders set name = 'Mine now'"), 0);
    }
    for (const table of ["saved_questions", "saved_folders", "saved_question_folders"]) {
      await assert.rejects(as("anon", `select * from public.${table}`), /permission denied/);
    }
  });

  test("nobody can save or file anything as someone else", async () => {
    await keep(ANA, Q_ANSWERED);
    await keep(BEN, Q_NEVER_SEEN);
    const anas = await folder(ANA, "Mine");
    await assert.rejects(file(BEN, anas, Q_NEVER_SEEN), /foreign key/);
    for (const sql of [
      `insert into public.saved_questions (user_id, question_id) values ('${ANA}', '${Q_NEVER_SEEN}')`,
      `insert into public.saved_folders (user_id, name) values ('${ANA}', 'x')`,
      `insert into public.saved_question_folders (user_id, folder_id, question_id)
        values ('${ANA}', '${anas}', '${Q_ANSWERED}')`,
      `update public.saved_folders set user_id = '${BEN}'`,
    ]) await assert.rejects(as(BEN, sql), /permission denied/);
  });

  test("a question can be in several folders, but only if it's saved", async () => {
    const [one, two] = [await folder(ANA, "Ones to review"), await folder(ANA, "Tricky concepts")];
    await assert.rejects(file(ANA, one, Q_ANSWERED), /foreign key/);
    await keep(ANA, Q_ANSWERED);
    await file(ANA, one, Q_ANSWERED);
    await file(ANA, two, Q_ANSWERED);
    assert.equal((await filed(ANA)).length, 2);
    await as(ANA, "delete from public.saved_folders where id = $1", [one]);
    assert.deepEqual(await saved(ANA), [Q_ANSWERED], "deleting a folder keeps its questions");
    assert.deepEqual(await filed(ANA), [{ folder_id: two, question_id: Q_ANSWERED }]);
    await as(ANA, "delete from public.saved_questions");
    assert.deepEqual(await filed(ANA), [], "unsaving takes it out of its folders");
  });

  test("folder names are 1 to 40 characters, and one of each per person", async () => {
    await folder(ANA, "x".repeat(40));
    for (const bad of ["", " ", " spaces ", "x".repeat(41)]) {
      await assert.rejects(folder(ANA, bad), /check constraint/);
    }
    await folder(ANA, "Tricky");
    await assert.rejects(folder(ANA, "tricky"), /one_folder_per_name/);
    await folder(BEN, "Tricky");
    assert.equal(await changed(ANA, "update public.saved_folders set name = 'Hard' where name = 'Tricky'"), 1);
  });

  test("30 folders at most", async () => {
    for (let n = 1; n <= 30; n++) await folder(ANA, `Folder ${n}`);
    await assert.rejects(folder(ANA, "One more"), /too_many_folders/);
    await folder(BEN, "Someone else's");
    await as(ANA, "delete from public.saved_folders where name = 'Folder 1'");
    await folder(ANA, "One more");
  });

  test("deleting a question removes it from saved lists", async () => {
    const [only] = await addQuestions(1);
    await as(OWNER, "insert into public.saved_questions (user_id, question_id) values ($1, $2)", [ANA, only]);
    assert.equal(await changed(COACH, "delete from public.questions where id = $1", [only]), 1);
    assert.deepEqual(await saved(ANA), []);
  });

  describe("practice", () => {
    const practice = async (who, filters, { count = 100, endless = false } = {}) => {
      const [{ id: set }] = await rows(who, "select public.start_practice($1, $2, $3::jsonb, $4, $5) as id",
        [TEAM_1, "00000000-0000-4000-8000-000000000203",
          JSON.stringify({ division_id: DIVISION, ...filters }), count, endless]);
      return set;
    };
    const picks = async (...args) =>
      (await responses(await practice(...args))).map((r) => r.question_id).sort();
    let q, review, tricky;

    // Saved: 0 in "review", 1 in both, 2 in "tricky", 3 in neither. 4 and 5 aren't saved.
    beforeEach(async () => {
      q = await addQuestions(6);
      await answered(BEN, q);
      for (const question of q.slice(0, 4)) await keep(BEN, question);
      [review, tricky] = [await folder(BEN, "Review"), await folder(BEN, "Tricky")];
      await file(BEN, review, q[0]);
      await file(BEN, review, q[1]);
      await file(BEN, tricky, q[1]);
      await file(BEN, tricky, q[2]);
    });
    const some = (...numbers) => numbers.map((n) => q[n]).sort();

    test("only saved ones, from every folder or the ones picked, never twice", async () => {
      assert.deepEqual(await picks(BEN, { only_saved: true }), some(0, 1, 2, 3));
      assert.deepEqual(await picks(BEN, { only_saved: true, saved_in: null }), some(0, 1, 2, 3));
      assert.deepEqual(await picks(BEN, { only_saved: true, saved_in: [review] }), some(0, 1));
      assert.deepEqual(await picks(BEN, { only_saved: true, saved_in: [review, tricky] }), some(0, 1, 2));
      assert.deepEqual(await picks(BEN, { only_saved: true, saved_in: ["none"] }), some(3));
      assert.deepEqual(await picks(BEN, { only_saved: true, saved_in: ["none", tricky] }), some(1, 2, 3));
      assert.equal((await picks(BEN, { only_saved: false, saved_in: [review] })).length, 9, "off means every question");
    });

    test("no folders picked, or none of your own, finds nothing", async () => {
      for (const saved_in of [[], [id("999")]]) {
        await assert.rejects(practice(BEN, { only_saved: true, saved_in }), /no_questions/);
      }
      await assert.rejects(practice(ADMIN, { only_saved: true }), /no_questions/);
      await assert.rejects(practice(ADMIN, { only_saved: true, saved_in: [review] }), /no_questions/);
    });

    test("works together with the other filters, and skips unverified ones", async () => {
      await as(OWNER, "update public.responses set is_correct = false, points = 0 where question_id = $1", [q[2]]);
      assert.deepEqual(await picks(BEN, { only_saved: true, only_missed: true }), some(2));
      await as(OWNER, "update public.questions set verified = false where id = $1", [q[0]]);
      assert.deepEqual(await picks(BEN, { only_saved: true }), some(1, 2, 3));
    });

    test("an unlimited set keeps to the folders picked, then ends", async () => {
      const set = await practice(BEN, { only_saved: true, saved_in: [review] }, { count: null, endless: true });
      await as(BEN, "select public.check_answer($1, 1, 'B')", [set]);
      await as(BEN, "select public.check_answer($1, 2, 'B')", [set]);
      assert.deepEqual((await responses(set)).map((r) => r.question_id).sort(), some(0, 1));
      assert.equal((await attemptRow(set)).status, "submitted");
    });
  });
});

describe("weak-topic practice", () => {
  const topicRows = (who) =>
    rows(who, "select * from public.my_topic_progress($1, $2)", [TEAM_1, DIVISION]);
  const progress = async (who) => Object.fromEntries((await topicRows(who)).map((t) => [t.topic_name, t]));
  /** The weak topics' names, weakest first. */
  const weak = async (who) => (await topicRows(who)).filter((t) => t.weak_rank)
    .sort((a, b) => a.weak_rank - b.weak_rank).map((t) => t.topic_name);
  let next = 0;
  let topicOf; // question id → topic name

  /** Adds a topic with this many questions. Returns their ids. */
  async function topic(name, count) {
    const topicId = id(`7e${++next}`);
    await as(OWNER, "insert into public.topics (id, team_id, name) values ($1, null, $2)", [topicId, name]);
    const added = await addQuestions(count);
    await as(OWNER, "insert into public.question_topics select unnest($1::uuid[]), $2", [added, topicId]);
    for (const question of added) topicOf[question] = name;
    return added;
  }
  /** Adds graded practice answers, in order: "110" is right, right, wrong. */
  async function answered(who, questions, marks, { day = 1 } = {}) {
    const attempt = id(`fe${++next}`);
    const at = `2027-01-0${day} 10:00:00+00`;
    await as(OWNER, `insert into public.attempts
      (id, user_id, team_id, mode, scoring, status, submitted_at, started_at)
      values ($1, $2, '${TEAM_1}', 'free_practice', '{}', 'submitted', $3, $3)`, [attempt, who, at]);
    await as(OWNER, `insert into public.responses
      (attempt_id, question_id, position, answer, is_correct, points, graded_at)
      select $1, q, n, 'A', substr($3, n::integer, 1) = '1', 0, $4
      from unnest($2::uuid[]) with ordinality as list(q, n) where n <= length($3)`,
    [attempt, questions, marks, at]);
  }
  const practice = async (who, { count = 10, endless = false, easyFirst = false, ...filters } = {}) =>
    (await rows(who, "select public.start_practice($1, $2, $3::jsonb, $4, $5, $6) as id",
      [TEAM_1, "00000000-0000-4000-8000-000000000203",
        JSON.stringify({ division_id: DIVISION, weak_topics: true, ...filters }), count, endless, easyFirst]))[0].id;
  const questions = async (set) => (await responses(set)).map((r) => r.question_id);
  /** How many of the set's questions came from each topic. */
  async function mix(set) {
    const counts = {};
    for (const question of await questions(set)) {
      counts[topicOf[question]] = (counts[topicOf[question]] ?? 0) + 1;
    }
    return counts;
  }
  const others = (counts, ...names) =>
    Object.entries(counts).reduce((sum, [name, n]) => sum + (names.includes(name) ? 0 : n), 0);

  beforeEach(async () => {
    topicOf = {};
    await as(OWNER, "delete from public.attempts");
    await as(OWNER, "update public.questions set verified = false");
  });

  describe("what counts as weak", () => {
    test("the percent is the average of all time and the last 20", async () => {
      const q = await topic("Limits", 60);
      await answered(ANA, q, "10".repeat(20)); // 20 of 40
      let row = (await progress(ANA)).Limits;
      assert.deepEqual([row.answered, row.correct, row.recent_answered, row.recent_correct, row.percent],
        [40, 20, 20, 10, 50]);
      await answered(ANA, q.slice(40), "1".repeat(18) + "00", { day: 2 });
      row = (await progress(ANA)).Limits;
      // 38 of 60 is 63.3%, and 18 of 20 is 90%.
      assert.deepEqual([row.answered, row.correct, row.recent_answered, row.recent_correct, row.percent],
        [60, 38, 20, 18, 77]);
    });

    test("redoing an old question moves it into the last 20", async () => {
      const q = await topic("Limits", 21);
      await answered(ANA, q, "0" + "1".repeat(20));
      assert.equal((await progress(ANA)).Limits.recent_correct, 20);
      await answered(ANA, q.slice(0, 1), "0", { day: 2 });
      const row = (await progress(ANA)).Limits;
      assert.deepEqual([row.answered, row.recent_answered, row.recent_correct], [21, 20, 19]);
    });

    test("it needs 5 answers and has to be under 80%", async () => {
      await answered(ANA, await topic("Four misses", 6), "0000");
      await answered(ANA, await topic("Exactly 80", 6), "11110");
      await answered(ANA, await topic("Under 80", 6), "11100");
      await topic("Never tried", 6);
      assert.deepEqual(await weak(ANA), ["Under 80"]);
      const all = await progress(ANA);
      assert.deepEqual([all["Exactly 80"].percent, all["Never tried"].percent], [80, null]);
    });

    test("only the 3 weakest, weakest first, and more answers wins a tie", async () => {
      await answered(ANA, await topic("A 60", 10), "11100");
      await answered(ANA, await topic("B 40", 10), "11000");
      await answered(ANA, await topic("C 40, more", 10), "1111000000");
      await answered(ANA, await topic("D 20", 10), "10000");
      assert.deepEqual(await weak(ANA), ["D 20", "C 40, more", "B 40"]);
      assert.deepEqual(await weak(BEN), [], "nobody else's");
      assert.deepEqual(await weak(COACH), []);
    });
  });

  describe("picking questions", () => {
    /** 3 weak topics for Ana (0%, 20%, 40%), 1 strong one, and 6 she hasn't tried. */
    async function setUp({ size = 30 } = {}) {
      await answered(ANA, await topic("Weakest", size), "00000");
      await answered(ANA, await topic("Weaker", size), "10000");
      await answered(ANA, await topic("Weak", size), "11000");
      await answered(ANA, await topic("Strong", size), "11111");
      for (let i = 1; i <= 6; i++) await topic(`New ${i}`, size);
      assert.deepEqual(await weak(ANA), ["Weakest", "Weaker", "Weak"]);
    }

    test("7 of 10 come from weak topics, the weakest gets the extra, and nothing repeats", async () => {
      await setUp();
      const had = await list(OWNER, "select question_id from public.responses");
      for (let i = 0; i < 5; i++) {
        const set = await practice(ANA);
        const counts = await mix(set);
        assert.deepEqual([counts.Weakest, counts.Weaker, counts.Weak], [3, 2, 2]);
        const picked = await questions(set);
        assert.equal(new Set(picked).size, 10);
        assert.ok(picked.every((question) => !had.includes(question)), "new ones first");
        // The other 3 come from 3 different topics.
        assert.equal(Object.keys(counts).length, 6);
        await as(OWNER, "delete from public.attempts where id = $1", [set]);
      }
    });

    test("other lengths keep to about 7 in 10", async () => {
      await setUp();
      for (const [count, least, most] of [[5, 3, 4], [20, 14, 14], [30, 21, 21]]) {
        const fromWeak = count - others(await mix(await practice(ANA, { count })), "Weakest", "Weaker", "Weak");
        assert.ok(fromWeak >= least && fromWeak <= most, `${fromWeak} of ${count}`);
        await as(OWNER, "delete from public.attempts where status = 'in_progress'");
      }
    });

    test("the rest lean toward topics with under 5 answers", async () => {
      await answered(ANA, await topic("Weak", 30), "00000");
      for (let i = 1; i <= 4; i++) await answered(ANA, await topic(`Known ${i}`, 30), "11111");
      for (let i = 1; i <= 4; i++) await topic(`New ${i}`, 30);
      let fromNew = 0;
      for (let i = 0; i < 40; i++) {
        const set = await practice(ANA);
        const counts = await mix(set);
        assert.equal(counts.Weak, 7);
        fromNew += others(counts, "Weak", "Known 1", "Known 2", "Known 3", "Known 4");
        await as(OWNER, "delete from public.attempts where id = $1", [set]);
      }
      // 120 picks. No leaning would give about 60.
      assert.ok(fromNew > 68 && fromNew < 115, `${fromNew} of 120`);
    });

    test("when weak topics run out, others fill in, and the other way around", async () => {
      await answered(ANA, await topic("Weak", 6), "00000");
      await topic("New", 30);
      assert.deepEqual(await mix(await practice(ANA)), { Weak: 6, New: 4 });
      await as(OWNER, "update public.questions set verified = false where id = any($1::uuid[])",
        [Object.keys(topicOf).filter((q) => topicOf[q] === "New")]);
      await as(OWNER, "delete from public.attempts where status = 'in_progress'");
      assert.deepEqual(await mix(await practice(ANA)), { Weak: 6 });
    });

    test("with nothing weak yet it spreads out over the topics", async () => {
      for (let i = 1; i <= 10; i++) await topic(`New ${i}`, 12);
      const counts = await mix(await practice(BEN));
      assert.equal(Object.keys(counts).length, 10, "one from each");
    });

    test("it works with questions that have two topics or none", async () => {
      const both = await topic("Weak", 8);
      await answered(ANA, both, "00000");
      const other = await topic("Other", 8);
      const [{ id: weakId }] = await rows(OWNER, "select id from public.topics where name = 'Weak'");
      await as(OWNER, "insert into public.question_topics select unnest($1::uuid[]), $2", [other.slice(0, 4), weakId]);
      await addQuestions(4);
      const picked = await questions(await practice(ANA, { count: 100 }));
      assert.deepEqual([picked.length, new Set(picked).size], [20, 20]);
    });

    test("it goes with the other filters, and never picks unverified or another team's", async () => {
      await setUp({ size: 8 });
      const missed = await questions(await practice(ANA, { only_missed: true, count: 100 }));
      assert.equal(missed.length, 12);
      assert.ok(missed.every((q) => topicOf[q].startsWith("Weak")));
      await as(OWNER, "update public.questions set verified = false where id = any($1::uuid[])", [missed]);
      const rest = await questions(await practice(ANA, { count: 100 }));
      assert.equal(rest.length, 80 - 12);
      assert.ok(!rest.some((q) => missed.includes(q) || q === Q_TEAM_2));
    });

    test("easy to hard still orders the set", async () => {
      await setUp();
      await as(OWNER, `update public.questions set source_detail = '#' || (1 + floor(random() * 30))::integer
        where verified`);
      const set = await practice(ANA, { easyFirst: true });
      const numbers = (await rows(OWNER, `select private.question_number(q.source_detail) as n
        from public.responses r join public.questions q on q.id = r.question_id
        where r.attempt_id = $1 order by r.position`, [set])).map((r) => r.n);
      assert.ok(numbers.every((n) => n !== null));
      assert.deepEqual(numbers, [...numbers].sort((a, b) => a - b));
    });

    test("an unlimited set takes turns, about 7 in 10 from weak topics", async () => {
      await setUp();
      const set = await practice(ANA, { count: null, endless: true });
      // Half right keeps all three weak.
      for (let n = 1; n < 60; n++) {
        const [{ question_id }] = await rows(OWNER,
          "select question_id from public.responses where attempt_id = $1 and position = $2", [set, n]);
        const right = !topicOf[question_id].startsWith("Weak") || n % 2 === 0;
        await as(ANA, "select public.check_answer($1, $2, $3)", [set, n, right ? "B" : "A"]);
      }
      const counts = await mix(set);
      const parts = [counts.Weakest, counts.Weaker, counts.Weak];
      const fromWeak = parts.reduce((a, b) => a + b);
      assert.ok(fromWeak >= 28 && fromWeak <= 55, `${fromWeak} of 60`);
      assert.ok(Math.min(...parts) >= 7, `shared out: ${parts}`);
    });

    test("an unlimited set notices when a topic stops being weak", async () => {
      await answered(ANA, await topic("Weak", 60), "00000");
      await topic("Other", 60);
      const set = await practice(ANA, { count: null, endless: true });
      let n = 1;
      while ((await weak(ANA)).includes("Weak") && n < 60) {
        await as(ANA, "select public.check_answer($1, $2, 'B')", [set, n++]);
      }
      assert.ok(n < 60, "it got off the list");
      const { answered: total, correct } = (await progress(ANA)).Weak;
      assert.ok(total >= 20 && total - correct === 5, `${correct} of ${total}`);
    });

    test("nobody can call the picking functions directly", async () => {
      for (const who of [ANA, COACH, "anon"]) {
        for (const call of ["practice_matches(null, '{}')", "pick_weak_topics(null, '{}', 1, 0)"]) {
          await assert.rejects(as(who, `select * from private.${call}`), /permission denied/);
        }
      }
    });
  });
});

describe("solo ciphering", () => {
  const CIPHERING = "00000000-0000-4000-8000-000000000204";
  let added;
  const begin = async (who, { team = TEAM_1, format = CIPHERING, division = DIVISION } = {}) =>
    (await rows(who, "select public.start_ciphering($1, $2, $3) as id", [team, format, division]))[0].id;
  const open = (who, round, position) => as(who, "select public.open_ciphering($1, $2)", [round, position]);
  const answer = (who, round, position, text, key = keyFor(text)) =>
    as(who, "select public.answer_ciphering($1, $2, $3, $4)", [round, position, text, JSON.stringify(key)]);
  const check = async (who, round) =>
    (await rows(who, "select public.check_ciphering($1) as ms", [round]))[0].ms;
  const stop = (who, round) => as(who, "select public.stop_ciphering($1)", [round]);
  /** Pretends the open question has been open this long. */
  const secondsIn = (round, seconds) => as(OWNER, `update public.ciphering_rounds
    set question_started_at = now() - make_interval(secs => $2) where attempt_id = $1`, [round, seconds]);
  const points = async (round) => (await responses(round)).map((r) => r.points);
  const paid = (round) => rows(OWNER,
    "select amount, reason from public.points_ledger where attempt_id = $1 order by amount desc", [round]);
  const unlocked = (who) => list(who, "select question_id from public.question_answers");

  // Ten typed questions. The answer to every one is 7.
  beforeEach(async () => {
    await as(OWNER, "delete from public.attempts");
    added = await addTyped(Array(10).fill("7"));
  });

  test("a full round: 12, 8 or 4 by the minute, 0 if wrong, and the round ends itself", async () => {
    const total = async () =>
      (await rows(BEN, "select * from public.get_leaderboard($1, false)", [TEAM_1])).find((r) => r.is_me).points;
    const before = await total();
    const round = await begin(BEN);
    assert.deepEqual(await responses(round), [], "no questions until they're ready");
    const plays = [[5, "7", 12], [70, "7", 8], [130, "7", 4], [5, "6", 0], [175, "6", 0],
      [59, "7", 12], [119, "7", 8], [179, "7", 4], [1, "7", 12], [30, "7", 12]];
    for (const [i, [seconds, text]] of plays.entries()) {
      assert.equal((await attemptRow(round)).status, "in_progress");
      await open(BEN, round, i + 1);
      await secondsIn(round, seconds);
      await answer(BEN, round, i + 1, text);
    }
    assert.deepEqual(await points(round), plays.map(([, , worth]) => worth));
    assert.deepEqual((await responses(round)).map((r) => r.question_id).sort(), added.sort(), "each one once");
    const row = await attemptRow(round);
    assert.deepEqual([row.status, row.score], ["submitted", 72]);
    assert.equal((await paid(round)).reduce((sum, { amount }) => sum + amount, 0), 72, "paid once");
    assert.equal(await total(), before + 72, "on the same leaderboard");
  });

  test("each minute has 2 extra seconds for slow Wi-Fi, and no more", async () => {
    const round = await begin(BEN);
    const edges = [[0, 12], [60, 12], [62, 12], [62.1, 8], [122, 8], [122.1, 4], [182, 4], [182.1, 0]];
    for (const [i, [seconds]] of edges.entries()) {
      await open(BEN, round, i + 1);
      await secondsIn(round, seconds);
      await answer(BEN, round, i + 1, "7");
    }
    assert.deepEqual(await points(round), edges.map(([, worth]) => worth));
    // The late one counts as no answer, not as a wrong one.
    assert.deepEqual((await responses(round)).at(-1).answer, null);
  });

  test("points and minutes come from the round's own copy of the rules", async () => {
    await addFormat(2, { mode: "ciphering", time_limit_seconds: null, question_time_limit_seconds: 60,
      scoring: { shape: "by_time", points: [9, 3], seconds_each: 30 } });
    const round = await begin(BEN, { format: FORMAT });
    await as(OWNER, "update public.set_templates set scoring = $1 where id = $2",
      [{ shape: "by_time", points: [99, 99], seconds_each: 30 }, FORMAT]);
    for (const [i, seconds] of [10, 40].entries()) {
      await open(BEN, round, i + 1);
      await secondsIn(round, seconds);
      await answer(BEN, round, i + 1, "7");
    }
    assert.deepEqual(await points(round), [9, 3]);
  });

  test("the clock keeps going, whatever the student does", async () => {
    const round = await begin(BEN);
    assert.equal(await check(BEN, round), null, "nothing open yet");
    await open(BEN, round, 1);
    const [first] = await responses(round);
    await secondsIn(round, 100);
    assert.equal(await check(BEN, round), 100_000);
    // Tapping Ready again, or starting over, changes nothing.
    await open(BEN, round, 1);
    await open(BEN, round, 2);
    assert.equal(await begin(BEN), round);
    assert.equal(await check(BEN, round), 100_000);
    assert.deepEqual((await responses(round)).map((r) => r.id), [first.id]);
    for (const sql of ["update public.ciphering_rounds set question_started_at = now()", "delete from public.ciphering_rounds",
      `insert into public.ciphering_rounds (attempt_id, division_id, question_count) values ('${round}', '${DIVISION}', 1)`]) {
      await assert.rejects(as(BEN, sql), DENIED, sql);
    }
  });

  test("a question whose time ran out gets 0 the next time they look", async () => {
    const round = await begin(BEN);
    await open(BEN, round, 1);
    await secondsIn(round, 5000);
    assert.equal(await check(BEN, round), null);
    const [row] = await responses(round);
    assert.deepEqual([row.answer, row.is_correct, row.points], [null, false, 0]);
    assert.deepEqual(await unlocked(BEN), [row.question_id]);
    await answer(BEN, round, 1, "7");
    assert.deepEqual(await points(round), [0], "too late");
    // Ready also settles one that ran out, without opening the next one before they've seen it.
    await open(BEN, round, 2);
    await secondsIn(round, 5000);
    await open(BEN, round, 2);
    assert.deepEqual(await points(round), [0, 0]);
    assert.equal(await check(BEN, round), null);
  });

  test("there's one try, and the right answer stays locked until it's used", async () => {
    const round = await begin(BEN);
    await assert.rejects(answer(BEN, round, 1, "7"), /question_not_found/);
    await open(BEN, round, 1);
    assert.deepEqual(await unlocked(BEN), []);
    for (const [text, key] of [["7", {}], ["7", null], ["", keyFor("7")], [null, null], ["7".repeat(121), keyFor("7")]]) {
      await assert.rejects(answer(BEN, round, 1, text, key), /invalid_answer/);
    }
    await assert.rejects(answer(BEN, round, 2, "7"), /question_not_found/);
    await answer(BEN, round, 1, "6");
    await answer(BEN, round, 1, "7");
    const [row] = await responses(round);
    assert.deepEqual([row.answer, row.points], ["6", 0]);
    assert.deepEqual(await unlocked(BEN), [row.question_id]);
  });

  test("question 0, unverified, multiple choice and other teams' questions are never used", async () => {
    await as(OWNER, "update public.questions set source_detail = '#0' where id = $1", [added[0]]);
    await assert.rejects(begin(BEN), /not_enough_questions/);
    await addTyped(["7"], { number: "#10" });
    const round = await begin(BEN);
    for (let n = 1; n <= 10; n++) {
      await open(BEN, round, n);
      await answer(BEN, round, n, "7");
    }
    assert.ok(!(await responses(round)).some((r) => r.question_id === added[0]));
    await as(OWNER, "update public.questions set verified = false where id = $1", [added[1]]);
    await assert.rejects(begin(BEN), /not_enough_questions/);
    await assert.rejects(begin(ZOE, { team: TEAM_2 }), /not_enough_questions/);
  });

  test("questions they haven't had come first", async () => {
    const had = async (who) => {
      const round = await begin(who);
      for (let n = 1; n <= 10; n++) {
        await open(who, round, n);
        await answer(who, round, n, "6");
      }
      return (await responses(round)).map((r) => r.question_id).sort();
    };
    assert.deepEqual(await had(BEN), added.sort());
    const fresh = await addTyped(Array(10).fill("7"));
    assert.deepEqual(await had(BEN), fresh.sort());
  });

  test("a question only pays the first time they get it right in a season, in practice or ciphering", async () => {
    const practice = (await rows(BEN, "select public.start_practice($1, $2, $3::jsonb, 1) as id",
      [TEAM_1, "00000000-0000-4000-8000-000000000203",
        JSON.stringify({ division_id: DIVISION, question_type: "free_response" })]))[0].id;
    await as(BEN, "select public.check_answer($1, 1, '7', $2)", [practice, JSON.stringify(keyFor("7"))]);
    assert.deepEqual((await paid(practice)).map((p) => p.amount), [5]);
    const play = async () => {
      const round = await begin(BEN);
      for (let n = 1; n <= 10; n++) {
        await open(BEN, round, n);
        await answer(BEN, round, n, "7");
      }
      assert.equal((await attemptRow(round)).score, 120, "the score still counts them all");
      return paid(round);
    };
    assert.deepEqual(await play(), Array(9).fill({ amount: 12, reason: "Ciphering question" }));
    assert.deepEqual(await play(), []);

    await as(OWNER, `update public.responses set graded_at = private.season_start('${TEAM_1}', now()) - interval '1 minute'
      where graded_at is not null`);
    assert.deepEqual(await play(), Array(10).fill({ amount: 12, reason: "Ciphering question" }), "a new season pays again");
  });

  test("stopping early keeps the points so far, and a round with nothing done doesn't count", async () => {
    const empty = await begin(BEN);
    await stop(BEN, empty);
    assert.deepEqual([(await attemptRow(empty)).status, (await attemptRow(empty)).score], ["quit", null]);

    const round = await begin(BEN);
    await open(BEN, round, 1);
    await answer(BEN, round, 1, "7");
    await open(BEN, round, 2);
    await stop(BEN, round); // the open one gets 0
    await stop(BEN, round);
    const row = await attemptRow(round);
    assert.deepEqual([row.status, row.score, await points(round)], ["submitted", 12, [12, 0]]);
    assert.deepEqual((await paid(round)).map((p) => p.amount), [12]);
    await open(BEN, round, 3);
    assert.equal((await responses(round)).length, 2, "it's over");
    assert.notEqual(await begin(BEN), round);
  });

  test("the functions for tests and practice can't be used on a round to get around it", async () => {
    const round = await begin(BEN);
    await open(BEN, round, 1);
    await secondsIn(round, 100);
    await assert.rejects(as(BEN, "select public.check_answer($1, 1)", [round]), /attempt_not_found/);
    await assert.rejects(as(BEN, "select public.finish_practice($1)", [round]), /attempt_not_found/);
    await assert.rejects(as(BEN, "select public.quit_set($1)", [round]), /attempt_not_found/);
    await assert.rejects(save(BEN, round, 1, "7"), /invalid_answer/);
    // This one only ends the round, with 0 for the open question.
    assert.equal(await submit(BEN, round, { 1: "7" }), 0);
    assert.deepEqual(await points(round), [0]);
    assert.deepEqual(await paid(round), []);
    assert.equal(await check(BEN, round), null);
  });

  test("a round waits for a test, and practice waits for an open question", async () => {
    await addFormat(1);
    const practice = () => rows(BEN, "select public.start_practice($1, $2, $3::jsonb, 1) as id",
      [TEAM_1, "00000000-0000-4000-8000-000000000203", JSON.stringify({ division_id: DIVISION })]);
    const round = await begin(BEN);
    await practice(); // nothing open, so nothing to protect
    await open(BEN, round, 1);
    await assert.rejects(practice(), /test_in_progress/);
    await secondsIn(round, 200); // time's up
    await practice();
    await check(BEN, round);
    const mock = await start(BEN);
    await assert.rejects(open(BEN, round, 2), /test_in_progress/);
    await submit(BEN, mock);
    await open(BEN, round, 2);
    await stop(BEN, round);
    await start(BEN);
    await assert.rejects(begin(BEN), /test_in_progress/);
  });

  test("a question a coach takes out gets swapped without counting", async () => {
    await addTyped(["7"]);
    const round = await begin(BEN);
    await open(BEN, round, 1);
    const [{ question_id: gone }] = await responses(round);
    await as(OWNER, "update public.questions set verified = false where id = $1", [gone]);
    assert.equal(await check(BEN, round), null);
    assert.deepEqual(await responses(round), []);
    for (let n = 1; n <= 10; n++) {
      await open(BEN, round, n);
      await answer(BEN, round, n, "7");
    }
    const used = (await responses(round)).map((r) => r.question_id);
    // There were 11 to ask. The first one is random, so it can be any of them that's gone.
    assert.ok(!used.includes(gone));
    assert.equal(new Set(used).size, 10);
  });

  test("a round ends early if there's nothing left to ask", async () => {
    const round = await begin(BEN);
    await open(BEN, round, 1);
    await answer(BEN, round, 1, "7");
    await as(OWNER, "update public.questions set verified = false where id = any($1::uuid[])", [added]);
    await open(BEN, round, 2);
    const row = await attemptRow(round);
    assert.deepEqual([row.status, row.score], ["submitted", 12]);
  });

  test("nobody can touch someone else's round, not even a coach", async () => {
    const round = await begin(BEN);
    await open(BEN, round, 1);
    for (const who of [ANA, COACH, ADMIN, ZOE]) {
      for (const call of [check, open, answer, stop]) {
        await assert.rejects(call(who, round, 1, "7"), /attempt_not_found/);
      }
    }
    await assert.rejects(begin("anon"), DENIED);
    for (const call of [check, open, answer, stop]) {
      await assert.rejects(call("anon", round, 1, "7"), DENIED);
    }
    const see = (who) => list(who, "select attempt_id from public.ciphering_rounds");
    assert.deepEqual([await see(BEN), await see(COACH), await see(ANA), await see(ZOE)], [[round], [], [], []]);
    await as(COACH, "update public.team_memberships set removed_at = now() where user_id = $1", [BEN]);
    await assert.rejects(answer(BEN, round, 1, "7"), /attempt_not_found/);
    await assert.rejects(begin(BEN), /not_on_team/);
  });

  test("only ciphering formats work, and only this team's active ones", async () => {
    await assert.rejects(begin(BEN, { format: id("999") }), /format_not_found/);
    await assert.rejects(begin(BEN, { division: null }), /division_required/);
    await assert.rejects(start(BEN, { format: CIPHERING }), /format_not_supported/);
    for (const change of ["mode = 'mock'", "question_count = null", "time_limit_seconds = 60",
      "question_time_limit_seconds = null", "question_time_limit_seconds = 200", `filters = '{"topic_id": 1}'`,
      `scoring = '{"shape": "by_time"}'`, `scoring = '{"shape": "by_time", "points": [], "seconds_each": 60}'`,
      `scoring = '{"shape": "by_time", "points": [12, -8, 4], "seconds_each": 60}'`,
      `scoring = '{"shape": "by_time", "points": [12, 8, 4], "seconds_each": 0}'`]) {
      await db.exec("savepoint format");
      await as(OWNER, `update public.set_templates set ${change} where id = '${CIPHERING}'`);
      await assert.rejects(begin(BEN), /format_not_supported/, change);
      await db.exec("rollback to savepoint format");
    }
    await as(OWNER, "update public.set_templates set is_active = false where id = $1", [CIPHERING]);
    await assert.rejects(begin(BEN), /format_not_found/);
  });

  test("the helper functions can't be called directly", async () => {
    for (const call of ["ciphering_worth(null)", "ciphering_choices(null, null)", "lock_ciphering(null)",
      "close_ciphering(null)", "grade_ciphering(null)", "is_ciphering_format(null)"]) {
      await assert.rejects(as(BEN, `select private.${call}`), /permission denied/, call);
    }
  });
});

describe("AMC", () => {
  const AMC_TEST = "00000000-0000-4000-8000-000000000211";
  const AMC_PRACTICE = "00000000-0000-4000-8000-000000000212";
  const PRACTICE = "00000000-0000-4000-8000-000000000203";
  const REAL_10 = id("5b");
  const turn = async (on) => {
    await as(OWNER, "update public.divisions set is_active = $1 where program = 'amc'", [on]);
    await as(OWNER, "update public.set_templates set is_active = $1 where program = 'amc'", [on]);
  };
  /** A made-up 25-question AMC test. B is always correct. Returns the ids in order. */
  const addTest = async (source, division) => {
    await as(OWNER, `insert into public.sources (id, team_id, kind, name, level, year)
      values ($1, $2, 'other', $3, 'amc', 2099)`, [source, TEAM_1, `Made-up ${source}`]);
    await as(OWNER, `insert into public.questions
      (team_id, division_id, source_id, source_detail, prompt, choices)
      select $1, $2, $3, '#' || n, 'Made-up', '{1,2,3,4,5}' from generate_series(1, 25) n`,
      [TEAM_1, division, source]);
    await as(OWNER, `insert into public.question_answers (question_id, correct_choice)
      select id, 'B' from public.questions where source_id = $1`, [source]);
    await as(OWNER, "update public.questions set verified = true where source_id = $1", [source]);
    return (await rows(OWNER, `select id from public.questions where source_id = $1
      order by substring(source_detail from 2)::int`, [source])).map((q) => q.id);
  };
  const startAmc = async (who, { source = REAL_10, division = AMC_10, format = AMC_TEST } = {}) =>
    (await rows(who, "select public.start_set($1, $2, $3, null, $4) as id",
      [TEAM_1, format, division, source]))[0].id;
  const practice = async (who, format, division) =>
    (await rows(who, "select public.start_practice($1, $2, $3::jsonb) as id",
      [TEAM_1, format, JSON.stringify({ division_id: division })]))[0].id;
  const setDivision = (who, division) =>
    as(OWNER, "update public.profiles set division_id = $2 where id = $1", [who, division]);
  const level = async (who) => (await rows(who, "select * from public.my_amc_level($1)", [TEAM_1]))[0];
  const daily = async (who, program) =>
    (await rows(who, "select * from public.my_daily_problem($1, $2)", [TEAM_1, program]))[0];
  const answer = (who, question, letter = "B") =>
    as(who, "select public.answer_daily_problem($1, $2, $3)", [TEAM_1, question, letter]);
  const count = async (who, program) =>
    (await rows(who, "select solved from public.my_daily_count($1, $2)", [TEAM_1, program]))[0].solved;
  const board = async (who) =>
    (await rows(who, "select * from public.get_leaderboard($1, false)", [TEAM_1])).find((row) => row.is_me);

  test("can be switched off and on", async () => {
    await turn(false);
    await addTest(REAL_10, AMC_10);
    await as(OWNER, "update public.divisions set amc_level_before = $1, amc_level_after = $1 where id = $2",
      [AMC_10, DIVISION]);
    await setDivision(BEN, DIVISION);
    await assert.rejects(startAmc(BEN), /format_not_found/);
    await assert.rejects(practice(BEN, AMC_PRACTICE, AMC_10), /format_not_found/);
    assert.deepEqual(await level(BEN), { level_id: null, automatic_id: null });
    assert.equal(await daily(BEN, "amc"), undefined);
    await turn(true);
    assert.equal((await level(BEN)).level_id, AMC_10);
  });

  test("a test is 75 minutes, in order, and a blank is worth 1.5", async () => {
    const inOrder = await addTest(REAL_10, AMC_10);
    const attempt = await startAmc(BEN);
    const row = await attemptRow(attempt);
    assert.equal(row.deadline_at - row.started_at, 75 * 60 * 1000);
    assert.equal(row.program, "amc");
    assert.deepEqual((await responses(attempt)).map((r) => r.question_id), inOrder);
    await save(BEN, attempt, 1, "B");
    await save(BEN, attempt, 2, "B");
    await save(BEN, attempt, 3, "A");
    await save(BEN, attempt, 4, "A"); // 2 right, 2 wrong, 21 blank
    assert.equal(await submit(BEN, attempt), 43.5);
    assert.equal((await attemptRow(attempt)).score, 43.5);
    assert.equal(await submit(BEN, attempt), 43.5, "the same when asked again");
    assert.deepEqual(await rows(OWNER, "select amount, reason from public.points_ledger where attempt_id = $1",
      [attempt]), [{ amount: 44, reason: "Test score" }], "rounded up for the leaderboard");
  });

  test("a perfect test is 150, and a retake only pays for new right answers", async () => {
    await addTest(REAL_10, AMC_10);
    const first = await startAmc(BEN);
    for (let n = 1; n <= 24; n++) await save(BEN, first, n, "B");
    assert.equal(await submit(BEN, first), 145.5);
    const again = await startAmc(BEN);
    for (let n = 1; n <= 25; n++) await save(BEN, again, n, "B");
    assert.equal(await submit(BEN, again), 150);
    assert.deepEqual(await list(OWNER, "select amount from public.points_ledger where attempt_id = $1", [again]), [6]);
  });

  test("the two contests can't be mixed, and there's no random AMC test", async () => {
    await addTest(REAL_10, AMC_10);
    await addFormat(3);
    await assert.rejects(startAmc(BEN, { source: null }), /test_required/);
    await assert.rejects(startAmc(BEN, { division: DIVISION }), /wrong_program/);
    await assert.rejects(startAmc(BEN, { format: FORMAT, source: null }), /wrong_program/);
    await assert.rejects(startAmc(BEN, { division: AMC_12 }), /not_enough_questions/);
    await assert.rejects(practice(BEN, PRACTICE, AMC_10), /wrong_program/);
    await assert.rejects(practice(BEN, AMC_PRACTICE, DIVISION), /wrong_program/);
  });

  test("nobody's division can be an AMC level, or the other way around", async () => {
    const mine = (column, value) =>
      as(BEN, `update public.profiles set ${column} = $1 where id = $2`, [value, BEN]);
    await assert.rejects(mine("division_id", AMC_10), /wrong_program/);
    await assert.rejects(mine("amc_division_id", DIVISION), /wrong_program/);
    await mine("amc_division_id", AMC_12);
    await mine("division_id", DIVISION);
    assert.equal(await changed(BEN, "update public.profiles set amc_division_id = $1 where id = $2", [AMC_10, ANA]), 0);
    await assert.rejects(as(ADMIN, "update public.divisions set program = 'amc' where id = $1", [DIVISION]), /program_cannot_change/);
  });

  test("the level follows the division and the switch date, unless they pick one", async () => {
    await as(OWNER, "update public.divisions set amc_level_before = $1, amc_level_after = $2 where id = $3",
      [AMC_10, AMC_12, DIVISION]);
    await setDivision(BEN, DIVISION);
    const on = async (moment) => (await rows(OWNER,
      "select private.automatic_amc_level($1, $2, $3::timestamptz) as id", [BEN, TEAM_1, moment]))[0].id;
    assert.equal(await on("2026-08-01T04:00:00Z"), AMC_10, "a new season starts over");
    assert.equal(await on("2026-12-01T04:59:59Z"), AMC_10, "still November 30 for the team");
    assert.equal(await on("2026-12-01T05:00:00Z"), AMC_12);
    assert.equal(await on("2027-07-31T12:00:00Z"), AMC_12);
    assert.equal(await on("2027-09-01T12:00:00Z"), AMC_10);
    // A switch date after New Year belongs to the same season.
    const move = (who) => changed(who, "update public.teams set amc_switch_month = 2, amc_switch_day = 10 where id = $1", [TEAM_1]);
    assert.equal(await move(BEN), 0, "students can't change it");
    assert.equal(await move(COACH), 1);
    assert.equal(await on("2026-12-15T12:00:00Z"), AMC_10);
    assert.equal(await on("2027-02-10T12:00:00Z"), AMC_12);

    const automatic = (await level(BEN)).automatic_id;
    const other = automatic === AMC_10 ? AMC_12 : AMC_10;
    await as(BEN, "update public.profiles set amc_division_id = $1 where id = $2", [other, BEN]);
    assert.deepEqual(await level(BEN), { level_id: other, automatic_id: automatic });
    await assert.rejects(level(ZOE), /not_on_team/);
  });

  test("the daily AMC problem is separate, skips the hardest, and either one marks the day", async () => {
    await addTest(REAL_10, AMC_10);
    await addTest(id("5c"), AMC_10);
    await addQuestions(30);
    await setDivision(BEN, DIVISION);
    await as(BEN, "update public.profiles set amc_division_id = $1 where id = $2", [AMC_10, BEN]);
    const easy = await list(OWNER, `select q from private.daily_choices($1, $2) q`, [TEAM_1, AMC_10]);
    assert.equal(easy.length, 30, "#1 to #15 of each test");

    const amc = await daily(BEN, "amc");
    assert.ok(easy.includes(amc.question_id));
    await answer(BEN, amc.question_id);
    assert.equal((await daily(BEN, "amc")).is_correct, true);
    const [{ practiced_today }] = await rows(BEN, "select * from public.my_progress($1)", [TEAM_1]);
    assert.equal(practiced_today, true);

    const famat = await daily(BEN, "famat");
    assert.equal(famat.attempt_id, null, "the FAMAT one is still waiting");
    await answer(BEN, famat.question_id, "A");
    assert.equal((await daily(BEN, "famat")).is_correct, false);
    assert.equal((await daily(BEN, "amc")).is_correct, true);
    await answer(BEN, amc.question_id, "A"); // one try each
    assert.deepEqual([await count(BEN, "amc"), await count(BEN, "famat")], [1, 0]);
    const me = await board(BEN);
    assert.deepEqual([me.daily_solved, me.amc_daily_solved], [0, 1]);
  });

  test("AMC points get their own column and count in the total", async () => {
    await addTest(REAL_10, AMC_10);
    await addFormat(3);
    const before = await board(BEN);
    await submit(BEN, await startAmc(BEN)); // all blank: 37.5, so 38
    const set = await practice(BEN, AMC_PRACTICE, AMC_10);
    await as(BEN, "select public.check_answer($1, 1, 'B')", [set]); // 6
    await submit(BEN, await start(BEN)); // FAMAT, all blank: 3
    const after = await board(BEN);
    assert.equal(after.amc_points, 44);
    assert.equal(after.mock_points - before.mock_points, 3);
    assert.equal(after.practice_points, before.practice_points);
    assert.equal(after.points - before.points, 47);
  });

  test("the coach's first page lists only FAMAT divisions", async () => {
    assert.deepEqual(await list(COACH, "select division_id from public.coach_divisions($1)", [TEAM_1]), [DIVISION]);
  });

  test("the helper functions can't be called directly", async () => {
    for (const call of ["automatic_amc_level(null, null, null)", "daily_division(null, null, null)"]) {
      await assert.rejects(as(BEN, `select private.${call}`), /permission denied/, call);
    }
    await assert.rejects(as("anon", "select public.my_amc_level(null)"), /permission denied/);
  });
});
