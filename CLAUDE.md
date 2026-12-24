# CLAUDE.md: rules for every Claude Code session on this repo

This file is read automatically by Claude Code at the start of every session, on
every computer. Andy and Shawn both work through Claude Code, so these rules are
how the two of you (and your Claude Codes) stay consistent. Change it only through a
pull request that the other person reviews.

## What we're building

**FAMAT Trainer** is a gamified practice web app for our school's FAMAT (Florida Mu
Alpha Theta) math team. Students practice past and coach-written questions in
timed tests and free practice, earn points and streaks, and compete on a team
leaderboard. The coach sees who practiced and how they did.

- **Andy Li and Shawn Singh**: co-builders with equal say. Scope and priority decisions
  are made together. Roles (decided Dec 18, 2026, details in `docs/ROLES.md`): Andy
  owns accounts, teams and content (Role 1); Shawn owns the practice engine and game
  (Role 2). Task owners are in the `Who` column of `docs/ROADMAP.md`. Tasks can move
  between us; see "Git workflow" for how we avoid collisions.
- **Coach**: our math team coach and main coach user. (The docs say "Coach" instead of
  a name until Coach OKs having their name in a public repo.)
- Phase 1 must be usable at the first practice after winter break (**Jan 5, 2027**).
  Plan and estimates: `docs/ROADMAP.md`. Data model: `docs/DATA_MODEL.md`.
  FAMAT rules we've confirmed: `docs/FAMAT_RULES.md`.
- Phase 1 is one school, but **every user belongs to a school and team from day
  one** because other Florida schools may use it later.

## How Claude should work with us

Andy and Shawn are high school beginners. They understand coding conceptually but
are building their first real app.

1. **Explain as you go**, in plain words: what you're doing, why, and what any new
   concept means (database table, API route, migration, environment variable, etc.).
   Short explanations, not essays.
2. **Plan before anything big.** For any new feature, schema change, new dependency,
   or change touching more than a few files: describe the plan and wait for an OK.
3. **Ask instead of guessing** whenever the answer changes what gets built.
   **Never guess FAMAT rules** (scoring, timing, divisions, answer formats). Ask, or
   put the value in data marked as unverified.
4. Stay inside the task. If you notice something else worth doing, mention it; don't
   just do it.

## Tech stack

| Piece | Choice | What it does |
|---|---|---|
| Framework | **Next.js** (App Router) + **TypeScript** | Web pages and server code in one project. TypeScript catches many mistakes before the app runs. |
| Styling | **Tailwind CSS** | Styles written as short class names right in the page code. |
| Database | **Supabase** (Postgres) | Stores everything in linked tables. |
| Login | **Supabase Auth** | Email + password. No Google sign-in for now (see "Open decisions" in the roadmap). |
| File storage | **Supabase Storage** | Question images and diagrams. |
| Math | **KaTeX** | Renders LaTeX like `$\frac{1}{2}$` fast, on any device. |
| Hosting | **Vercel** (free Hobby plan) | Builds and serves the app; every PR gets a preview link. |

Prefer what's already installed. Ask before adding a new npm package, and
explain what it does and why we can't do without it.

## Coding rules

- **Mobile first.** Design every screen for a phone (about 375px wide) first, then
  iPad, laptop, Chromebook and school desktop. Tap targets at least 44px. No hover-only
  features.
- **Fast on weak devices and school Wi-Fi.** Keep pages light; no huge libraries for
  small jobs.
- **Math must render correctly.** Question text, choices and solutions are Markdown +
  LaTeX rendered with KaTeX. Never show raw LaTeX to students.
- **Themes through design tokens.** Never hard-code a color or font in a component.
  Use the theme variables (CSS variables wired into Tailwind). Phase 1 themes:
  "Notebook" (light: off-white paper, faint grid, dark ink, one blue accent) and
  "Chalkboard" (dark: navy, chalk-white text, yellow/teal accents), plus "match my
  device". More preset themes and a text-size setting come later. No free-form
  color or font pickers (they break readability and every screen would need testing in every combination).
- **Security is enforced in the database.** Every table has Supabase Row Level
  Security (RLS) policies so a user can only read and change what their role allows,
  even if the page code has a bug. Grading happens on the server, never in the
  browser (a student could otherwise see or fake answers). Never send correct answers
  to the browser before the student submits.
- **Schema changes only through migration files** in `supabase/migrations/`, committed
  in a PR. Never click-edit tables in the Supabase dashboard on the shared project,
  or Andy's and Shawn's databases drift apart.
- Small files, clear names, comments that explain *why*. Beginners must be able to
  read the code.
- Keep the app working on `main` at all times. Run `npm run lint` and `npm run build`
  before opening a PR.

## FAMAT content is data, not code

FAMAT rules vary between competitions and proctors. So **all of these live in database
tables and are editable by admins/coaches, never hard-coded**:

- Divisions: Algebra 1, Geometry, Theta (Algebra 2), Alpha (Precalculus), Mu (Calculus),
  Statistics. Middle schoolers compete in these same six; there are no middle school
  divisions. Coaches can add or rename divisions.
- Topics, difficulties, sources.
- Test formats: number of questions, time limit, scoring, one-at-a-time vs
  all-at-once, filters. Scoring comes in more than one shape: per answer (5/0/1
  for correct/wrong/blank), or by how fast you answer (ciphering: 12/8/4 by
  minute). Mock tests, topic tests, ciphering, speed, mental math, etc. are all
  **settings of one "timed set" engine**, stored as rows, not separate code paths.
