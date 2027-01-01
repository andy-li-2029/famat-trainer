# Data model

What the database stores and who can see it, in plain words. The real thing is in
`supabase/migrations/`, and the two must match. Changes go through a PR. How to change
the database: `supabase/README.md`.

## Quick vocabulary

- **Table**: like one spreadsheet tab. `questions` is a table.
- **Row**: one item in a table (one question). **Column**: one field (its difficulty).
- **ID / primary key**: a unique code for each row so other tables can point to it.
- **Foreign key**: a column that points to a row in another table. `questions.division_id`
  points to a row in `divisions`. This is how tables "link".
- **One-to-many**: one school has many teams; each team belongs to one school.
- **Many-to-many**: a question can have several topics and a topic has many questions.
  That needs a small in-between **join table** (`question_topics`) with one row per pair.
- **Row Level Security (RLS)**: rules inside the database that decide which rows each
  logged-in user may see or change ("students see only verified questions", "you only
  see your own team's attempts"). Enforced even if page code has a bug.
- **Grant**: permission to use a table, or only some of its columns. RLS picks the rows;
  grants pick the tables and columns. New tables start with no grants, so forgetting one
  breaks a feature instead of leaking data.

## Diagram

```
 ACCOUNTS & ORGANIZATION
 ┌──────────┐ 1   many ┌──────────┐ 1   many ┌──────────────────┐ many  1 ┌────────────┐
 │ schools  │─────────<│  teams   │─────────<│ team_memberships │>────────│  profiles  │
 └──────────┘          └──────────┘          │  (role)          │         │ (1 per     │
                                             └──────────────────┘         │  login)    │
                                                                          └─────┬──────┘
 FAMAT CONTENT (editable data)                                                   │
 ┌────────────┐ 1  many ┌─────────────┐ many 1 ┌──────────┐                       │
 │ divisions  │────────<│  questions  │>───────│ sources  │                       │
 └────────────┘         └──────┬──────┘        └──────────┘                       │
                               │ 1                                                │
                               │ many                                             │
                       ┌───────┴─────────┐ many  1 ┌──────────┐                   │
                       │ question_topics │>────────│  topics  │                   │
                       └─────────────────┘         └──────────┘                   │
                                                                                  │
 PRACTICE & SCORES                                                                │
 ┌───────────────┐ 1   many ┌────────────┐ many  1                                │
 │ set_templates │─────────<│  attempts  │>─────────────────────────────────────┘
 │ (mock, topic, │          │ (one       │
 │  ciphering…)  │          │  sitting)  │
 └───────────────┘          └─────┬──────┘
                                  │ 1
                                  │ many
                          ┌───────┴────────┐ many  1
                          │   responses    │>──────── questions
                          │ (one answer)   │
                          └────────────────┘

 GAME
 points_ledger (user, amount, reason)   daily_activity (user, date)   leaderboard = sums

 SMALL SIDE TABLES
 teams     1 ─ 1 team_invites (the invite code)
 profiles  1 ─ 1 site_admins (only for people who run the app)
 questions 1 ─ 1 question_answers (correct answer, solution)
 questions 1 ─ 1 question_steps (worked step by step)
 lessons   1 ───< question_steps (one lesson, shared by many questions)
 questions 1 ───< question_reports (students saying something looks wrong)
 questions 1 ───< daily_questions (which question goes with which day)
 attempts  1 ─ 1 ciphering_rounds (only for ciphering)
 topics    many ─ many divisions, through topic_divisions
 lessons   many ─ many topics, in each division, through lesson_topics
 profiles  many ─ many questions, through saved_questions
 saved_folders many ─ many saved_questions, through saved_question_folders
```

`───<` means "one on this side, many on the `<` side."

## The tables in plain words

### Accounts and organization

**schools**: name, state. Only one row for now, but it exists so other schools fit later.

**teams**: belongs to a school. Name, and time zone (for streaks; most of Florida is
Eastern but the panhandle is Central).

**team_invites**: one row per team: the invite code (8 characters students type to join)
and whether joining is open. It's separate from `teams` because students can read their
team's row but must never read the code. Codes don't expire. If one leaks, a coach
replaces it (the old one stops working at once) or closes joining.

**profiles**: one per login. Display name, current division, AMC level (only if they picked one),
created date.
The email and password live in Supabase Auth's own protected table, not here.
**Nothing else personal is stored** (see CLAUDE.md privacy rules).

**team_memberships**: links a profile to a team with a **role**: `student` or `coach`.
A separate table (not a column on profiles) because a coach might run two teams
someday, and a student could move schools. Removing someone fills in `removed_at`
instead of deleting the row: they lose access and can't rejoin with a code, but their
scores stay.

**site_admins**: the people who run the app (only Andy right now). They create schools and
teams, set roles and manage all content. It's separate from team roles so a builder can
also be a normal student on the leaderboard. Rows are added with SQL only, never by the
app.

**How joining works:** the app calls the database function `join_team` with the code. It
always adds the person as a `student`, so nobody can pick their own role.

**How signing up works:** making an account needs a team's code too. Just before saving a
new account, Supabase runs our function `private.require_invite_code`, which refuses it
unless the code belongs to a team that's open for joining. The code is saved with the login
(`user_metadata.invite_code`), so the setup page can fill it in for `join_team`. If the coach
has replaced the code since, the student types the new one there.
Users can edit their own `user_metadata`, so never use it to decide what someone may do.

### FAMAT content

**divisions**: Algebra 1, Geometry, Theta (Algebra 2), Alpha (Precalculus), Mu
(Calculus), Statistics. Middle schoolers use these same six. Name, course, description,
sort order, active flag. A student's profile stores "my division" as a default, but they
can practice any division.

**AMC levels** (task 3.11) are rows here too: AMC 10 and AMC 12, with `program` = `amc` instead of
`famat`. Topics, practice, real tests and the daily problem work per division, so they work for AMC
without separate tables. The database stops the two from mixing: a profile's division is always a
FAMAT one, and a format only runs on divisions of its own `program`.

- `amc_level_before` and `amc_level_after` on a FAMAT division say which AMC level its students start
  on, before and after the team's switch date (`teams.amc_switch_month` and `amc_switch_day`, December
  1 to start). Alpha goes from AMC 10 to AMC 12; the rest stay the same all season.
