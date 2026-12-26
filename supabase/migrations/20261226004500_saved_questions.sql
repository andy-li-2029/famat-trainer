-- Saved questions (task 2.13): students save questions they've answered, and can sort them into
-- folders they name themselves. A question can be in several folders, or none.
--
-- It's all private. Everyone, coaches and site admins too, sees and changes only their own rows,
-- so the app can write these tables directly and the policies below are the whole rule.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.saved_questions (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, question_id)
);
create index on public.saved_questions (question_id);

create table public.saved_folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 40),
  created_at timestamptz not null default now(),
  unique (id, user_id)
);
-- "Tricky" and "tricky" would be hard to tell apart.
create unique index one_folder_per_name on public.saved_folders (user_id, lower(name));

-- Which folders a saved question is in. `user_id` is in both links, so nobody can put a question
-- in someone else's folder. Unsaving a question, or deleting a folder, removes these rows.
create table public.saved_question_folders (
  user_id uuid not null default auth.uid(),
  folder_id uuid not null,
  question_id uuid not null,
  primary key (folder_id, question_id),
  foreign key (folder_id, user_id)
    references public.saved_folders (id, user_id) on delete cascade,
  foreign key (user_id, question_id)
    references public.saved_questions (user_id, question_id) on delete cascade
);
create index on public.saved_question_folders (user_id, question_id);

-- Up to 30 folders each, so the list stays usable on a phone.
create function private.limit_saved_folders() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Locking their profile makes two folders added at once take turns.
  perform 1 from public.profiles where id = new.user_id for update;
  if (select count(*) from public.saved_folders where user_id = new.user_id) >= 30 then
    raise exception 'too_many_folders';
  end if;
  return new;
end;
$$;
revoke execute on function private.limit_saved_folders() from public, anon, authenticated;
create trigger limit_saved_folders before insert on public.saved_folders
  for each row execute function private.limit_saved_folders();

-- ---------------------------------------------------------------------------
-- Grants and policies
-- ---------------------------------------------------------------------------
revoke all on public.saved_questions, public.saved_folders, public.saved_question_folders
from anon, authenticated;
grant all on public.saved_questions, public.saved_folders, public.saved_question_folders
to service_role;

-- `user_id` can't be sent. It always fills itself in with whoever is asking.
grant select, delete, insert (question_id) on public.saved_questions to authenticated;
grant select, delete, insert (name), update (name) on public.saved_folders to authenticated;
grant select, delete, insert (folder_id, question_id) on public.saved_question_folders
to authenticated;

alter table public.saved_questions enable row level security;
alter table public.saved_folders enable row level security;
alter table public.saved_question_folders enable row level security;

create policy "See your own saved questions" on public.saved_questions for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Unsave your own questions" on public.saved_questions for delete to authenticated
  using (user_id = (select auth.uid()));
-- Only after being graded on it. Until then, saving can't be used to find out whether a question
-- exists. The question also has to be one they can see now.
create policy "Save a question you've answered" on public.saved_questions
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.questions q where q.id = question_id and q.verified)
    and exists (
      select 1 from public.responses r
      join public.attempts a on a.id = r.attempt_id
      where r.question_id = saved_questions.question_id
        and a.user_id = (select auth.uid()) and r.graded_at is not null));

create policy "Manage your own folders" on public.saved_folders for all to authenticated
  using (user_id = (select auth.uid()));
create policy "Sort your own saved questions" on public.saved_question_folders
  for all to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Practice only saved questions
