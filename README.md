# FAMAT Trainer

A gamified practice app for our school's FAMAT (Florida Mu Alpha Theta) math team.
Started and led by Andy Li, with contributions from Shawn Singh. Our math team coach
("Coach" in these docs) is our first coach user.

Students sign in, practice FAMAT-style questions (free practice with filters, full
30-question mock tests, topic tests), see right/wrong with answers and solutions,
and earn points and daily streaks on a team leaderboard. Coaches manage the question
bank (with spreadsheet/JSON bulk upload) and track who's practicing.

It's a mobile-friendly website, so it works on phones, iPads, laptops, Chromebooks and
school computers with nothing to install from an app store.

> **Status (Dec 25, 2026):** the app is live, and Phase 1 is built for the first practice after
> winter break, Jan 5, 2027. Phase 2 is underway. See [docs/ROADMAP.md](docs/ROADMAP.md) for the
> plan and [docs/ROLES.md](docs/ROLES.md#what-each-person-built) for who built what.

## Docs

- [CLAUDE.md](CLAUDE.md): project rules: coding, privacy, secrets, Git workflow. Read this first.
- [docs/ROADMAP.md](docs/ROADMAP.md): phases, tasks and hour estimates.
- [docs/DATA_MODEL.md](docs/DATA_MODEL.md): what the database stores and how it links together.
- [supabase/README.md](supabase/README.md): how to change the database safely.

## Tech stack

Next.js + TypeScript + Tailwind CSS, Supabase (database, login, image storage),
KaTeX for math, hosted on Vercel. Why: see CLAUDE.md.

---

## Running it on your own computer (new teammate guide)

"Running locally" means the app runs on your laptop at `http://localhost:3000`, a
private address only your computer can open. You can break things freely there;
nobody else sees it.

> Steps 4 to 6 work once the first Phase 1 task (the project skeleton) is merged.
> Until then, steps 1 to 3 are all there is.

### 1. Install the tools (once)

- **Git**: tracks changes and syncs code with GitHub. Mac: run `git --version` in
  Terminal; if it's missing, macOS offers to install it. Windows: https://git-scm.com.
- **Node.js** (LTS version, 24 or newer): runs JavaScript on your computer and comes
  with `npm`, which installs the libraries the app uses. https://nodejs.org
- **A code editor** (optional): VS Code is a good choice.
- **Claude Code**: how we build. Open it in the project folder.
- **GitHub CLI** (`gh`): lets you (and Claude Code) push and open pull requests from the
  terminal.
  - **Mac:** download the `macOS_universal.pkg` from
    https://github.com/cli/cli/releases/latest under Assets. If it says Apple
    "could not verify" it, go to System Settings → Privacy & Security → **Open Anyway**.
  - **Windows:** in PowerShell run `winget install --id GitHub.cli`, or download the
    `windows_amd64.msi` from the same releases page. Close and reopen the terminal after.

  Then run `gh auth login` and pick GitHub.com → HTTPS → Yes → Login with a web browser.
- **GitHub access**: Andy adds you as a collaborator on the repo
  (GitHub → repo → Settings → Collaborators).

Check they work:

```bash
git --version
```

```bash
node --version
```

### 2. Download the code (once)

"Cloning" copies the repo from GitHub to your computer, with its full history.

```bash
git clone https://github.com/andy-li-2029/famat-trainer.git
```

```bash
cd famat-trainer
```

### 3. Read the rules

Skim [CLAUDE.md](CLAUDE.md), especially **Git workflow** and **Secrets**.

### 4. Install the app's libraries

This reads `package.json` and downloads everything into a `node_modules` folder
(git-ignored, so it never gets committed).

```bash
npm install
```

### 5. Get your own copy of the secret keys

The app needs keys to talk to our Supabase database. Keys are **never** in the repo.

1. Andy invites you to our Supabase organization (Supabase dashboard → Organization →
   Team). Accept the email invite.
2. Make your own private settings file by copying the template:
   ```bash
   cp .env.example .env.local
   ```
3. In Supabase, open the **dev** project → Project Settings → API. Copy the Project URL
   and the publishable (anon) key into `.env.local`. Only add the secret/service_role
   key if a task says it needs it.

`.env.local` is listed in `.gitignore`, so Git ignores it and it can't be committed by
accident. Each of you has your own copy. **Don't send keys over text, Discord or email.**
Each person copies them straight from the Supabase dashboard.

### 6. Start the app

```bash
npm run dev
```

Open http://localhost:3000. The page reloads automatically when you save a file.
Press `Ctrl + C` in the terminal to stop it.

To try it on your phone, use the Vercel preview link on any pull request instead.

---

## Day-to-day workflow (short version)

1. `git checkout main` then `git pull`: always start from the latest code.
2. `git checkout -b feature/your-thing`: one branch per feature.
3. Build it with Claude Code, committing as you go.
4. `git push -u origin feature/your-thing`, then open a pull request on GitHub.
5. Tell the other person, then "Squash and merge" if they haven't said no.

Full rules: [CLAUDE.md → Git workflow](CLAUDE.md#git-workflow-two-people-two-computers).
