# Roles and credit

**Andy Li is the founder, project lead and only developer of FAMAT Trainer.** Since Dec 28, 2026,
Andy makes every decision and is responsible for all of it: the app, the database, the question
data, the accounts (GitHub, Supabase, Vercel), the roadmap, testing, and contact with Coach and
the team.

**Shawn Singh** was an early contributor and left the project in December 2026. His part is
listed below.

## How the roles changed

- **Dec 13, 2026:** Andy started the project. The first rules called Andy the project lead.
- **Dec 18:** the plan was an equal split by feature, before any code was written: Andy on accounts,
  teams and content, Shawn on the practice engine and game.
- **Dec 24-25:** Andy took over the test engine, free practice, results and device testing.
- **Dec 26:** titles changed to match the work: Andy as founder and project lead, Shawn as
  contributor.
- **Dec 28:** Shawn had left, and Andy became the only owner.

The full Dec 18 plan (task lists, hours and timelines) is in this file's Git history.

## Keeping the record

This is for college applications, so it has to match what anyone can check on GitHub.

1. **The record is GitHub plus this repo.** The `Who` and `Done` columns in `docs/ROADMAP.md` say
   who built each task and in which pull requests (PRs).
2. **Finished work keeps the name of whoever built it.**
3. **End-of-phase summary.** At the end of each phase, add a few lines below.
4. **Be honest about the AI.** Claude Code writes much of the code. Say so on applications ("built
   with Claude Code, an AI coding tool"). The work that's Andy's: deciding what to build, designing
   the data and screens, reviewing and testing every change, fixing what broke, and working with the
   coach and team. Andy should be able to explain how each feature works if an interviewer asks.

## What each person built

From the pull requests (PRs) merged by Dec 29, 2026. Update it at the end of each phase.

**Planning (Phase 0, Dec 13–20)**
- **Andy:** the project rules, first roadmap, data model, FAMAT rules and role plan. PRs #1–#5 here,
  and #1, #2, #3 and #5 in the archived repo.
- **Shawn:** Windows setup steps, his hours and his role choice (#4 in the archived repo). He also
  merged three of Andy's planning PRs there (#2, #3, #5).

**Phase 1**
- **Andy:** the database and its security rules (1.3), starting data (1.4), login (1.5), joining a
  team (1.6), team page (1.7), question upload and pictures (1.9), question bank (1.10), timed-test
  engine and mock tests (1.11), free practice (1.12), results (1.14), device testing (1.17), and the
  first deploy (1.1). PRs #9–#22, #25, #26 and #29–#34.
- **Shawn:** the app skeleton (1.1), themes, layout and navigation (1.2), question display with math
  (1.8), topic tests (1.13), points and streaks (1.15), and the leaderboard (1.16). PRs #6, #7, #8,
  #27 and #28.

**Phase 2, and the first two Phase 3 tasks (3.2, 3.10)**
- **Andy:** all of it: the coach dashboard (2.1, 2.2), topic accuracy (2.4), levels (2.5), solo
  ciphering (2.7), problem reports (2.9), more themes and fonts (2.10), daily problem (2.11), typed
  answers (2.12), saved questions (2.13), history (2.14), lessons (2.15), leaderboard splits and
  boards (2.16), leaderboard divisions and seasons (2.17), the levels page (2.18), weak-topic
  practice (3.2) and real past tests (3.10). PRs #23, #24, #35–#46, #50, #51 and #53–#56.

**Updates to these docs since Phase 1**
- **Andy:** PRs #47–#49, #52 and #57.

**Question data (private repo)**
- **Andy:** all of it. He gathered the tests and answer keys, agreed the rules with Coach, worked out
  what each test was, ran the conversion with Claude Code, built the topic lists, loaded the
  questions, read through many of them one by one, and decided how the rest get checked (with Claude
  Code, against the official keys). The steps are in `docs/ROADMAP.md`.

**Merged pull requests by Dec 29, 2026**

| | Andy | Shawn |
|---|---|---|
| This repo | 52 | 5 |
| Question data (private repo) | 129 | 0 |
| **Total** | **181** | **5** |

A pull request can be large or small, so these show who did the work, not exactly how much.
As of Dec 25, on the live app, every practice set, test and one-by-one question check was done from Andy's
account.

**Direction (Andy's account; it's in their messages, not on GitHub)**
- Andy started nearly every step, and Shawn's PRs came after Andy asked for them.
- Andy planned the work and gave Shawn step-by-step instructions for the tasks he built, including what
  to give Claude Code. This was in messages and in person. Shawn ran those tasks,
  made some of the choices (like the first points rules, #27), and opened the PRs.
