# Roles (decided Dec 18, 2026)

**Titles since Dec 26, 2026: Andy is the founder and project lead, and Shawn is a contributor.** The
first plan was an equal split. The work didn't turn out that way, so the titles follow the work (see
"Credit" below). For the features, we picked Option A (split by feature).
This file spells it out: what each role owns, what you'd learn, when each piece is
due, and how credit is recorded. Task owners are in the `Who` column of
`docs/ROADMAP.md`.

| Role | Person |
|---|---|
| Role 1: Accounts, Teams & Content | Andy |
| Role 2: Practice Engine & Game | Shawn |

This is a starting split, not a contract. If one of us is ahead or stuck, we move
tasks between us, and update the `Who` column in the same PR (see "Credit" below).
**The task lists below are the Dec 18 plan.** What really happened is in `docs/ROADMAP.md` and in
"What each person built" at the end.

---

## How the split works

- **Role 1 owns the admin and coach side**: how people get in, how teams are run, and
  how questions get into the app and get checked.
- **Role 2 owns the student side**: everything a student touches while practicing,
  from the question on screen to the score, points and leaderboard.
- Each role owns whole features, from the database to the screen, so you rarely wait
  on each other and you each learn every layer of a real app.

### Planned to build together (the Dec 18 plan was equal credit)

| # | Task | Hours | Why together |
|---|---|---|---|
| 1.1 | Project skeleton + first deploy | 3 | You both need to understand the base everything sits on |
| 1.3 | Database schema v1 + security rules (RLS) (**built by Andy, Dec 21**) | 4 | The schema shapes both roles' features; design it as a pair |

Do these on a call or in person, taking turns driving (one types, one reviews live).
Task 1.4 (seed data) goes to Role 1 because it comes straight from the topic list.

---

## Role 1: Accounts, Teams & Content

**One-line summary:** built sign-in, team management and the question pipeline,
and led the effort to load and verify the team's question bank.

### Phase 1 tasks (by Jan 5, 2027)

| # | Task | Hours |
|---|---|---|
| 1.4 | Seed data: divisions, topics, test formats | 1 |
| 1.5 | Login: email/password, sign-out, password reset | 4 |
| 1.6 | Onboarding: display name, invite code, pick division | 2 |
| 1.7 | School/team admin: create team, invite code, coach/admin roles | 2 |
| 1.9 | Bulk upload: CSV/JSON template, validate, preview, import, images | 6 |
| 1.10 | Question bank admin: search, edit, verify/unverify | 3 |
| 1.17 | Half of device testing | 2.5 |
| | **Own code** | **20.5** |
| | Plus shared 1.1 + 1.3 | 7 |
| | **Total code, with the usual 1.3x overrun** | **~36** |