- `profiles.amc_division_id` is empty unless someone picks a level themselves. `my_amc_level` works
  out which one they have.
- `daily_highest_number` keeps the hardest questions out of a level's daily problem. AMC uses 15.
- A question that was on both tests is saved twice, once for each level.

**topics**: "Vectors & Matrices", "Sequences & Series", etc. A topic can apply to
several divisions, linked through **topic_divisions**.

**Shared or team-only:** divisions, topics and set_templates have an optional team. Empty
means every team sees it and only site admins edit it. Filled in means only that team
sees it and its coaches edit it. That keeps team-only topic names private.

**sources**: where questions come from. Kind (`famat_public_bank`,
`team_private`, `coach_material`, `ai_generated`, `other`), competition level
(`regional`, `statewide`, `state_convention`, `nationals`, `invitational`, `amc`, or `prep` for a practice test that isn't from a contest), year, month and test kind (individual or topic, both worked out from the name and level), name ("2025 State
Convention, Alpha Individual"), and **visibility** (`team_only` is the only
value allowed for now). Every source belongs to one team. This is how team-only materials
stay private to our team even after other schools join.

**questions**: the heart of the app.
- owner team, division, source (must be the same team's), source detail ("#12")
- difficulty (1–5, or empty if nobody has rated it yet). We leave it empty instead of guessing
  (decided Dec 24, 2026). Until there are real ratings, the question number in source detail
  stands in: 1–10 easier, 11–20 middle, 21–30 harder. It's only a rough guide (see
  FAMAT_RULES.md). Later, the share of students who get a question right can replace it
- import key: a stable name from the upload file (test id + question number), so uploading a
  file again updates questions instead of duplicating them. Verified questions are left
  alone. The file's shape is described in `src/lib/question-file.ts`
- type: `multiple_choice` or `free_response`
- prompt text (Markdown + LaTeX), 2 to 5 choices (A–E) for multiple choice
- shared stem (optional): text used by a group of questions. Each question keeps its own
  copy, so it makes sense by itself in free practice.
- answer format note (optional, shown to students): "Give an improper fraction."
- images (optional, up to 4): a list of file paths. The files are in a **private** Supabase
  Storage bucket, `question-images`, named `<team id>/<random id>.png` or `.jpg`. Coaches and
  site admins manage their team's files. Students can only open one that's on a verified
  question of their own team. Browsers get them from our own `/question-images/...` address,
  which checks who's asking. Changing a picture unverifies the question