-- ---------------------------------------------------------------------------
-- Both functions are the same as before, plus two filters: `only_saved` and `saved_in`.
create or replace function private.add_practice_questions(
  target_attempt_id uuid, filters jsonb, how_many integer, easy_first boolean
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  attempt public.attempts;
  last_position integer;
  picked integer;
begin
  select * into attempt from public.attempts where id = target_attempt_id;
  select coalesce(max(position), 0) into last_position
  from public.responses where attempt_id = attempt.id;

  -- This function skips RLS, so "verified" and "this team's" have to be checked here.
  insert into public.responses (attempt_id, question_id, position)
  -- Easy to hard goes by the question's number on its test. Otherwise shuffle again, or the
  -- new questions would always come before the repeats.
  select attempt.id, chosen.id, last_position + row_number() over (
    order by case when easy_first then chosen.number end nulls last, random())
  from (
    select q.id, private.question_number(q.source_detail) as number
    from public.questions q
    join public.sources s on s.id = q.source_id
    where q.team_id = attempt.team_id
      and q.division_id = (filters ->> 'division_id')::uuid
      and q.verified
      and q.question_type = 'multiple_choice'
      and not exists (
        select 1 from public.responses r where r.attempt_id = attempt.id and r.question_id = q.id)
      and (filters ->> 'topic_id' is null or exists (
        select 1 from public.question_topics t
        where t.question_id = q.id and t.topic_id = (filters ->> 'topic_id')::uuid))
      and (filters ->> 'source_id' is null or s.id = (filters ->> 'source_id')::uuid)
      and (filters ->> 'contest' is null
        or private.contest(s.level, s.month) = filters ->> 'contest')
      -- A question without a number doesn't match any range.
      and (filters ->> 'lowest_number' is null
        or private.question_number(q.source_detail) >= (filters ->> 'lowest_number')::integer)
      and (filters ->> 'highest_number' is null
        or private.question_number(q.source_detail) <= (filters ->> 'highest_number')::integer)
      -- "Missed" goes by the last time they were graded on it, in a test or in practice.
      -- Wrong and blank both count. Getting it right takes it off the list.
      and ((filters ->> 'only_missed')::boolean is not true or (
        select not r.is_correct from public.responses r
        join public.attempts a on a.id = r.attempt_id
        where r.question_id = q.id and a.user_id = attempt.user_id and r.graded_at is not null
        order by r.graded_at desc
        limit 1))
      -- `saved_in` lists folder ids, and "none" for questions that aren't in any folder. Empty
      -- means every saved question.
      and ((filters ->> 'only_saved')::boolean is not true or exists (
        select 1 from public.saved_questions s
        where s.user_id = attempt.user_id and s.question_id = q.id
          and (filters ->> 'saved_in' is null
            or exists (
              select 1 from public.saved_question_folders f
              where f.user_id = s.user_id and f.question_id = s.question_id
                and filters -> 'saved_in' ? f.folder_id::text)
            or (filters -> 'saved_in' ? 'none' and not exists (
              select 1 from public.saved_question_folders f
              where f.user_id = s.user_id and f.question_id = s.question_id)))))
    -- Questions they've never had come first, then the ones they've had least.
    order by (
      select count(*) from public.responses r
      join public.attempts a on a.id = r.attempt_id
      where r.question_id = q.id and a.user_id = attempt.user_id
    ), random()
    limit how_many
  ) chosen;

  get diagnostics picked = row_count;
  return picked;
end;
$$;

create or replace function public.start_practice(
  target_team_id uuid,
  target_template_id uuid,
  filters jsonb,
  wanted_count integer default null,
  endless boolean default false,
  easy_first boolean default false
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  format public.set_templates;
  all_filters jsonb;
  unfinished uuid;
  new_attempt uuid;
begin
  -- Locking this row makes a second tap wait here until the first one is done.
  perform 1 from public.team_memberships
  where team_id = target_team_id and user_id = me and removed_at is null
  for update;
  if not found then
    raise exception 'not_on_team';
  end if;
  perform private.require_no_timed_set(me, target_team_id);

  select * into format from public.set_templates
  where id = target_template_id and is_active
    and (team_id is null or team_id = target_team_id);
  if not found then
    raise exception 'format_not_found';
  end if;
  if not private.is_practice_format(format) then
    raise exception 'format_not_supported';
  end if;

  -- A filter we don't know would be ignored, and students would get the wrong questions.
  if jsonb_typeof(filters) is distinct from 'object'
     or filters - array['division_id', 'topic_id', 'source_id', 'contest',
       'lowest_number', 'highest_number', 'only_missed', 'only_saved', 'saved_in'] <> '{}' then
    raise exception 'unknown_filter';
  end if;
  if wanted_count not between 1 and 100 then
    raise exception 'invalid_count';
  end if;
  -- What the format has already decided wins over what the student picked.
  all_filters := filters || format.filters;
  if all_filters ->> 'division_id' is null then
    raise exception 'division_required';
  end if;

  select id into unfinished from public.attempts
  where user_id = me and team_id = target_team_id
    and status = 'in_progress' and mode = 'free_practice'
  for update;
  if found then
    perform private.close_practice(unfinished);
  end if;

  insert into public.attempts (user_id, team_id, set_template_id, mode, scoring, endless_filters)
  values (me, target_team_id, format.id, format.mode, format.scoring,
    case when endless then all_filters end)
  returning id into new_attempt;

  if private.add_practice_questions(
    new_attempt, all_filters,
    case when endless then 1 else coalesce(wanted_count, format.question_count) end,
    coalesce(easy_first, false)
  ) = 0 then
    -- An error undoes everything above, so their old set stays open too.
    raise exception 'no_questions';
  end if;
  return new_attempt;
end;
$$;