**Plus content lead (not code, not in the hours above, roughly 15+ hours):**
- Topic list per division (with Claude's help; needed before 1.4).
- Turning test PDFs into upload files with Claude Code, kept in `private-content/`.
- Checking answers and marking questions verified, with Coach's help.
- Goal for Jan 5: enough verified questions for at least one full mock test in the
  divisions most of the team competes in (decide which with Coach).

### Phase 2 and 3 (spring 2027)

2.1 + 2.2 coach dashboard, 2.3 assignments with due dates, 2.9 "report a problem"
queue, 3.4 AI question drafting + verify queue, 3.6 multi-school sign-up,
3.7 privacy review before other schools join. Ongoing content work all year.

### Skills you'd learn

- Designing database tables and **Row Level Security**: making sure a student can only
  see their own team's data, enforced by the database itself.
- **Authentication**: email + password, password resets, and
  sending emails through an outside service.
- **Role-based access**: student vs. coach vs. admin, invite codes.
- **Data pipelines**: parsing and validating CSV/JSON, file and image storage, clear
  error messages when an upload is wrong.
- **Privacy for minors**: what COPPA is and how the app avoids collecting what it
  doesn't need.
- **Working with a real stakeholder** (Coach) and running an AI-draft +
  human-check workflow for content.

### Timeline

| Dates | Work |
|---|---|
| Dec 18–21 | Finish Phase 0. Pair on 1.1 + 1.3. Start topic list. |
| Dec 22–23 | Topic list done → 1.4 seed data. Start 1.5 login. |
| Dec 24–28 | 1.5 login, 1.6 onboarding, 1.7 team admin. Start converting PDFs. |
| Dec 29–Jan 1 | 1.9 bulk upload, 1.10 question bank. **Dec 30: cut-line check.** |
| Jan 2–4 | Load and verify questions. Device testing (1.17) with Role 2. |
| Jan 5 | First practice. |

---

## Role 2: Practice Engine & Game

**One-line summary:** built the practice and timed-test engine students use every
day, the math display, the themes, and the points, streaks and leaderboard.

### Phase 1 tasks (by Jan 5, 2027)

| # | Task | Hours |
|---|---|---|
| 1.2 | Theme tokens, Notebook + Chalkboard themes, layout, mobile nav | 2 |
| 1.8 | Question display: KaTeX math, images, choices A–E | 2 |
| 1.11 | Timed-set engine: timer, save answers, submit, server-side scoring (**moved to Andy, Dec 24**) | 6 |
| 1.12 | Free practice with filters (**moved to Andy, Dec 24**) | 3 |
| 1.13 | Mock test and topic test presets | 2 |
| 1.14 | Results screen (**moved to Andy, Dec 24**) | 2 |
| 1.15 | Points and daily streaks | 2 |
| 1.16 | Team leaderboard | 2 |
| 1.17 | Half of device testing (**done by Andy, Dec 25**) | 2.5 |
| | **Own code** | **23.5** |
| | Plus shared 1.1 + 1.3 | 7 |
| | **Total code, with the usual 1.3x overrun** | **~40** |

### Phase 2 and 3 (spring 2027)

2.12 free-response input, 2.7 ciphering, 2.8 speed + mental math, 2.4 weak-topic
report, 2.5 levels, 2.6 badges, 2.10 more themes + text size, 2.11 Problem of the
Day, 3.1 async duels, 3.2 adaptive practice, 3.3 AI hints.
(**Built by Andy, Dec 25:** 2.4, 2.7, 2.10, 2.11, 2.12 and 3.2.)

### Skills you'd learn

- **Building screens in React/Next.js** that work on a phone first, then iPad,
  Chromebook and desktop.
- **Design systems**: theme tokens (CSS variables) so one switch changes every color.
- **Math rendering** with KaTeX.
- **Server-side grading and security**: why correct answers never reach the browser
  before submitting, and how to stop a student from faking a score.
- **State and timers**: a test that survives a page refresh or a Wi-Fi drop.
- **Config-driven engines**: one engine that runs mock tests, topic tests, ciphering
  and speed rounds from settings stored as data.
- **Game design**: points, streaks and leaderboards that motivate the whole team,
  not just the top 3.

### Timeline

| Dates | Work |
|---|---|
| Dec 18–21 | Finish Phase 0. Pair on 1.1 + 1.3. |
| Dec 22–23 | 1.2 themes, 1.8 question display (Role 1's upload preview needs it). |
| Dec 24–28 | 1.11 timed-set engine (**moved to Andy, Dec 24**). |
| Dec 29–Jan 1 | 1.13 presets, 1.14 results (**moved to Andy, Dec 24**), 1.12 free practice (**moved to Andy, Dec 24**). **Dec 30: cut-line check.** |
| Jan 1–2 | 1.15 points + streaks, 1.16 leaderboard. |
| Jan 2–4 | Device testing (1.17) with Role 1, bug fixes. |
| Jan 5 | First practice. |

---

## Hours check (be honest about this on the call)

Available over break: Andy ~50 hours, Shawn ~30 hours.

| | Role 1 | Role 2 |
|---|---|---|
| Code, with overrun | ~36 | ~40 |
| Content work | ~15+ | 0 |
| **Total** | **~51+** | **~40** |

- Role 1 is about 51 hours and Role 2 about 40. **Whoever has ~30 hours will be short
  in either role**, so decide on the call:
  - **Swing tasks**: 1.15 points/streaks and 1.16 leaderboard (~5h with overrun) go to
    whoever is ahead on Dec 30. If nobody is, they slip to the first week of January.
    The app works for practice without them.
  - The cut line in `docs/ROADMAP.md` saves about 6 more hours.
  - Teammates and Coach can help check questions, which shrinks content work.
- **Fit to think about:** Role 1 suits whoever knows the FAMAT tests and has the PDFs,
  and its content work can be done in small chunks. Role 2 is mostly one long, focused
  task (the engine) that everything students do depends on.

---

## Ongoing responsibilities

| Responsibility | What it means | Who |
|---|---|---|
| Content lead | Topic list, uploads, verification, FAMAT rule checks | Andy (Role 1) |
| Coach & team contact | Talks to Coach, collects feedback and bug reports | Andy (Role 1) |
| Roadmap keeper | Keeps `docs/ROADMAP.md` current, runs the Dec 30 cut-line check | Andy (first planned for Shawn) |
| Testing lead | Organizes device testing (phones, iPads, Chromebooks, school PCs) | Andy (first planned for Shawn) |
| Accounts owner | Owns the Supabase/Vercel/Google accounts, invites the other | Andy (already set up GitHub) |

---

## Credit: how we'll know who did what

This is for college applications in two years, so the record has to be clear and
written down now, not remembered later.

1. **Titles follow the work.** Changed Dec 26, 2026. Andy asked Shawn, who was neutral and left the
   decision to Andy.
   - **Andy: founder and project lead.** He started the project on Dec 13, 2026, wrote its first
     rules, plan and data model, set up and runs the GitHub, Supabase and Vercel accounts, and built
     most of the app and all of its question data.
   - **Shawn: contributor.** He joined in the first week and built the app skeleton, themes and
     navigation, math display, topic tests, points and streaks, and the first leaderboard.
   - **Before this:** the first project rules (Dec 13) called Andy the project lead. The Dec 18 plan
     called both "co-founders" with equal say, before any code was written. By Andy's account, that
     was Shawn's request. The numbers behind the change are under "What each person built".
2. **The record is GitHub plus this repo.**
   - The `Who` column in `docs/ROADMAP.md` says who owned each task.
   - Each pull request shows who wrote it and who reviewed it.
   - 1.1 is the only task both of us built.
   - If a task changes hands, update the `Who` column in the same PR. The record
     follows the work.
3. **Commits must carry your own name.** Git stamps every commit with the name and
   email set on that computer. Each person runs this once, with their own GitHub
   name and email:
   ```bash
   git config --global user.name "your-github-username"
   git config --global user.email "the-email-on-your-github-account"
   ```
   Check it with `git log -1 --format='%an <%ae>'` after your next commit.
4. **End-of-phase summary.** At the end of each phase, add a few lines under
   "What each person built" below. Two minutes now saves an argument later.
5. **Be honest about the AI.** Claude Code writes much of the code. Say so on
   applications ("built with Claude Code, an AI coding tool"). The work that's yours:
   deciding what to build, designing the data and screens, reviewing and testing
   every change, fixing what broke, and working with the coach and team. Each of you
   should be able to explain how your own features work if an interviewer asks.

## What each person built

From the pull requests (PRs) merged by Dec 25, 2026. Update it at the end of each phase.

**Planning (Phase 0, Dec 13–20)**
- **Andy:** the project rules, first roadmap, data model, FAMAT rules and role plan. PRs #1–#5 here,
  and #1, #2, #3 and #5 in the archived repo.
- **Shawn:** Windows setup steps, his hours and his role choice (#4 in the archived repo). He also
  merged three of Andy's planning PRs there (#2, #3, #5).

**Phase 1**
- **Andy:** the database and its security rules (1.3), starting data (1.4), login (1.5), joining a
  team (1.6), team page (1.7), question upload and pictures (1.9), question bank (1.10), timed-test
  engine and mock tests (1.11), free practice (1.12), results (1.14), device testing (1.17), and the
  first deploy (1.1). PRs #9, #11–#22, #25, #26 and #29–#34.
- **Shawn:** the app skeleton (1.1), themes, layout and navigation (1.2), question display with math
  (1.8), topic tests (1.13), points and streaks (1.15), and the leaderboard (1.16). PRs #6, #7, #8,
  #27 and #28.

**Phase 2 so far (and 3.2)**
- **Andy:** the coach dashboard (2.1, 2.2), topic accuracy (2.4), levels (2.5), solo ciphering (2.7), problem reports (2.9), more themes and fonts
  (2.10), daily problem (2.11), typed answers (2.12), saved questions (2.13), history (2.14), lessons
  (2.15), leaderboard splits and boards (2.16), leaderboard divisions and seasons (2.17) and weak-topic practice (3.2). PRs #23, #24, #35–#46, #50 and #51.

**Question data (private repo)**
- **Andy:** all of it. He gathered the tests and answer keys, agreed the rules with Coach, worked out
  what each test was, ran the conversion with Claude Code, built the topic lists, loaded the
  questions, read through many of them one by one, and decided how the rest get checked (with Claude
  Code, against the official keys). The steps are in `docs/ROADMAP.md`.

**Merged pull requests by Dec 25, 2026**

| | Andy | Shawn |
|---|---|---|
| This repo | 42 | 5 |
| Question data (private repo) | 118 | 0 |
| **Total** | **160** | **5** |

A pull request can be large or small, so these show who did the work, not exactly how much.
On the live app, every practice set, test and one-by-one question check so far was done from Andy's
account.

**Direction (Andy's account; it's in their messages, not on GitHub)**
- Andy started nearly every step, and Shawn's PRs came after Andy asked for them.
- Andy planned the work and gave Shawn step-by-step instructions for the tasks he built, including what
  to give Claude Code. This was in messages and in person. Shawn ran those tasks,
  made some of the choices (like the first points rules, #27), and opened the PRs.

---

## Option B: split by layer (considered, not recommended)

One person does backend (database, security, login, scoring), the other frontend
(themes, screens, math display). Downside: the frontend person often waits on the
backend person, and each of you only learns half the app.
