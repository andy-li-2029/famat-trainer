# FAMAT Trainer

A practice app for our school's FAMAT (Florida Mu Alpha Theta) math team. Students take real past
tests, practice by topic, and earn points on a team leaderboard. The coach sees which topics the
team needs help with.

**Live app:** [famat-trainer.vercel.app](https://famat-trainer.vercel.app) (you need our team's
invite code to make an account)

It's a website, so it works on phones, iPads, laptops and Chromebooks with nothing to install.

> **Status (Dec 29, 2026):** the app is live, and Phases 1 and 2 are built. The team starts using it
> at the first practice after winter break, planned for Jan 5, 2027. What's next is in
> [the roadmap](docs/ROADMAP.md#phase-3-after-phase-2-first-planned-for-spring-2027).

## What it does

**For students**
- **Tests:** timed 30-question individual and topic tests, as a random mix or a real past test in its
  original order, scored like FAMAT (+5 right, 0 wrong, +1 blank).
- **Ciphering:** one typed question at a time, 3 minutes each, worth 12, 8 or 4 points by the minute.
- **Practice:** untimed, filtered by division, topic, contest or difficulty, or focused on your
  weakest topics, missed questions or saved questions.
- **Daily FAMAT Problem:** one question per division each day, plus a separate **Daily AMC Problem**.
- **Help after you answer:** the correct answer, plus a solution and a "Teach me this" lesson for
  questions that have them.
- **Progress:** accuracy by topic, past tests, points, streaks, ten levels and a team leaderboard.
- **Your look:** ten themes, six fonts and three text sizes.

**For coaches**
- **Dashboard:** each division's topics, trends and most-missed questions, and who practiced this
  week. Coaches see totals, never a student's individual answers.
- **Question bank:** upload, edit and check questions. Students only see checked ones.
- **Team page:** the invite code, roles and members.

## How it's built

| Piece | What we use |
|---|---|
| Pages and server code | Next.js, React and TypeScript |
| Styling | Tailwind CSS |
| Database, login and pictures | Supabase (Postgres) |
| Math | KaTeX |
| Hosting | Vercel |

Three choices shape the rest:
- **The database enforces the rules.** It decides what each person can see, and it grades every
  answer, so a bug in a page can't leak answers or fake a score.
- **FAMAT's rules are data.** Divisions, time limits and scoring are rows in the database, so most
  changes don't need new code.
- **Student privacy comes first.** We store a display name, email, school, team, division and role,
  plus practice results. There are no ads or trackers.

**No real questions are in this repo.** They're only in our team's private database. The sample
upload file uses made-up ones.

## Who made it

Andy Li is the founder, project lead and only developer, and builds it with Claude Code, an AI coding
tool. Shawn Singh was an early contributor. [docs/ROLES.md](docs/ROLES.md) says who built what.

## Docs

- [CLAUDE.md](CLAUDE.md): the project rules for coding, privacy, secrets and Git. Read this first.
- [docs/ROADMAP.md](docs/ROADMAP.md): every task, what's done and what's next.
- [docs/DATA_MODEL.md](docs/DATA_MODEL.md): what the database stores and who can see it.
- [docs/FAMAT_RULES.md](docs/FAMAT_RULES.md): the contest rules the app follows.
- [docs/ROLES.md](docs/ROLES.md): who built what.
- [supabase/README.md](supabase/README.md): how to change or set up the database safely.

## Run it on your computer

You need [Git](https://git-scm.com), [Node.js](https://nodejs.org) 24 or newer, and access to our
Supabase project.

1. Download the code and its libraries:

   ```bash
   git clone https://github.com/andy-li-2029/famat-trainer.git
   cd famat-trainer
   npm install
   ```

2. Make your own settings file, which Git ignores:

   ```bash
   cp .env.example .env.local
   ```

3. In Supabase, open `famat-trainer-dev` → Project Settings → API Keys. Copy the project URL and the
   publishable key into `.env.local`. Leave `SUPABASE_SECRET_KEY` blank; the app doesn't use it.
   Never send keys by text, chat or email.

4. Start the app, then open http://localhost:3000. Press `Ctrl + C` to stop it.

   ```bash
   npm run dev
   ```

**Careful:** the live app uses this same database, so anything you change while running it locally is
real.

To try a change on your phone, open the Vercel preview link on its pull request.

## Check your work

| Command | What it checks |
|---|---|
| `npm run lint` | Common code mistakes |
| `npm run build` | That the app builds |
| `npm run test:db` | Who can see and change what, using made-up users in a throwaway database |
| `npm run test:answers` | How typed answers are read and compared, and the levels |

Every change goes on its own branch and through a pull request. The steps are in
[CLAUDE.md](CLAUDE.md#git-workflow).
