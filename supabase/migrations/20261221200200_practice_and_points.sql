-- Migration 3 of 3: practice formats, attempts, answers given, points and streaks.
--
-- Students can READ their own rows here but can't write any. Starting a set, saving an
-- answer, grading and giving points all happen in our server code with the secret key
-- (task 1.11). Otherwise a student could write their own score.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
-- One row = one practice format. An empty team_id means shared with every team.
create table public.set_templates (
  id uuid primary key default gen_random_uuid(),
  team_id uuid references public.teams (id),
  name text not null check (btrim(name) <> ''),
  mode text not null check (mode in ('free_practice', 'mock', 'topic', 'ciphering',
    'speed', 'mental_math', 'hustle', 'bowl')),
  question_count integer check (question_count > 0),              -- empty = no limit
  time_limit_seconds integer check (time_limit_seconds > 0),      -- empty = untimed
  question_time_limit_seconds integer check (question_time_limit_seconds > 0),
  one_at_a_time boolean not null default false,
  instructions text,
  filters jsonb not null default '{}' check (jsonb_typeof(filters) = 'object'),
  -- Example: {"shape": "per_answer", "correct": 4, "wrong": -1, "blank": 0}
  scoring jsonb not null check (
    coalesce(scoring ->> 'shape', '') in ('per_answer', 'by_time', 'by_round')),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  unique nulls not distinct (team_id, name)
);

-- One sitting of a set by one student.
create table public.attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  team_id uuid not null references public.teams (id),
  set_template_id uuid references public.set_templates (id) on delete set null,
  -- Copies, so old attempts keep their meaning if a coach edits or deletes the template.
  mode text not null,
  scoring jsonb not null,
  started_at timestamptz not null default now(),
  deadline_at timestamptz, -- empty = untimed
  submitted_at timestamptz,
  status text not null default 'in_progress' check (status in ('in_progress', 'submitted')),
  score integer,
  check ((status = 'submitted') = (submitted_at is not null)),
  check (status = 'submitted' or score is null),
  -- You can only practice for a team you've joined.
  foreign key (team_id, user_id)
    references public.team_memberships (team_id, user_id) on delete cascade
);
create index on public.attempts (user_id, started_at desc);
create index on public.attempts (team_id, started_at desc);

-- One row per question in an attempt.
create table public.responses (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.attempts (id) on delete cascade,
  question_id uuid not null references public.questions (id),
  position integer not null check (position > 0),
  answer text, -- empty = left blank
  time_spent_ms integer check (time_spent_ms >= 0),
  answered_at timestamptz,
  is_correct boolean,
  points integer,
  -- Filling this in is what UNLOCKS the correct answer for the student (see the last
  -- policy). In a timed set, leave it empty until the whole set is submitted.
  graded_at timestamptz,
  unique (attempt_id, position),
  unique (attempt_id, question_id),
  constraint graded_all_at_once check (num_nonnulls(is_correct, points, graded_at) in (0, 3))
);
create index on public.responses (question_id);

-- One row every time points are earned. Total points = the sum of the rows.
create table public.points_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  team_id uuid not null references public.teams (id),
  attempt_id uuid references public.attempts (id) on delete set null,
  amount integer not null check (amount <> 0),
  reason text not null check (btrim(reason) <> ''),
  created_at timestamptz not null default now(),
  foreign key (team_id, user_id)
    references public.team_memberships (team_id, user_id) on delete cascade
);
create index on public.points_ledger (team_id, created_at);
create index on public.points_ledger (user_id);

-- One row per student per day they practiced, in the team's time zone.
create table public.daily_activity (
  team_id uuid not null references public.teams (id),
  user_id uuid not null references public.profiles (id) on delete cascade,
  activity_date date not null,
  primary key (team_id, user_id, activity_date),
  foreign key (team_id, user_id)
    references public.team_memberships (team_id, user_id) on delete cascade
);
create index on public.daily_activity (user_id);

-- ---------------------------------------------------------------------------
-- Grants: read-only, except that coaches and site admins can edit formats
-- ---------------------------------------------------------------------------
revoke all on public.set_templates, public.attempts, public.responses,
  public.points_ledger, public.daily_activity from anon, authenticated;
grant all on public.set_templates, public.attempts, public.responses,
  public.points_ledger, public.daily_activity to service_role;

grant select, insert, update, delete on public.set_templates to authenticated;
grant select on public.attempts, public.responses, public.points_ledger,
  public.daily_activity to authenticated;

-- ---------------------------------------------------------------------------
-- Policies
-- ---------------------------------------------------------------------------
alter table public.set_templates enable row level security;
alter table public.attempts enable row level security;
alter table public.responses enable row level security;
alter table public.points_ledger enable row level security;
alter table public.daily_activity enable row level security;

create policy "See shared and own team formats" on public.set_templates for select to authenticated
  using (team_id is null or team_id in (select private.my_team_ids()));
create policy "Editors manage formats" on public.set_templates for all to authenticated
  using ((select private.is_site_admin()) or team_id in (select private.my_coach_team_ids()));

-- Site admins are left out on purpose: two students run the app, and running it
-- doesn't require seeing teammates' scores.
create policy "See your own attempts, or your team's if you coach it" on public.attempts for select to authenticated
  using (user_id = (select auth.uid()) or team_id in (select private.my_coach_team_ids()));

-- The inner query obeys the attempts policy above.
create policy "See responses of visible attempts" on public.responses for select to authenticated
  using (exists (select 1 from public.attempts a where a.id = attempt_id));

-- The leaderboard (task 1.16) needs its own function that returns only totals.
create policy "See your own points, or your team's if you coach it" on public.points_ledger for select to authenticated
  using (user_id = (select auth.uid()) or team_id in (select private.my_coach_team_ids()));

create policy "See your own days, or your team's if you coach it" on public.daily_activity for select to authenticated
  using (user_id = (select auth.uid()) or team_id in (select private.my_coach_team_ids()));

-- The key rule: a student sees a correct answer only after their own response to that
-- question has been graded, and only while the question is still visible to them.
create policy "See an answer after being graded on it" on public.question_answers for select to authenticated
  using (
    exists (select 1 from public.questions q where q.id = question_answers.question_id)
    and exists (
      select 1 from public.responses r
      join public.attempts a on a.id = r.attempt_id
      where r.question_id = question_answers.question_id
        and a.user_id = (select auth.uid())
        and r.graded_at is not null));