- Starting values come from `docs/FAMAT_RULES.md` and go in `supabase/seed.sql`.
  Anything not confirmed in that file is marked `-- UNVERIFIED`. Never invent a rule
  that isn't in that file; ask.

**Questions**: every question has a division, one or more topics, a difficulty, a
source, and a `verified` flag. **Students only ever see verified questions.**
AI-generated questions start unverified until a person checks them.

**Question content stays out of the repo.** Questions come from the public FAMAT
test bank, our team-only materials (**never shared or advertised to other schools**),
Coach's materials, and AI drafts. **Never commit real question content to this repo**, in any form
(PDFs, CSV/JSON uploads, screenshots). Questions live only in the database. Example and
template upload files in the repo use made-up questions. Before any questions are offered
to other schools, ask FAMAT for permission, even for publicly downloadable tests.

**This repo is public.** Anyone can read every file and every commit, forever. Never
write in it which team-only materials we have, where they come from, or how much there
is. Those notes live only in `private-content/` (git-ignored) or a private shared doc.

**Question data work happens in the private `famat-trainer-data` repo** (converting
tests, counting topics, building topic lists). Read its `docs/data-plan.md` before any
work on question data. Nothing from that repo is ever copied here: no questions, no
counts, no filenames, no source names, and no topic names that come from team-only
materials (those topics are team-only too, so they're loaded into the database from the
private repo, not from `supabase/seed.sql`).

## Privacy rules (students are minors)

- Collect only: display name, email (for login), school, team, division, role.
  **No birthdates, phone numbers, addresses, photos, or other personal info.** Don't
  add a field to a user profile without both builders' OK.
- Some users are middle schoolers who may be under 13 (a US law, COPPA, applies).
  Before any middle schooler signs up, Coach must confirm how the school handles
  consent. Students join a team through a coach-provided invite code, not open sign-up.
- Leaderboards show display names only, and only to members of the same team.
- No analytics, ads, or third-party trackers. Don't send student data to any outside
  service (including AI APIs later) without both builders' explicit OK.
- Never log emails or answers to the browser console or server logs.

## Secrets

- Secrets (database keys, API keys) go in `.env.local`, which is git-ignored. Never
  in code, never in a commit, never in a PR description or chat message.
- `.env.example` lists the variable *names* with blank values and is committed.
- Anything prefixed `NEXT_PUBLIC_` is visible in the browser, so only the Supabase URL and
  the publishable/anon key may use it. The Supabase **secret / service_role key
  bypasses all security**: server-only, never `NEXT_PUBLIC_`.
- If a secret is ever committed, tell both builders immediately: rotate (replace) the key in
  Supabase, then clean it up. Deleting the line is not enough; it stays in Git history.
- Before every commit, check `git status` and the diff for secrets or `.env` files.

## Git workflow (two people, two computers)

**Always pull first.** Before starting anything:

```bash
git checkout main
git pull
```

**One feature per branch.** Name it `type/short-description`, for example
`feature/bulk-upload`, `fix/timer-rounding`, `docs/roadmap-update`.

```bash
git checkout -b feature/bulk-upload
```

**Commit small and often** with clear messages ("Add CSV parser for question upload").

**Open a pull request (PR)** when the feature works:

```bash
git push -u origin feature/bulk-upload
```

Then open the PR on github.com (or `gh pr create` if GitHub CLI is installed).
The PR description says what changed, how to test it, and any screenshots.

**Review before merging.** Andy reviews Shawn's PRs; Shawn reviews Andy's. GitHub
doesn't force this (the `main` rule requires 0 approvals), so it's up to us:

- **Code, database, security or dependency changes** (anything in `src/` or
  `supabase/`, `package.json`, config files): always wait for the other person's
  approval.
- **Changes to this file (CLAUDE.md)**: always wait for approval (see the top of this file).
- **Small docs-only PRs** (fixing typos, ticking roadmap boxes, claiming a task,
  notes): the author may merge without waiting, and tells the other person the same day.
  The other person can still comment after it's merged.
- When unsure, wait for review.

Claude doesn't decide on its own that a PR can skip review; the human does. Merge with
"Squash and merge," then delete the branch.

**Never push directly to `main`** (the only exception was the initial setup commit).
Claude must not commit to `main`, force-push, or merge a PR unless the human
explicitly asks in that session.

**Avoiding collisions:**
- Claim a task in `docs/ROADMAP.md` (put your name next to it) in a tiny PR or by telling
  the other person, before starting it.
- Only one person changes the database schema at a time. Say so before writing a
  migration.
- If your branch is getting old, update it from main: `git pull origin main` while on your branch.
- Merge conflicts: stop, show the human both versions, and explain them before resolving.

## Planned folder layout

```
src/app/            pages and routes (Next.js App Router)
src/components/     reusable UI pieces (QuestionView, Timer, MathText…)
src/lib/            shared logic (scoring, Supabase clients, CSV parsing)
supabase/migrations/  database schema changes, in order
supabase/seed.sql   starting data (divisions, topics, test formats), marked UNVERIFIED
docs/               ROADMAP.md, DATA_MODEL.md, FAMAT_RULES.md, other plans
private-content/    git-ignored: real test PDFs and upload files, never committed
```

## Definition of done for a feature

1. Works on a phone-sized screen and a laptop.
2. Math renders; no raw LaTeX visible.
3. RLS policies cover any new table; a student can't see another team's data or unverified questions.
4. No secrets, no real question content committed.
5. `npm run lint` and `npm run build` pass.
6. `docs/ROADMAP.md` checkbox ticked in the same PR.
