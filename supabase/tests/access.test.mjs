// Checks the database access rules with made-up users. Run: npm run test:db
//
// It starts a small Postgres in memory (PGlite), applies the real migration files, then
// pretends to be different people. Nothing here touches our Supabase project, and every
// name and question is invented.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { before, beforeEach, afterEach, describe, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const here = (path) => new URL(path, import.meta.url);
const db = new PGlite();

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
      ('${ANA}', '${TEAM_1}', '2027-01-05'), ('${BEN}', '${TEAM_1}', '2027-01-05'),
      ('${ZOE}', '${TEAM_2}', '2027-01-05');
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
    assert.equal(tables.length, 18);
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
    await assert.rejects(as(COACH, "insert into public.question_answers (question_id, accepted_answers) values ($1, '{}')", [q]), /one_kind_of_answer/);
    await as(COACH, "insert into public.question_answers (question_id, accepted_answers) values ($1, '{7/2}')", [q]);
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

describe("attempts, points and streaks", () => {
  test("a student sees only their own", async () => {
    assert.deepEqual(await list(ANA, "select id from public.attempts"), [ATTEMPT_DONE, ATTEMPT_OPEN]);
    assert.deepEqual(await list(ANA, "select attempt_id from public.responses"), [ATTEMPT_DONE, ATTEMPT_OPEN]);
    assert.deepEqual(await list(ANA, "select user_id from public.points_ledger"), [ANA]);
    assert.deepEqual(await list(ANA, "select user_id from public.daily_activity"), [ANA]);
  });

  test("a coach sees their whole team's and nobody else's", async () => {
    assert.deepEqual(await list(COACH, "select id from public.attempts"), [ATTEMPT_DONE, ATTEMPT_OPEN, ATTEMPT_BEN]);
    assert.equal((await rows(COACH, "select * from public.responses")).length, 3);
    assert.deepEqual(await list(COACH, "select user_id from public.points_ledger"), [ANA, BEN]);
    assert.deepEqual(await list(COACH, "select user_id from public.daily_activity"), [ANA, BEN]);
  });

  test("a site admin doesn't see teammates' scores", async () => {
    for (const table of ["attempts", "responses", "points_ledger", "daily_activity"]) {
      assert.deepEqual(await rows(ADMIN, `select * from public.${table}`), [], table);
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
    // The coach still sees the scores and the name that goes with them.
    assert.equal((await rows(COACH, "select * from public.attempts where user_id = $1", [ANA])).length, 2);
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
    assert.deepEqual(await list(NEWBIE, "select id from public.divisions"), [DIVISION]);
    assert.deepEqual(await list(ANA, "select id from public.topics"), [TOPIC]);
    assert.deepEqual(await list(COACH, "select id from public.topics"), [TOPIC]);
    assert.deepEqual(await list(ANA, "select topic_id from public.topic_divisions"), [TOPIC]);
    assert.deepEqual(await list(ZOE, "select id from public.topics"), [TOPIC, TOPIC_TEAM_2]);
    assert.deepEqual(await list(ANA, "select name from public.set_templates"), ["Shared format"]);
    assert.deepEqual(await list(ANA, "select id from public.sources"), [SOURCE_1]);
  });

  test("coaches add their own but can't edit shared ones; site admins can", async () => {
    await as(COACH, "insert into public.divisions (team_id, name) values ($1, 'Extra')", [TEAM_1]);
    await assert.rejects(as(COACH, "insert into public.divisions (name) values ('Extra 2')"), DENIED);
    assert.equal(await changed(COACH, "update public.divisions set name = 'x' where team_id is null"), 0);
    assert.equal(await changed(ADMIN, "update public.divisions set name = 'x' where team_id is null"), 1);
    assert.equal(await changed(ADMIN, "update public.questions set difficulty = 3 where id = $1", [Q_UNVERIFIED]), 1);
  });

  test("students can't edit any", async () => {
    for (const table of ["divisions", "topics", "topic_divisions", "sources", "question_topics", "set_templates"]) {
      assert.equal(await changed(ANA, `delete from public.${table}`), 0, table);
    }
    await assert.rejects(as(ANA, "insert into public.topics (team_id, name) values ($1, 'x')", [TEAM_1]), DENIED);
  });

  test("a scoring rule must have a known shape", async () => {
    await assert.rejects(as(ADMIN, "insert into public.set_templates (name, mode, scoring) values ('x', 'mock', '{}')"), /check constraint/);
  });
});

describe("seed.sql", () => {
  const seed = readFileSync(here("../seed.sql"), "utf8");
  const load = () => db.exec(seed);
  // Only the seed's own rows; the made-up ones above aren't part of it.
  const divisions = () => rows(OWNER, `select * from public.divisions
    where id <> '${DIVISION}' order by sort_order`);
  const formats = () => rows(OWNER, `select * from public.set_templates
    where name not in ('Shared format', 'Team 2 format') order by sort_order`);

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