- **verified** (yes/no), who verified it and when. The database refuses to verify a
  question that has no answer, or whose answer doesn't fit it (E with four choices).

**question_answers**: one row per question, in its own table because RLS can hide rows but
not columns.
- correct answer: a letter for multiple choice, or a **list of accepted answers** for free
  response, typed the way a student would (`7/2`, `√3/2`, `3 or 5`). No units, ever.
- `answer_keys`: one key for each accepted answer. A key is the answer boiled down by
  `src/lib/typed-answer.ts`: what it's worth, how it's written with the order taken out, and
  whether it's simplified. The app makes them; the database refuses an answer without one.
- `exact_form`: the question asks for a certain form, so only the listed ones count.
  The app also turns it on when every accepted answer is a list of capital letters like `PRQ`.
  Otherwise any simplified form with the same value does.
- solution (optional)

**question_topics**: join table, one row per (question, topic) pair.

**lessons**: longer explanations for students who need more than the short solution. Each one
teaches one idea, is written once, and is shared by every question that uses it. It belongs
to one team.
- title, and the parts in the order they're shown: big idea, why it works, how to use it,
  worked example, watch out for, try one (with its answer). A lesson needs a big idea or a body.
- drawings: SVG pictures stored as text. **Always show them through an `<img>` tag, never as
  HTML**, because a drawing inside an `<img>` can't run scripts.
- body: a long lesson keeps all its words here instead, with its drawings placed inside the text
  (the format is in `src/lib/lesson-body.ts`). Everyone on the team can read a checked one on the
  Lessons page. A short one only shows up after a question that uses it.
- import key: a stable name from the upload file, like the one on questions. The file's shape
  is described in `src/lib/lesson-file.ts`. Uploading again never changes a checked one

**lesson_topics**: where a long lesson is listed: one row per (lesson, division, topic).

**question_steps**: one row per question: the question worked step by step, the easy mistake
to avoid (optional), its lesson, and a second lesson if it needs one. The question and its
lessons must belong to the same team.

Lessons and steps each have their own **verified** mark, because many are AI drafts, and
students only see checked ones. They're kept apart from `questions`, so adding or fixing
them never undoes a question's own check.

**question_reports**: a student saying a question looks wrong: a reason (`wrong_answer`, `typo`,
`picture` or `other`), an optional note of up to 500 characters, who sent it, and when someone
marked it done.
Students send one with the `report_question(question, reason, note)` function, only for a question
they've been graded on. Reporting it again replaces their open report. Coaches and site admins see
the student's name, so they can ask about it and say when it's fixed. The form says so.

### Practice and scores

**set_templates**: the "timed set engine" settings. One row = one practice format:
name, mode (`free_practice`, `mock`, `topic`, `ciphering`, `speed`, `mental_math`,
later `hustle`, `bowl`), number of questions, time limit (or none), per-question time,
one-at-a-time vs all-at-once, `program` (FAMAT or AMC), instructions ("No scratch work"), filters (division,
topics, difficulty, sources), and **scoring rules**, which come in shapes:

| Shape | Example | Used by |
|---|---|---|
| Per answer | correct +5, wrong 0, blank +1 | Individual, topic tests |
| By time | 12 in minute 1, 8 in minute 2, 4 in minute 3 | Ciphering |
| By round | 6, 5, 4, 3, 2 per round, max 5 per category per round | Hustle (Phase 3) |

The scoring code reads the shape and numbers from the row, so a new competition format
is a new row, not new code. "Full mock test" is just a row: 30 questions, 60 min, 5/0/1.
Starting values: `docs/FAMAT_RULES.md`, loaded by `supabase/seed.sql`.
`real_test_minimum` is the fewest questions a real past test can have and still be offered in this
format. Empty turns real tests off for it.

**The `scoring` column** holds the shape and its numbers as JSON (a small labelled list).
Per-answer scoring always has these four labels:

```json
{ "shape": "per_answer", "correct": 5, "wrong": 0, "blank": 1 }
```

- `shape`: which kind of scoring. The database accepts only `per_answer`, `by_time` or
  `by_round`.
- `correct`, `wrong`, `blank`: points for **one** question, in whole or half points (a blank on the
  AMC is worth 1.5). `blank` is for
  a question the student never answered, including when time runs out. A perfect 30-question
  test is 150, and an empty one is 30.

Ciphering's `by_time` scoring has a list of points, one for each step of the clock:

