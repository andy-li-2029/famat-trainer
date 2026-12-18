# Data model

This is the plan for what the database stores. It's a design, not code yet. It
becomes real in Phase 1 task 1.3 as migration files. Changes go through a PR.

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
```

`───<` means "one on this side, many on the `<` side."

## The tables in plain words

### Accounts and organization

**schools**: name, state. Only one row in Phase 1, but it exists so other schools fit later.

**teams**: belongs to a school. Name, invite code (what students type to join),
time zone (for streaks; most of Florida is Eastern but the panhandle is Central).

**profiles**: one per login. Display name, current division, created date.
The email and password live in Supabase Auth's own protected table, not here.
**Nothing else personal is stored** (see CLAUDE.md privacy rules).

**team_memberships**: links a profile to a team with a **role**: `student`, `coach` or
`admin`. A separate table (not a column on profiles) because a coach might run two
teams someday, and a student could move schools.

### FAMAT content

**divisions**: Algebra 1, Geometry, Theta (Algebra 2), Alpha (Precalculus), Mu
(Calculus), Statistics. Middle schoolers use these same six. Name, course, description,
sort order, active flag. Coaches/admins can add or rename. A student's profile stores
"my division" as a default, but they can practice any division.

**topics**: "Vectors & Matrices", "Sequences & Series", etc. A topic can apply to
several divisions.

**sources**: where questions come from. Kind (`famat_public_bank`,
`team_private`, `coach_material`, `ai_generated`, `other`), competition level
(`regional`, `statewide`, `state_convention`, `nationals`), year, name ("2025 State
Convention, Alpha Individual"), and **visibility** (`team_only` for now). This is how
team-only materials stay private to our team even after other schools join.

**questions**: the heart of the app.
- division, source, source detail ("#12"), difficulty (1–5)
- type: `multiple_choice` or `free_response`
- prompt text (Markdown + LaTeX), up to 5 choices (A–E) for multiple choice
- correct answer: a letter for multiple choice; for free response a **list of accepted
  exact answers** (e.g. `7/2`, plus `\frac{7}{2}` if needed). Matching ignores spaces
  and capitals but never converts forms (`0.1` ≠ `1/10`). No units, ever.
- answer format note (optional, shown to students): "Give an improper fraction."
- solution (optional), image file references (optional)
- **verified** (yes/no), who verified it and when
- owner team (who uploaded it)

**question_topics**: join table, one row per (question, topic) pair.

### Practice and scores

**set_templates**: the "timed set engine" settings. One row = one practice format:
name, mode (`free_practice`, `mock`, `topic`, `ciphering`, `speed`, `mental_math`,
later `hustle`, `bowl`), number of questions, time limit (or none), per-question time,
one-at-a-time vs all-at-once, instructions ("No scratch work"), filters (division,
topics, difficulty, sources), and **scoring rules**, which come in shapes:

| Shape | Example | Used by |
|---|---|---|
| Per answer | correct +4, wrong −1, blank 0 | Individual, topic tests (5/0/1 at some nationals) |
| By time | 12 in minute 1, 8 in minute 2, 4 in minute 3 | Ciphering |
| By round | 6, 5, 4, 3, 2 per round, max 5 per category per round | Hustle (Phase 3) |

The scoring code reads the shape and numbers from the row, so a new competition format
is a new row, not new code. "Full mock test" is just a row: 30 questions, 60 min, +4/−1/0.
Starting values: `docs/FAMAT_RULES.md`.

**attempts**: one sitting of a set by one student. Who, which template, start time,
submit time, status (in progress / submitted), total score. It also keeps a **copy of
the scoring rules used**, so if a coach changes scoring later, old scores don't change.

**responses**: one row per question in an attempt: the question, its position, the
student's answer (or blank), correct or not, points earned, time spent (ciphering
scoring needs this). **All reports
come from this table**: scores by topic, weak topics, "questions I've missed."

### Game

**points_ledger**: every time points are earned, add a row (who, how many, why, which
attempt). Total points = sum of rows. A ledger (instead of one running total) makes
weekly leaderboards easy and lets you see why someone has the points they do.

**daily_activity**: one row per student per day they practiced (in their team's time
zone). Streak = how many days in a row back from today.

**Leaderboard**: not a table; it's a query that adds up points per team member.

### Later phases (not built in Phase 1)

- `assignments` (Phase 2): coach assigns a set_template to a team with a due date.
- `badges`, `user_badges`, topic levels (Phase 2).
- `question_reports` (Phase 2): "this question looks wrong."
- `duels` (Phase 3): two attempts on the same question list.
- AI hint slot (Phase 3): an `ai_hints` table caching generated hints per question,
  so the same hint isn't paid for twice. Designed for now, not built.

## Who can see what (RLS summary)

| Data | Student | Coach / Admin |
|---|---|---|
| Questions | Verified only, from sources visible to their team | All of their team's, including unverified |
| Attempts & responses | Their own | Everyone on their team |
| Profiles | Display names of teammates | Their team's members |
| Leaderboard | Their team | Their team |
| Divisions, topics, templates | Read | Read + edit |
| Correct answers | Only after submitting that question/set | Always |
