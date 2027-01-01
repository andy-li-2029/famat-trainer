# FAMAT rules (source of truth for seed data)

This file records the FAMAT rules the app is built on. The app never hard-codes them.
They become editable rows in the database (`supabase/seed.sql`), and this file is where
those starting values come from.

**Confirmed by Andy on Dec 13, 2026** unless marked otherwise. Proctors and
competitions vary in small ways, which is why every value stays editable.
If a rule here changes, update this file and the seed data in the same PR.

---

## Divisions

There are **six subject-based divisions**. Middle schoolers do **not** have separate
divisions; they compete alongside high schoolers in the same six, based on the math
course they're currently taking.

| Division | Course | Notes |
|---|---|---|
| Algebra 1 | Algebra 1 | Often middle schoolers |
| Geometry | Geometry | Often middle schoolers |
| Theta | Algebra 2 | |
| Alpha | Precalculus | |
| Mu | Calculus | |
| Statistics | Statistics | |

**No testing down (competitions only):** a student competes in the division matching
their current math class or higher, never below.

**In the app:** a student's profile has a "my division" default, but **they can practice
any division** (decided Dec 13, 2026). No-testing-down doesn't apply to practice.

## Individual tests and topic tests

| Setting | Value |
|---|---|
| Questions | 30, multiple choice A–E (E is often "None of These") |
| Time | 60 minutes |
| Scoring | **+5 correct, 0 wrong, +1 blank** |
| Question order | All 30 at once; you can skip around and go back |
| Calculators | Statistics tests mostly use them (Andy, Dec 27, 2026). The app shows a note on Statistics tests only |

Scoring and question order were confirmed by Andy on Dec 21, 2026. In recent years every
FAMAT test and Nationals use 5/0/1. The app uses it for **every** individual and topic
test, even older tests that were first scored +4/−1/0.

**Question numbers roughly show difficulty** (confirmed by Andy on Dec 24, 2026). Later
questions are generally harder, with exceptions: some test writers don't follow this, and
a test can have one or two easy questions late or one or two hard ones in the middle.

**Real past tests in the app** (decided Dec 27, 2026): one can be missing up to 5 questions, because
those had mistakes or aren't checked yet. It keeps the full 60 minutes, and the best score is 5 for
each question it has. That's our own choice, not a FAMAT rule.

**Topic tests** use the same format (30 questions, 60 minutes, same scoring) but cover
one topic. They appear almost only at **state and national conventions**, not regionals.

## Speed and mental math

Separate events given at nationals and sometimes at state convention. Not the same group
as individual tests. Format may vary between competitions.

| Event | Questions | Time | Answer type | Scratch work |
|---|---|---|---|---|
| Speed | 25 | 15 minutes | Free response | Allowed (Andy not 100% sure; may vary) |
| Mental math | 40 | 8 minutes | Free response | **Not allowed**: only final answers, no scratch marks or erasing |

**In the app:** "no scratch work" can't be enforced on a screen. Show it as an
instruction (honor system). Scoring for these two events: **not yet confirmed**.

## Ciphering

Fast-paced individual round, about 30 to 36 minutes in total.

- 10 to 12 questions, revealed **one at a time**.
- **Free response only** (exact answer, no multiple choice).
- **3-minute limit** per question. Points depend on the minute you hand in your answer:

| Submitted during | Points |
|---|---|
| Minute 1 | 12 |
| Minute 2 | 8 |
| Minute 3 | 4 |

- **Sliding scale:** the first minute in which anyone in the division gets the question
  right is worth 12, and the minutes after it step down from there:

| First correct answer came in | Minute 1 | Minute 2 | Minute 3 |
|---|---|---|---|
| Minute 1 | 12 | 8 | 4 |
| Minute 2 | none correct | 12 | 8 |
| Minute 3 | none correct | none correct | 12 |

- One answer per question, and a wrong answer scores **0**.
- There's a warning with 15 seconds left in each minute.
- Some rounds start with a **question 0**: a practice question that isn't scored.

The points and the sliding scale match the national convention's 2027 sponsor packet
(mualphatheta.org). The rest was confirmed by Andy on Dec 25, 2026.