```json
{ "shape": "by_time", "points": [12, 8, 4], "seconds_each": 60, "warning_seconds": 15 }
```

- `points`: what a right answer is worth in each step. Wrong or no answer is always 0.
- `seconds_each`: how long a step lasts. All the steps together must equal the format's
  `question_time_limit_seconds`.
- `warning_seconds`: how many seconds before the end of each step the page warns them.

The labels for `by_round` get decided when that format is built.

**The `filters` column** holds what a format has already decided. `{}` means nothing, so the
student chooses when they start:

| Mode | The student picks |
|---|---|
| `mock` | A division |
| `topic` | A division, then one topic in it |
| `ciphering` | A division |
| `free_practice` | A division, and if they want: a topic, a contest or one test, a range of question numbers, only ones they missed or saved, a focus on their weak topics, how many questions, and the order |

A format can fill in `division_id` or `topic_id` (ids from those tables), and then the app
skips that choice. Real topic names never go in the public repo, so there's one shared
"Topic test" format instead of one per topic.

**attempts**: one sitting of a set by one student. Who, which template, start time,
deadline, submit time, status (in progress / submitted / quit), total score. It also keeps a **copy of
the scoring rules used**, so if a coach changes scoring later, old scores don't change.
`source_id` is the real test they took (empty for a random mix), and `is_retake` means they'd already
handed that one in this season.

`program` says whether it was FAMAT or AMC.

