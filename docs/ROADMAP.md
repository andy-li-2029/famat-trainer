# Roadmap

Hours are rough and assume Claude Code writes most of the code while you plan,
review, test and fix. Testing, learning and "why is this broken" time is included.
Beginner projects usually run 1.3 to 1.5 times over estimates, so treat any total near your available
hours as **over budget**.

**Owner:** Andy owns every open task (since Dec 28, 2026). Tick the box in the same PR that
finishes the task.

**Who did what:** `Who` is whoever built the task, not who it was first planned for. `Done` is the
date it was merged (Florida time) and its pull requests, so every line can be checked on GitHub.
A summary is in [ROLES.md](ROLES.md).

---

## Phase 0: Setup (started Dec 13, 2026)

- [x] Pick stack, write CLAUDE.md, README, ROADMAP, DATA_MODEL
- [x] Andy: add Shawn as a GitHub collaborator
- [x] GitHub: allow squash merging only, auto-delete merged branches
- [x] Shawn: install Git, Node.js, Claude Code and GitHub CLI; clone the repo (README steps 1–3)
- [x] Shawn: review the roles PR (first review)
- [x] Both: decide roles in `docs/ROLES.md`: Andy is Role 1, Shawn is Role 2 (Option A, split by feature)
- [x] Andy: create Supabase organization + `famat-trainer-dev` project, invite Shawn
      (the `-prod` project comes later, at the first real launch)
- [x] Both: decide **hosting**: public GitHub repo with fresh history + Vercel (see "Open decisions")
- [x] Both: decide **sign-in methods**: email + password (see "Open decisions")
- [x] Vercel account + connect the repo: done together during task 1.1
- [ ] Coach: confirm the school's consent process for under-13 students (COPPA)
- [x] Andy: answer the open FAMAT questions. Recorded in [FAMAT_RULES.md](FAMAT_RULES.md)
- [x] Andy: settle the topic list per division (worked out in the private data repo). Done and loaded for all six divisions

---

## Phase 1: First practice after break (target Jan 5, 2027)

Budget: ~50 hours from Andy plus ~30 from Shawn (~10 hrs/week over break), about 80 total.