**In the app** (decided Dec 13 and 25, 2026): ciphering is always typed, never multiple
choice. Solo practice always scores **12 / 8 / 4**, because there's no room of students to
compare against. The sliding scale applies only when a group takes ciphering together (3.9,
live group ciphering). Question 0 shows up only in untimed practice.

## Hustle (team event)

> Details below came from a web summary Andy pasted (AoPS wiki, LAMAO contest rules).
> **Double-check against FAMAT's official rules before building it.**

- **Team of 4**, usually cross-divisional: at nationals and standard conventions a team
  typically has at least one Theta student and at most one Mu student.
- At national conventions, students in Hustle can't also compete in Relay.
- **125 free-response problems** in one packet, all available from the start, split
  into **5 color-coded categories of 25**: Geometry, Algebra, Precalculus, Calculus,
  Statistics/Potpourri.
- **5 consecutive rounds**, typically 5 minutes each at nationals (up to 10 minutes at
  some regional conventions).
- At the end of each round, the team hands in its answer slips. **At most 5 slips per
  color per round.**
- Points per correct answer drop each round: **6, 5, 4, 3, 2** (rounds 1 to 5).
- **No penalty for wrong answers.** Over-submission: if a team hands in more than 5 slips
  of one color in a round, judges discard the highest-scoring slips first (exact rule
  to double-check).

**In the app** (decided Dec 13, 2026): **team version only, in Phase 3.** No solo version.

## Free-response answers

- Answers must be **exactly** in the requested form: right value, form and format.
  `0.1` when the question wants `1/10` is wrong.
- Fractions are usually **improper fractions**, but each question should say what format
  it wants.
- **Exact answers** are almost always preferred (e.g. `√2`, not `1.414`).
- **Never units.** Units are stated in the question; the answer is a bare number or expression.
- FAMAT's 2021-22 sponsor guide lists the accepted forms for team questions when the
  question doesn't ask for one: denominators rationalized, simplest radical form, and
  fractions, improper fractions or mixed numbers in simplest form.

**In the app** (decided Dec 25, 2026; replaces the Dec 13 rule): students type simple text
(`3/4`, `sqrt(2)/3`, `5pi`) with buttons for the symbols, and see it drawn as they type.
- If the question asks for a form, only that form counts.
- If it doesn't, any **simplified** form with the same value counts: `1/2`, `0.5`, and both
  `ln(4)` and `2ln(2)`. `2/4`, `√8`, `1/√2` and `3*4` are wrong, and the app says "right
  value, but not simplified."
- A rounded decimal is a different value, so `1.414` is wrong for `√2`.
- Order never matters: `√2 - 1` and `-1 + √2` are the same. So are `3 or 5` and `5 or 3`.
  A point like `(3, 4)` keeps its order. So do three or more capital letters, like `PRQ`.
- Units get a message asking to leave them out, not a wrong answer. Degree and dollar signs
  are ignored, so `20°` is `20`.
- `f(x) =`, `y' =` or `x =` in front can be left out, but not mixed up with another one.
- Intervals join with `∪` (or a capital U). A matrix is `[1, 2; 3, 4]`, a vector is
  `<1, 2>`, a time is `6:00 PM`, and a log with a base is `log_2(7)`.

## Where questions come from

| Source | What we have | Sharing |
|---|---|---|
| Public FAMAT test bank | State convention tests 2016 onward; all regular-season tests (regionals, statewides) 2022–2026; 2025 nationals | Public online. Fine for our team. |
| Team-only materials | Details kept in `private-content/`, not in this public repo | **Our team only.** Don't advertise or share with other schools. |
| Coach's materials | | Team only |
| AI-generated | | Unverified until a person checks |

**Before offering any questions to other schools (Phase 3):** being publicly
downloadable doesn't mean we have permission to republish questions in our app. Ask
FAMAT first, and never include team-only materials.

---

## Still open

1. **Topic list per division.** Done for Alpha, Theta, Mu and Statistics, and loaded from the private
   data repo. Algebra 1 and Geometry are left.
2. Scoring for speed and mental math.
3. Whether Relay (a team event at nationals) should be in the app.