**responses**: one row per question in an attempt: the question, its position, the
student's answer (or blank), the key of a typed answer, correct or not, points earned, when
it was graded. (`time_spent_ms` isn't used: we decided not to record it.) **All reports
come from this table**: scores by topic, weak topics, "questions I've missed."

**Real past tests** (task 3.10) are whole tests from one contest, taken like a mock test, topic test or
ciphering round. `real_tests(team)` lists them, with how many questions are ready and how many the
student has had before. Only sources with a level count, so a coach's worksheet never shows up.
- The first time each season pays the full score. A **retake** pays only for questions they hadn't
  gotten right yet that season, anywhere, and nothing for blanks. The score still shows in full.
- Retakes stay off the score graph and the coach's page.

**Students can't write attempts, responses, points or daily activity**, so nobody can fake a
score. Timed sets go through four database functions, which act as the signed-in student:

| Function | What it does |
|---|---|
| `start_set` | Picks the questions and starts the clock. Questions the student hasn't had come first. If they already have a timed set going, it gives that one back. With a source, it's that real test: every ready question, in its own order. |
| `save_answer` | Saves, changes or clears one answer, while there's time left. |
| `submit_set` | Grades everything at once and returns the score. It can also take answers that never got saved because the Wi-Fi dropped. |
| `quit_set` | Ends a set without a score, while there's time left. Nothing is graded, so the correct answers stay locked. |

If there aren't enough verified questions to fill the format, `start_set` refuses. Answers get
10 extra seconds after the deadline to arrive over slow Wi-Fi (our choice, not a FAMAT rule).
If a student leaves and time runs out, the set stays open until `submit_set` or their next
`start_set` grades it.

**A quit set never counts.** Scores, points, streaks, the leaderboard and reports must only use
submitted sets. Its questions do count as seen, so the next set starts with different ones.

**Free practice** has no clock and grades one question at a time, so it has its own three:

| Function | What it does |
|---|---|
| `start_practice` | Picks the questions that match, new ones first, and ends their last practice set. 10 unless they ask for another number. |
| `check_answer` | Grades one question, which unlocks its answer. An empty answer means "show me" and counts as a miss. Checking the last one ends the set, unless it's unlimited: then it adds the next question. |
| `finish_practice` | Ends the set early. Questions they never got to are taken off it, so they still count as new. |

- **It's locked while the student has a timed test going**, or they could look up a test
  question's answer. `submit_set` refuses practice sets for the same reason.
- **"Missed"** means wrong or blank the last time they were graded on it, in a test or in
  practice. Getting it right takes it off the list.
- A right answer is worth 5, like on a test. Wrong and "show me" are worth 0: there are no points
  for a blank here, or tapping "Show answer" would earn points.
- **Contests:** regionals and statewides in the same month cover the same topics, so they count as
  one contest (`month_1` is January). State Convention, Nationals and invitationals are one each.
  `private.contest()` decides, and `src/lib/contests.ts` has the names.
- **Easy to hard** goes by question number, like the difficulty filter, so it's only a rough guide.
- **Unlimited sets** start with one question. Their filters are kept in `attempts.endless_filters`,
  and each answer adds the next question. They end when nothing else matches, or after 100.
- **The dropdowns** get their numbers from `practice_counts(team)` (contests and topics), which runs as the
  caller (RLS applies). `source_question_counts(team)` (single tests) isn't used anymore: picking one
  test moved to Tests (3.10). Remove it in a later migration.
- **Two versions of `start_practice` exist for now.** The app uses the one that takes `filters`.
  Remove the older one in a later migration, once the live app has updated.

**Solo ciphering** (task 2.7) asks one typed question at a time, each with its own clock.
`ciphering_rounds` holds what a round needs besides its attempt: the division, how many questions,
and when the open question started. That time is cleared once the question is graded.

| Function | What it does |
|---|---|
| `start_ciphering` | Makes a round, or gives back the one they have going. No clock yet. Refuses if the division doesn't have enough verified typed questions. With a source, it's that real round, in its own order. |
| `open_ciphering` | "I'm ready." Picks the next question, new ones first, and starts its clock. |
| `answer_ciphering` | Takes the one answer and grades it by the database's clock, which unlocks the right answer. The last one ends the round. |
| `check_ciphering` | How long the open question has been open. The page calls it first, so it also gives 0 to one whose time ran out. |
| `stop_ciphering` | Ends the round with the points so far. If nothing was graded, it's marked quit and doesn't count. |

- **The next question isn't picked until they're ready**, so nobody can read it before its clock
  starts.
- **Every call is safe to send twice**, so the page keeps trying when the Wi-Fi drops. The first
  answer counts.
- **Each step gets 2 extra seconds** for slow Wi-Fi (our choice, not a FAMAT rule). The page's clock
  doesn't mention it.
- **Question 0** (`source_detail` is `#0`) is never used here, only in untimed practice.
- **Practice is locked while a question is open**, 3 minutes at most, and a round can't open a
  question while a test is going.
- If a coach takes out the open question, the student gets a different one and nothing is lost.

**Weak-topic practice** (task 3.2) is the `weak_topics` filter of `start_practice`. The numbers below
are our own picks, not FAMAT rules.

- **What's weak** comes from `my_topic_progress`, the same function "Your topics" uses: the 3 lowest
  topics under 80%, with at least 5 answers each.
- **The percent** is the average of all time and the last 20 questions in that topic. All time alone
  would take over 100 questions to notice someone got better, and 20 alone is too much luck.
- **About 7 in 10 questions** come from the weak topics, shared out evenly, and the weakest gets any
  extra. The rest come from other topics, 3 times as likely from ones with under 5 answers, so we
  find out whether those are weak too. If one side runs out, the other fills in.
- **Unlimited sets** work this out again for each question. Other sets do it once, at the start.
- It works with every other filter. The app turns the Topic menu off, since this picks the topics.

**The daily problem** (task 2.11) is one question per division each day, the same for everyone in it.
`daily_questions` remembers which question goes with which day. Nobody can read or write that table
directly, only through two functions:

| Function | What it does |
|---|---|
| `my_daily_problem` | Today's question for the caller's division, and how they did if they've answered. The first person to ask each day gets it picked. No row means the division doesn't have one yet. |
| `answer_daily_problem` | Grades their one try. It refuses if the day ended or the question was replaced while they were working, and while they have a timed test going. |

- It picks any verified multiple choice question at random. None comes back until they've all had a
  turn. A division needs 30 to start.
- It's gone at midnight, team time, and missed days can't be made up.
- If today's question gets unverified or deleted, whoever hasn't answered gets another one.
- An answer is saved as a finished one-question practice set with `attempts.daily_date` filled in,
  so points, streaks, topics and "missed" count it like any practice question. One a day per person,
  even if they switch divisions.
- AMC has its own daily problem, separate from this one. Either one counts for the day's streak.

**Saved questions** (task 2.13) are three small tables: `saved_questions` (who saved which question),
`saved_folders` (the folders each person names) and `saved_question_folders` (which saved question
is in which folder).

- The app reads and writes these directly, with no function in between, because nothing here affects
  scores. RLS limits everyone to their own rows, so not even a coach sees someone's list.
- You can only save a question you've been graded on, so saving can't reveal an answer early.
- A question can be in several folders, or none. Deleting a folder keeps its questions saved.
  Unsaving a question takes it out of its folders.
- 30 folders each, and names up to 40 characters. Two of your folders can't have the same name.
- `start_practice` takes `only_saved`, and `saved_in` for the folders to use: a list of folder ids,
  plus `"none"` for questions that aren't in one. No list means everything they saved.
- An unverified question drops off the list, and comes back if it's verified again.

**Topic tests** use `start_set` with a topic. The picker gets its numbers from
`topic_question_counts(team)`: for each topic the caller can see, how many verified multiple choice
questions this team has per division. It runs as the caller (RLS applies), so it reveals nothing new.

Two rules for these functions, and any we add later:
- **They skip RLS** (`security definer`), so they must check for themselves who is asking, and
  pick only `verified` questions from the student's team.
- **Filling in `graded_at` unlocks the correct answer** for that student. In a timed set,
  grade every response together when the set is submitted, never one at a time.

### Game

**points_ledger**: every time points are earned, add a row (who, how many, why, which
attempt). Total points = sum of rows. A ledger (instead of one running total) makes
weekly leaderboards easy and lets you see why someone has the points they do.

**daily_activity**: one row per student per day they practiced (in their team's time
zone). Streak = how many days in a row back from today.

**Leaderboard**: not a table; it's a query that adds up points per team member. Students
can't read each other's ledger rows, so a database function returns only names, totals, where
the points came from, how many daily problems each person got right, their division, and their
points ever (tasks 1.16, 2.16 and 2.17).

**The game rules** (tasks 1.15 and 1.16; our own choices, except that points copy FAMAT scoring):

- **Points match FAMAT scoring** (changed Dec 25, 2026; it was 10 per right answer). A test
  earns exactly its score: +5 right, 0 wrong, +1 blank. Practice earns 5
  for each question, the first time the student gets it right that season. The daily problem
  earns the same 5, even if they'd already gotten that question right in practice.
  The catch we accepted: an empty 30-question test earns 30 points.
- **New formats pay their own score.** The points are copied from the graded score, never set
  separately, so ciphering's 12/8/4 works the same way. Each ledger row links to its
  attempt, which knows the format, so a separate ciphering or team leaderboard stays possible.
- **Practice and ciphering pay once per question each season** (changed Dec 27, 2026; it was once
  ever), the first time they get it right in either one. Without a limit, someone could memorize a few
  answers and type them in for 12 points each, over and over. Starting over each season means someone
  who practices Mu two years in a row can earn points both years. The round's own score still counts
  every right answer.
- **A streak day** is any day with a handed-in test or a checked practice or ciphering question, in the
  team's time zone. A quit test doesn't count. The streak stays alive until midnight: if you
  haven't practiced yet today, it counts back from yesterday.
- **The week** starts Monday at midnight, team time.
- **Splits and boards** (Dec 25, 2026). Everyone on the team can see everyone's points split into
  mock tests, topic tests, ciphering and practice, which always add up to the total. Each kind has
  its own board. The daily problem's points are part of practice, and its board counts how many
  someone got right instead. Which days they missed is only for them.
- **Seasons** (Dec 26, 2026). The leaderboard shows this season only (Andy dropped the weekly view on Jan 1, 2027). It starts August 1 at
  midnight, team time. Nothing is deleted: points from past seasons stay in `points_ledger`. A new
  start month means changing `private.season_start` in a migration.
- **Levels** (Dec 26, 2026) come from every point someone has ever earned on the team, so they carry
  over between divisions and seasons. They reward effort, not accuracy. The names and cutoffs are in
  `src/lib/levels.ts`; nothing about levels is stored.
- **AMC** (Jan 1, 2027) has its own column and board, and counts in the total. A test pays its score
  rounded to a whole number (97.5 pays 98), and a practice question pays 6.
- **Divisions on the leaderboard** are the ones students picked on their profile. Someone who switches
  takes their points along. A right answer is worth the same in every division.
- **The leaderboard** lists the team's current students (not coaches, not removed members),
  including those with 0 points. Ties share a place. Coaches can view it too.

Triggers write the points and days when answers are graded, so the engine and practice
functions don't change:

- A test pays once, when it's handed in or graded after time ran out. The day is the day it
  was taken (`submitted_at`).
- Practice and ciphering pay each question the moment it's checked, so leaving halfway still counts, on the
  right day.

| Function | What it does |
|---|---|
| `my_progress(team)` | Your own total points, points this week, streak and whether you've practiced today. |
| `get_leaderboard(team, this_week)` | Place, display name, points, "is this me", the four-way split, daily problems solved, division and points ever, for the team's students. `false` means this season, which is the only one the app shows now. |
| `my_daily_count(team)` | How many daily problems you've gotten right, and how each day of this week went (right, tried, or nothing). |

All three refuse anyone who isn't a current member of that team.

`my_topic_progress(team, division)` is behind the "Your topics" page. It only looks at the
caller's own answers, even for a coach. (The sum itself is in `private.topic_progress`, which the
coach dashboard shares.) For each topic it gives:

