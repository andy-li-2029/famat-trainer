-- Longer explanations: lessons, and each question worked step by step.
--
-- A lesson teaches one idea and is written once, then shared by every question that uses
-- it. The steps belong to one question. Both live outside `questions`, so adding or fixing
-- them never touches a question that's already verified.
--
-- They start unchecked, because many are AI drafts. Students only see checked ones.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id),
  -- A stable name from the upload file, so uploading again updates a lesson instead of
  -- adding a second copy.
  import_key text not null check (btrim(import_key) <> ''),
  title text not null check (btrim(title) <> ''),
  -- The parts of a lesson, in the order they're shown. All are Markdown + LaTeX.
  big_idea text not null check (btrim(big_idea) <> ''),
  why_it_works text,
  how_to_use_it text,
  worked_example text,
  watch_out_for text,
  try_one text,
  try_one_answer text,
  -- List of {"svg": "...", "alt": "...", "caption": "..."}. Always show these through an
  -- <img> tag, never as HTML: a drawing inside an <img> can't run scripts.
  drawings jsonb not null default '[]' check (jsonb_typeof(drawings) = 'array'),
  verified boolean not null default false,
  verified_by uuid references public.profiles (id) on delete set null,
  verified_at timestamptz,
  unique (team_id, import_key),
  unique (id, team_id),
  constraint answer_needs_a_problem check (try_one is not null or try_one_answer is null)
);

-- Lets question_steps make sure a question and its lesson belong to the same team.
alter table public.questions add unique (id, team_id);

-- One question worked step by step, and which lesson teaches the idea behind it.
create table public.question_steps (
  question_id uuid primary key,
  team_id uuid not null,
  lesson_id uuid not null,
  extra_lesson_id uuid, -- some questions need a second idea
  steps text not null check (btrim(steps) <> ''),
  easy_mistake text,
  verified boolean not null default false,
  verified_by uuid references public.profiles (id) on delete set null,
  verified_at timestamptz,
  foreign key (question_id, team_id) references public.questions (id, team_id) on delete cascade,
  foreign key (lesson_id, team_id) references public.lessons (id, team_id),
  foreign key (extra_lesson_id, team_id) references public.lessons (id, team_id),
  constraint two_different_lessons check (extra_lesson_id <> lesson_id)
);
create index on public.question_steps (lesson_id);
create index on public.question_steps (extra_lesson_id);

-- ---------------------------------------------------------------------------
-- Who checked it, and when
-- ---------------------------------------------------------------------------
-- The database fills these in, so nobody can say someone else checked it. (Questions work
-- the same way.)
create function private.stamp_verified() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not new.verified then
    new.verified_by := null;
    new.verified_at := null;
  elsif tg_op = 'UPDATE' and old.verified then
    -- Still checked: keep the original record. It can only go empty, which happens when
    -- that person's account is deleted.
    new.verified_by := case when new.verified_by is null then null else old.verified_by end;
    new.verified_at := old.verified_at;
  else
    new.verified_by := coalesce(auth.uid(), new.verified_by);
    new.verified_at := now();
  end if;
  return new;
end;
$$;
create trigger stamp_verified before insert or update on public.lessons
  for each row execute function private.stamp_verified();
create trigger stamp_verified before insert or update on public.question_steps
  for each row execute function private.stamp_verified();

-- ---------------------------------------------------------------------------
-- Grants and policies
-- ---------------------------------------------------------------------------
revoke all on public.lessons, public.question_steps from anon, authenticated;
grant all on public.lessons, public.question_steps to service_role;
grant select, insert, update, delete on public.lessons, public.question_steps to authenticated;

alter table public.lessons enable row level security;
alter table public.question_steps enable row level security;

create policy "Editors manage lessons" on public.lessons for all to authenticated
  using ((select private.is_site_admin()) or team_id in (select private.my_coach_team_ids()));
create policy "Editors manage steps" on public.question_steps for all to authenticated
  using ((select private.is_site_admin()) or team_id in (select private.my_coach_team_ids()));

-- Inner queries obey the other table's policies. So this really says "if you're allowed to
-- see the question's correct answer", which for a student means after being graded on it.
create policy "See checked steps once you can see the answer" on public.question_steps
  for select to authenticated
  using (verified
         and exists (select 1 from public.question_answers a
                     where a.question_id = question_steps.question_id));

-- And this one says "if you're allowed to see the steps of a question that uses it".
-- Otherwise, knowing which lesson goes with a question would be a hint during a test.
create policy "See checked lessons for questions you were graded on" on public.lessons
  for select to authenticated
  using (verified
         and team_id in (select private.my_team_ids())
         and exists (select 1 from public.question_steps s
                     where lessons.id in (s.lesson_id, s.extra_lesson_id)));