| ✓ | # | Task | Hours | Who | Done |
|---|---|---|---|---|---|
| [x] | 1.1 | Project skeleton: Next.js + TypeScript + Tailwind, `.env.example`, first deploy to Vercel | 3 | Shawn (skeleton) + Andy (deploy) | Dec 20 (#6, #9) |
| [x] | 1.2 | Theme tokens + Notebook (light) and Chalkboard (dark) themes, base layout, mobile nav | 2 | Shawn | Dec 20 (#7) |
| [x] | 1.3 | Database schema v1 (migrations) + Row Level Security policies | 4 | Andy | Dec 21 (#11) |
| [x] | 1.4 | Seed data from FAMAT_RULES.md: 6 divisions, mock/topic test formats (topics load from the private data repo, not `seed.sql`) | 1 | Andy | Dec 21 (#12) |
| [x] | 1.5 | Login: email/password, sign-out, password reset | 4 | Andy | Dec 21 (#13), changed Dec 24 (#18) |
| [x] | 1.6 | Onboarding: display name, join team with invite code, pick division | 2 | Andy | Dec 22 (#14) |
| [x] | 1.7 | Team admin: show/replace/close invite code, set coach role, remove or restore a member (making a school + team stays in SQL, see `supabase/README.md`; the form moved to 3.6) | 2 | Andy | Dec 24 (#17) |
| [x] | 1.8 | Question display component: KaTeX, images, multiple choice A–E (free-response input is 2.12) | 2 | Shawn | Dec 20 (#8) |
| [x] | 1.9 | Bulk upload: CSV/JSON template, validate, preview, import; images by filename | 6 | Andy | Dec 22–25 (#15, #33, #34) |
| [x] | 1.10 | Question bank admin page: search, edit one question, verify/unverify | 3 | Andy | Dec 22 (#16) |
| [x] | 1.11 | Timed-set engine: start set, timer, save answers, submit, server-side scoring | 6 | Andy | Dec 24 (#19, #20, #21) |
| [x] | 1.12 | Free practice with filters (division, topic, difficulty, source, missed before). Difficulty = question number on the original test: 1–10, 11–20, 21–30 (see DATA_MODEL.md). Source = a contest (picking one test moved to 3.10): regionals and statewides are grouped by month, because the month decides the topics. Students also pick how many (5 to 30, or unlimited) and the order (mixed, or easy to hard) | 3 | Andy | Dec 24–25 (#25, #26, #30, #32) |
| [x] | 1.13 | Mock test and topic test as presets of the engine (mock test done with 1.11; topic test picker built, and topics show up once they're loaded and questions are tagged) | 2 | Shawn | Dec 24 (#28) |
| [x] | 1.14 | Results screen: right/wrong, correct answer, solution, score breakdown | 2 | Andy | Dec 24 (#22) |
| [x] | 1.15 | Points and daily streaks (Andy changed the point values to match FAMAT scoring on Dec 25, #29) | 2 | Shawn | Dec 24 (#27) |
| [x] | 1.16 | Team leaderboard (this week + all time) | 2 | Shawn | Dec 24 (#27) |
| [x] | 1.17 | Testing on phone, iPad, Mac; bug fixes (Chromebook and school computers not tried yet) | 5 | Andy | Dec 25 (by hand, no PR) |
| | | **Total code work** | **51** | | |

### Honest assessment (written before building started)

**Phase 1 as written is about 51 hours of code work against ~80 hours available (Andy ~50, Shawn ~30; Shawn has since left).** With the usual 1.3 to 1.5 times overrun that's 66 to 77 hours, so there's little buffer, and content work (below) isn't counted.
(FAMAT individual and topic tests are all multiple choice, so typing free-response
answers moved to Phase 2. Bulk upload in 1.9 still accepts free-response questions so
they can be loaded early.)
It's doable only with both of you putting in real hours. Three things to know:

1. **The biggest risk isn't code, it's content.** A 30-question mock test needs at
   least 30 *verified* questions per division, and topic tests need more per topic.
   Typing questions in LaTeX is slow (often 3 to 5 minutes each). **Start building
   the question spreadsheet now, in parallel with coding**, ideally with Coach's
   help. This is not counted in the 51 hours.
   **Content shortcut:** you have the public FAMAT test bank as PDFs. Claude Code can
   read a PDF on your laptop and draft the upload file (questions in LaTeX, answer key,
   division, source), which you then check and mark verified. That's much faster than
   typing. Keep those files in the `private-content/` folder, which Git ignores.
2. **The engine (1.11) holds up everything students do.** Mock tests, results, points and
   the leaderboard all need it, so it comes first.
3. **Cut line.** If you're behind on **Dec 30**, cut these in this order (the app is still
   useful without them):
   - 1.12 "missed before" filter → Phase 2 (saves ~1h)
   - 1.16 leaderboard "this week" view → all-time only (saves ~1h)
   - 1.9 image upload in bulk → add images one at a time in 1.10 (saves ~2h)
   - 1.10 question editing → fix mistakes by re-uploading (saves ~2h)

**Not in Phase 1** (moved, as you asked): coach dashboard, ciphering, speed, mental math,
free-response answer input, levels, badges, duels, Hustle, AI anything, multi-school sign-up.

---

## Question data: started Dec 19, 2026, alongside Phase 1

The app is empty without questions, and this is the largest piece of work outside this repo. It
happens in a private repo, because the questions are only for our team. This table says what was done
without saying what's in it. By Dec 29, 2026 that repo had **129 merged pull requests, all by Andy**.

| ✓ | Task | Who | Done |
|---|---|---|---|
| [x] | Gather the tests and answer keys (by hand, without AI) | Andy | before Dec 19 and ongoing |
| [x] | Agree with Coach how the questions may be used, and write the data plan | Andy | Dec 19 |
| [x] | List what we have, and work out what each test and code means | Andy | Dec 20 |
| [ ] | Convert the tests into questions the app can use, checked against the answer keys (with Claude Code) | Andy | started Dec 20, ongoing |
| [x] | Topic lists for Alpha, Theta, Mu and Statistics, and a topic on nearly every question loaded | Andy | Dec 25–27 |
| [ ] | Load the questions into the app. Alpha, Theta and Mu are in; Statistics is still being added | Andy | started Dec 22, ongoing |
| [ ] | Check questions and mark them verified. Students only see verified ones. Every answer was compared with the official key: Claude solved each question first, then the two were compared. Andy read through many of the questions one by one, and on Dec 26 a second blind check of a random sample found no wrong answers, so Andy approved the rest that matched the key as one batch. What's left is checked by hand | Andy | ongoing |

---

## Phase 2: built Dec 24–27, 2026 (first planned for January – February 2027)

| ✓ | # | Task | Hours | Who | Done |
|---|---|---|---|---|---|
| [x] | 2.1 | Coach dashboard: every division side by side, who practiced this week, trends over time, and a page for each student (topics first, mock scores closed at the bottom) | 5 | Andy | Dec 26 (#50) |
| [x] | 2.2 | Coach dashboard: topics (division and student), most-missed questions, and what came up most on past contests | 3 | Andy | Dec 26 (#50) |
| [x] | 2.4 | Weak-topic report for students (accuracy by topic, with a graph) | 4 | Andy | Dec 25 (#36) |
| [x] | 2.5 | Levels: ten, from Fingers to Human Calculator, from all the points someone has ever earned (it was going to be a level for each topic) | 3 | Andy | Dec 26 (#51) |
| ~~cut~~ | 2.6 | Badges. Dropped Dec 26: with points, streaks, levels and the leaderboard, it was too much to keep track of | 0 | | |
| [x] | 2.7 | Ciphering (solo): one question at a time, 3-minute limit, 12/8/4 points by minute | 4 | Andy | Dec 25 (#45) |
| [x] | 2.9 | "Report a problem with this question" button + coach review queue | 2 | Andy | Dec 25 (#35) |
| [x] | 2.10 | More preset themes (10 in all), 6 fonts and 3 text sizes | 2 | Andy | Dec 25 (#38, #39) |
| [x] | 2.11 | Daily problem: one question per division each day | 2 | Andy | Dec 25 (#40) |
| [x] | 2.12 | Free-response input: symbol buttons, live preview, and checking that accepts any simplified form unless the question asks for one (see FAMAT_RULES.md). Untimed ciphering practice, and typed questions in uploads and the question bank | 3 | Andy | Dec 25 (#43, #44) |
| [x] | 2.13 | Saved questions: save any question you've answered, sort them into your own folders, practice only those | 3 | Andy | Dec 25 (#41) |
| [x] | 2.14 | History: all past tests with scores, a graph of mock test scores, and how many questions you've solved | 2 | Andy | Dec 25 (#37) |
| [x] | 2.15 | "Teach me this": lessons and step-by-step explanations, uploaded and checked by a person | 4 | Andy | Dec 24 (#23, #24) |
| [x] | 2.16 | Leaderboard splits and boards: tap a name to see where their points came from, one board for each kind, and a daily problem count (this week's days on Home, most solved on its own board) | 3 | Andy | Dec 25 (#46) |
| [x] | 2.17 | Leaderboard by division (switch divisions on and off), one dropdown for the boards, and "This season" (from August 1) in place of "All time" | 2 | Andy | Dec 26 (#51) |
| [x] | 2.18 | Levels page: all ten levels with their icons and points, and where you are, linked from Home and the leaderboard | 1 | Andy | Dec 27 (#55) |
| | | **Total** | **43** | | |

**Order and scope (Andy, Dec 25, 2026).** The aim was to finish Phase 2 over winter break, for Mu,
Alpha and Theta, plus Statistics if there were enough questions. There were, so Statistics is in too.

1. Everything is built. Badges (2.6) were dropped on Dec 26.
2. After break, ask before changing them: Coach about the dashboard, the team about levels and the leaderboard.
3. Weak-topic practice (3.2) moved up from Phase 3 and is done. Assigned practice (2.3) and speed and
   mental math (2.8) moved to Phase 3. Moved tasks keep their old numbers.

---

## Phase 3: after Phase 2 (first planned for spring 2027)

| ✓ | # | Task | Hours | Who | Done |
|---|---|---|---|---|---|
| [x] | 3.2 | Weak-topic practice: "Focus on my weak topics" in practice picks about 7 of every 10 questions from your 3 weakest topics | 5 | Andy | Dec 25 (#42) |
| [x] | 3.10 | Real past tests: on Tests, pick a random mix or a whole real test (individual, topic or ciphering), in its own order. One form instead of three. A retake only pays for questions you hadn't gotten right yet that season | 4 | Andy | Dec 27 (#56) |
| [x] | 3.11 | AMC 10 and AMC 12: a FAMAT/AMC switch on Tests and Practice, real AMC tests, a daily AMC problem and its own leaderboard column. In three PRs: database, pages, daily problem | 8 | Andy | Jan 1, 2027 (#59, #60, #61) |
| [x] | 3.12 | Lessons page: long lessons by division and topic that everyone on the team can browse, with drawings inside the text. Each one stays hidden until Andy checks it. Also a "Calculator allowed" note on Statistics tests, and search engines are asked not to list the site | 4 | Andy | Jan 1, 2027 (#63) |
| [x] | 3.13 | A Learn tab for your topics and lessons, which used to be at the bottom of Home. The leaderboard shows this season only. Practice tests can be taken whole on Tests, listed as "Prep tests" | 2 | Andy | Jan 1, 2027 |
| [x] | 3.14 | App icon for the browser tab and for phones and iPads that add the site to the home screen | 1 | Andy | Jan 1, 2027 |
| [ ] | 3.5 | Bowl / team rounds (shared team screen, team answer). Needs Coach's OK first | 12 | | |
| [ ] | 3.9 | Live group ciphering with the sliding scale. Needs Coach's OK first | 6 | | |
| [ ] | 3.1 | Async duels: challenge a teammate, both take the same 5 questions, compare | 8 | | |
| [ ] | 3.8 | Hustle (team of 4): 125-problem packet, 5 rounds, 6→2 points, 5-per-color cap | 12 | | |
| [ ] | 2.8 | Speed (25 in 15 min) and mental math (40 in 8 min) as engine presets | 2 | | |
| [ ] | 2.3 | Assign practice sets to the team with a due date; student "assigned" list. Only if Coach asks for it | 5 | | |
| [ ] | 3.3 | AI hints/explanations on request (needs paid API + Andy's OK on cost and privacy) | 8 | | |
| [ ] | 3.4 | AI question drafting → lands unverified → human verify queue | 6 | | |
| [ ] | 3.6 | Multi-school: form to create a school + team, school sign-up, coach approval, question sharing rules | 10 | | |
| [ ] | 3.7 | Privacy review before any other school joins (consent, data deletion requests) | 3 | | |
| | | **Total** | **87** | | |

**Order (Andy, Dec 25, 2026).** Phase 2 is done, and so are 3.2, 3.10, 3.11, 3.12 and 3.13. What's left:

1. Team rounds in live rooms (3.5) and live ciphering (3.9), if Coach says they'd be useful.
2. Then duels (3.1), Hustle (3.8), and speed and mental math (2.8).
3. Not planned for now: AI features (3.3, 3.4) and other schools (3.6, 3.7).
4. Ideas for later, not started: AMC 8 (once Andy has the tests and keys) and AIME (needs its own answer type, a number from 000 to 999).

**Flags:**
- **Real-time duels** (both players live at the same moment) are much harder: roughly
  20+ hours and more things that break on school Wi-Fi. Build async duels first; go
  real-time only if people love them.
- **Bowl rounds, Hustle and live ciphering** all need several devices to stay in sync.
  Build that "live session" machinery once, then reuse it for all three. The 72 hours left in
  Phase 3 are more than one spring holds: pick the 3 to 4 tasks the team wants most.
- **AI hints** cost money per use and send question text to an outside company. Fine for
  question text, but never send student names or emails.

---

## Fun ideas (suggested before Phase 1)

1. **Problem of the Day** (built as the daily problem, 2.11, with one question per division): one question for the whole team each day; answering it
   keeps your streak alive. Cheap to build, gives everyone a reason to open the app daily.
2. **Team boss battle**: each week the team has a shared goal ("answer 500 questions
   correctly"). Everyone's practice chips away at the boss's health bar. Rewards effort
   from all students, not just the top 3 on the leaderboard.
3. **Unlockable themes** (not done: all ten themes are open to everyone): extra color themes unlock
   at certain levels, which gives levels a visible reward.

**What I'd cut or delay** (written before Phase 1; badges have since been dropped, and the all-time
board became a season board): points + levels + badges + streaks + leaderboard is a lot
of overlapping reward systems. Keep points, streaks and leaderboard (Phase 1); keep
levels and a *small* badge set (Phase 2); make duels async; treat bowl rounds as
"if there's time." Also consider a weekly leaderboard reset so newer students can
actually win sometimes; an all-time board that the same 3 people always top
discourages everyone else.

---

## Open decisions

1. **Hosting: decided Dec 18, 2026.** Vercel's free Hobby plan won't deploy a
   *private* repo's commits from anyone but the account owner, so we made the repo
   **public**. Safe because no secrets, student data or questions are ever in the repo.
   Old versions of files stay visible in Git history and old PRs, so the public repo
   started fresh from one cleaned commit. The earlier history (PRs #1–#5) is kept in
   the private, archived `famat-trainer-archive` repo as our record.
   (Rejected: private repo on Cloudflare, more setup; Vercel Pro, $20/month.)
2. **Sign-in methods: decided Dec 18, changed Dec 24, 2026.** **Email + password** for
   everyone. The sign-up page asks for a personal email, but any email works. **No Google
   sign-in for now:** everyone would still need email + password + code first, it only links
   to an account with the same email address, and it saves people's Google name and photo
   link. Maybe later, if teammates ask. Catch: Supabase's free built-in
   email only sends to our own Supabase team members, so sign-up confirmation and password-reset emails
   need a free outside email-sending service (adds ~1h to 1.5).
3. **Leaked invite code: decided Dec 21, 2026** (Andy). A coach can replace the code, which kills the old one at once, or close
   joining. Codes don't expire. A removed member loses access and can't rejoin with a
   code, but their scores are kept. The database part is in 1.3; the buttons are in 1.7.
4. **Open sign-up: decided Dec 21, 2026.** You need a team's invite code to make an
   account, so strangers' empty accounts don't pile up. The database checks it, so skipping
   our page doesn't help. Closing joining or replacing a leaked code stops new accounts too.
5. **Search engines: decided Jan 1, 2027** (Andy). Every page asks Google and other search engines not
   to list the site, because it's only for our team.
6. **Middle school consent: answered Jan 1, 2027.** Some middle schoolers may be under 13 (COPPA). Coach
   told Andy the school allows them to sign up, so they can join with the invite code like everyone else.
7. **Points for ciphering: decided Dec 25, 2026.** Solo ciphering counts on the same leaderboard and
   pays its own score (12/8/4). **Team rounds (3.5, 3.8, 3.9): open.** Those points belong to a
   team, not one student, so decide when one gets built.

## FAMAT questions

Questions 1–7 and 9 were answered on Dec 13, 2026 and are recorded in
[FAMAT_RULES.md](FAMAT_RULES.md). Still open (also listed at the bottom of that file):

1. **Topic list per division**: done for all six divisions.
2. Scoring for speed and mental math (needed before 2.8).
3. Whether Relay should be in the app.