- **questions answered and right.** Each question counts once, by its latest answer.
- **first tries, oldest first**, for the graph: right or wrong the first time they had each question.

A blank on a test isn't counted. "Show answer" in free practice counts as a miss.

To change what an answer is worth,
edit the format's `scoring`; there's no separate points setting.

### Coach dashboard

Decided by Andy, Dec 26, 2026. It's there to help people, not rank them, so **topics come first and
scores last**. Nothing new is saved.

- **Coaches never see which answers a student gave.** They can't read anyone else's attempts,
  answers, points or days. They get totals from the functions below, which refuse anyone who isn't a
  current coach of that team. Being a site admin isn't enough.
- **Mock scores** come one student at a time, never as a list to compare.
- **Most-missed questions** say how many missed them, never who. At least 3 students must have tried
  one, and at least half must have missed it.
- **Trends** count only the first time someone saw a question, so redoing one doesn't look like
  getting better. They compare the last 4 weeks with the 4 before.
- Only current students count, each in the division they're in now, on that division's questions.
- Site admins who aren't coaches see the same pages with made-up students (`src/lib/coach-sample.ts`).

| Function | What it gives |
|---|---|
| `coach_divisions(team)` | Each division: students, how many practiced this week, its trend and lowest topic. |
| `coach_topics(team, division)` | Each topic: right and answered (latest answers), students, and its trend. |
| `coach_contest_topics(team, division)` | How often each topic came up on past contests, from each test's level and month. |
| `coach_missed_questions(team, division)` | Up to 10 questions from the last 8 weeks. |
| `coach_weeks(team, division)` | The last 12 weeks: first tries, how many were right, students who practiced. |
| `coach_students(team, division)` | Names, and whether each practiced this week. |
| `coach_student`, `coach_student_topics`, `coach_student_mocks` | One student: division, topics (the same percent they see) and mock scores. |

### Later phases (not built yet)

- `assignments` (Phase 3, only if Coach asks for it): coach assigns a set_template to a team with a due date.
- `duels` (Phase 3): two attempts on the same question list.
- AI hint slot (Phase 3): an `ai_hints` table caching generated hints per question,
  so the same hint isn't paid for twice. Designed for now, not built.

## Who can see what (RLS summary)

Someone who isn't logged in sees nothing. Someone logged in but not on a team sees only
their own profile and the shared divisions, topics and formats.

| Data | Student | Coach (own team) | Site admin |
|---|---|---|---|
| Questions | Verified only, own team | All, and edit | All, and edit |
| Correct answers, solutions | Only after being graded on that question | Always, and edit | Always, and edit |
| Reports of a problem with a question | Can send one, can't read any | All of it, and mark done | Same, for any team |
| Lessons, steps | Checked ones, for questions they've been graded on | All, and edit | All, and edit |
| Saved questions and folders | Their own | Only their own | Only their own |
| Attempts, responses, points, streaks | Their own | Only their own | Only their own |
| Coach dashboard: topics, mock scores and who practiced this week | No | Own team, as totals | No (made-up students instead) |
| Divisions, topics, formats | Shared + own team's | Same, and edit the team's | All, and edit |
| Profiles (name, division, join date) | Current teammates | Team, including removed members | All |
| Leaderboard | Own team: totals, splits, daily problems solved, divisions and levels | Own team | Own team |
| Invite code | Never | See, replace, open or close | Same, for any team |
| Roles, removing members | No | Yes | Yes, and add members directly |
| Schools, teams | See their own | Edit the team's name and time zone | Create and edit |

Being a site admin doesn't show teammates' scores. A site admin could still get to them by
making themselves a coach, so only trusted people get this role.

`npm run test:db` checks these rules with made-up users. `npm run test:answers` checks how typed
answers are read and compared.
