-- AMC 10 and AMC 12 (task 3.11): what the database needs. Nothing shows in the app yet: both levels
-- and both formats start switched off.
--
-- An AMC level is a row in `divisions`, marked program = 'amc', so topics, practice, real tests and
-- the daily problem work the way they already do. Our own choices (Andy, Jan 1, 2027):
--   - Everyone has a division AND an AMC level. The level follows their division unless they pick one.
--     Some divisions change level partway through the season, on a date each team can edit.
--   - There's a daily AMC problem next to the normal one. Either one keeps a streak going.
--   - AMC points count in the total and have their own column on the leaderboard.
-- The AMC itself has 25 questions, 75 minutes, and 6 / 0 / 1.5 points for right / wrong / blank.

-- ---------------------------------------------------------------------------
-- Which contest something belongs to
-- ---------------------------------------------------------------------------
alter table public.divisions
  add column program text not null default 'famat' check (program in ('famat', 'amc')),
  -- The AMC level people in this division start on: before the team's switch date, and after it.
  add column amc_level_before uuid references public.divisions (id) on delete set null,
  add column amc_level_after uuid references public.divisions (id) on delete set null,
  -- The daily problem skips questions past this number. Empty means any question.
  add column daily_highest_number smallint check (daily_highest_number > 0),
  add constraint only_famat_has_amc_levels
    check (program = 'famat' or num_nonnulls(amc_level_before, amc_level_after) = 0);
alter table public.set_templates
  add column program text not null default 'famat' check (program in ('famat', 'amc'));
-- A copy, like the scoring, so the leaderboard doesn't have to look at every question.
alter table public.attempts
  add column program text not null default 'famat' check (program in ('famat', 'amc'));

-- The day the second level starts, every season. December 1 is after the fall AMC.
alter table public.teams
  add column amc_switch_month smallint not null default 12 check (amc_switch_month between 1 and 12),
  add column amc_switch_day smallint not null default 1 check (amc_switch_day between 1 and 28);
grant update (amc_switch_month, amc_switch_day) on public.teams to authenticated;

-- Empty means "follow my division". Andy OK'd saving this (Jan 1, 2027).
alter table public.profiles
  add column amc_division_id uuid references public.divisions (id) on delete set null;
grant insert (amc_division_id), update (amc_division_id) on public.profiles to authenticated;

-- Keeps the two kinds apart: nobody's division can be "AMC 10", and no AMC level can be "Theta".
create function private.check_profile_levels() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.divisions d where d.id = new.division_id and d.program <> 'famat')
     or exists (select 1 from public.divisions d where d.id = new.amc_division_id and d.program <> 'amc') then
    raise exception 'wrong_program';
  end if;
  return new;
end;
$$;
create trigger check_profile_levels before insert or update of division_id, amc_division_id
  on public.profiles for each row execute function private.check_profile_levels();

create function private.keep_program() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'program_cannot_change';
end;
$$;
create trigger keep_program before update on public.divisions
  for each row when (new.program is distinct from old.program) execute function private.keep_program();

-- Real AMC tests need a level of their own in the list of contests.
alter table public.sources
  drop constraint sources_level_check,
  add constraint sources_level_check check (level in
    ('regional', 'statewide', 'state_convention', 'nationals', 'invitational', 'amc'));

-- ---------------------------------------------------------------------------
-- The levels and formats, switched off for now
-- ---------------------------------------------------------------------------
insert into public.divisions (id, name, sort_order, is_active, program, daily_highest_number) values
  ('00000000-0000-4000-8000-000000000111', 'AMC 10', 11, false, 'amc', 15),
  ('00000000-0000-4000-8000-000000000112', 'AMC 12', 12, false, 'amc', 15)
on conflict do nothing;

-- These rows come from seed.sql, which has the same values for a new database.
update public.divisions set
  amc_level_before = '00000000-0000-4000-8000-000000000111',
  amc_level_after = '00000000-0000-4000-8000-000000000111'
where id in ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000102',
  '00000000-0000-4000-8000-000000000103'); -- Algebra 1, Geometry, Theta
update public.divisions set
  amc_level_before = '00000000-0000-4000-8000-000000000111',
  amc_level_after = '00000000-0000-4000-8000-000000000112'
where id = '00000000-0000-4000-8000-000000000104'; -- Alpha changes partway
update public.divisions set
  amc_level_before = '00000000-0000-4000-8000-000000000112',
  amc_level_after = '00000000-0000-4000-8000-000000000112'
where id in ('00000000-0000-4000-8000-000000000105', '00000000-0000-4000-8000-000000000106'); -- Mu, Statistics

insert into public.set_templates
  (id, name, program, mode, question_count, time_limit_seconds, one_at_a_time, filters, scoring,
   sort_order, real_test_minimum, is_active)
values
  ('00000000-0000-4000-8000-000000000211', 'AMC test', 'amc', 'mock', 25, 4500, false, '{}',
    '{"shape": "per_answer", "correct": 6, "wrong": 0, "blank": 1.5}', 11, 25, false),
  ('00000000-0000-4000-8000-000000000212', 'AMC practice', 'amc', 'free_practice', 10, null, true, '{}',
    '{"shape": "per_answer", "correct": 6, "wrong": 0, "blank": 0}', 12, null, false)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Half points
-- ---------------------------------------------------------------------------
-- A blank on the AMC is worth 1.5, so scores can't be whole numbers only anymore.
alter table public.responses alter column points type numeric(6, 1);
alter table public.attempts alter column score type numeric(6, 1);

-- The next seven are the same as before, except for half points.
create or replace function private.is_supported_format(format public.set_templates) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(
    format.mode in ('mock', 'topic')
    and format.question_count is not null
    and format.time_limit_seconds is not null
    and format.question_time_limit_seconds is null
    and not format.one_at_a_time
    -- A filter we don't know would be ignored, and students would get the wrong questions.
    and format.filters - 'division_id' - 'topic_id' = '{}'
    and format.scoring ->> 'shape' = 'per_answer'
    -- Whole or half points. A missing one makes this whole check come out empty, so "no".
    and format.scoring ->> 'correct' ~ '^-?\d{1,4}(\.5)?$'
    and format.scoring ->> 'wrong' ~ '^-?\d{1,4}(\.5)?$'
    and format.scoring ->> 'blank' ~ '^-?\d{1,4}(\.5)?$',
    false);
$$;

create or replace function private.is_practice_format(format public.set_templates) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(
    format.mode = 'free_practice'
    and format.question_count is not null
    and format.time_limit_seconds is null
    and format.question_time_limit_seconds is null
    -- A filter we don't know would be ignored, and students would get the wrong questions.
    and format.filters - 'division_id' - 'topic_id' = '{}'
    and format.scoring ->> 'shape' = 'per_answer'
    and format.scoring ->> 'correct' ~ '^-?\d{1,4}(\.5)?$'
    and format.scoring ->> 'wrong' ~ '^-?\d{1,4}(\.5)?$'
    and format.scoring ->> 'blank' ~ '^-?\d{1,4}(\.5)?$',
    false);
$$;

create or replace function private.grade_responses(target_attempt_id uuid, only_position integer default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  rules jsonb;
begin
  -- The copy saved with the attempt, so editing a format doesn't change a set in progress.
  select scoring into rules from public.attempts where id = target_attempt_id;
  -- When points go by time, only a right answer gets any, and how many depends on the clock.
  if rules ->> 'shape' = 'by_time' then
    rules := jsonb_build_object(
      'correct', coalesce(private.ciphering_worth(target_attempt_id), 0), 'wrong', 0, 'blank', 0);
  end if;

  update public.responses r set
    is_correct = graded.is_correct,
    points = case
      when graded.is_blank then (rules ->> 'blank')::numeric
      when graded.is_correct then (rules ->> 'correct')::numeric
      else (rules ->> 'wrong')::numeric
    end,
    graded_at = now()
  from (
    select mine.id,
      -- If someone deleted the answer key in the middle of a set, nobody can say who was
      -- right, so count the question as blank.
      mine.answer is null or a.question_id is null as is_blank,
      coalesce(case
        when a.correct_choice is not null then mine.answer = a.correct_choice
        else private.typed_answer_fits(mine.answer_key, a.answer_keys, a.exact_form)
      end, false) as is_correct
    from public.responses mine
    left join public.question_answers a on a.question_id = mine.question_id
    where mine.attempt_id = target_attempt_id and mine.graded_at is null
      and (only_position is null or mine.position = only_position)
  ) graded
  where r.id = graded.id;
end;
$$;

-- What a function gives back can't be changed in place, so these two have to go first.
drop function public.submit_set(uuid, jsonb);
drop function private.grade_attempt(uuid);
create function private.grade_attempt(target_attempt_id uuid) returns numeric
language plpgsql security definer set search_path = '' as $$
declare
  total numeric;
begin
  perform private.grade_responses(target_attempt_id);

  select coalesce(sum(points), 0) into total
  from public.responses where attempt_id = target_attempt_id;

  update public.attempts set
    status = 'submitted',
    -- Someone who closed the tab ran out of time at the deadline, not when they came back.
    submitted_at = least(now(), deadline_at),
    score = total
  where id = target_attempt_id;
  return total;
end;
$$;
revoke execute on function private.grade_attempt(uuid) from public, anon, authenticated;

create function public.submit_set(
  target_attempt_id uuid,
  unsaved_answers jsonb default '{}'
) returns numeric
language plpgsql security definer set search_path = '' as $$
declare
  attempt public.attempts;
begin
  select * into attempt from public.attempts
  where id = target_attempt_id and user_id = auth.uid()
    and team_id in (select private.my_team_ids())
    and mode <> 'free_practice'
  for update;
  if not found then
    raise exception 'attempt_not_found';
  end if;
  if attempt.status = 'submitted' then
    return attempt.score;
  end if;
  if attempt.status = 'quit' then
    raise exception 'already_quit';
  end if;

  if jsonb_typeof(unsaved_answers) = 'object'
     and not private.is_past_deadline(attempt.deadline_at) then
    update public.responses r set
      answer = unsaved_answers ->> r.position::text,
      answered_at = case when unsaved_answers ->> r.position::text is null then null else now() end
    from public.questions q
    where r.attempt_id = attempt.id and q.id = r.question_id
      -- They've already seen the correct answer to a graded one.
      and r.graded_at is null
      and unsaved_answers ? r.position::text
      and (unsaved_answers ->> r.position::text is null
        or private.is_choice(unsaved_answers ->> r.position::text, q.choices));
  end if;

  return private.grade_attempt(attempt.id);
end;
$$;
revoke execute on function public.submit_set(uuid, jsonb) from public, anon;
grant execute on function public.submit_set(uuid, jsonb) to authenticated;

create or replace function private.close_practice(target_attempt_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  total numeric;
begin
  delete from public.responses where attempt_id = target_attempt_id and graded_at is null;

  -- Empty if nothing was checked.
  select sum(points) into total from public.responses where attempt_id = target_attempt_id;

  -- A set with nothing checked is marked "quit", which never counts for anything.
  update public.attempts set
    status = case when total is null then 'quit' else 'submitted' end,
    submitted_at = case when total is null then null else now() end,
    score = total
  where id = target_attempt_id;
end;
$$;

-- This page is for FAMAT scores, which are whole numbers.
create or replace function public.coach_student_mocks(target_team_id uuid, target_user_id uuid)
returns table (taken_on date, score integer, best integer)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_coach(target_team_id);
  return query
    select private.team_date(target_team_id, a.submitted_at), round(a.score)::integer,
      (n.questions * (a.scoring ->> 'correct')::numeric)::integer
    from private.division_students(target_team_id) s
    join public.attempts a on a.user_id = s.user_id and a.team_id = target_team_id
    cross join lateral (
      select count(*) as questions, bool_or(q.division_id = s.division_id) as in_division
      from public.responses r join public.questions q on q.id = r.question_id
      where r.attempt_id = a.id
    ) n
    where s.user_id = target_user_id and a.mode = 'mock' and a.status = 'submitted'
      and not a.is_retake
      and n.in_division and (a.scoring ->> 'correct')::numeric > 0
    order by a.submitted_at;
end;
$$;

-- ---------------------------------------------------------------------------
-- Points
-- ---------------------------------------------------------------------------
-- The same as before, rounded. The ledger only holds whole numbers.
create or replace function private.reward_test() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  owed numeric := new.score;
begin
  if new.is_retake then
    select coalesce(sum(r.points), 0) into owed
    from public.responses r
    where r.attempt_id = new.id and r.is_correct
      -- Right anywhere else this season: a test, practice, or the last retake.
      and not exists (
        select 1 from public.responses other
        join public.attempts a on a.id = other.attempt_id
        where other.question_id = r.question_id and other.id <> r.id and other.is_correct
          and a.user_id = new.user_id and a.team_id = new.team_id
          and other.graded_at >= private.season_start(new.team_id, new.submitted_at));
  end if;
  owed := round(owed); -- 97.5 pays 98. Points on the leaderboard are whole numbers.
  -- The ledger doesn't take rows worth 0.
  if owed <> 0 then
    insert into public.points_ledger (user_id, team_id, attempt_id, amount, reason)
    values (new.user_id, new.team_id, new.id, owed,
      case when new.is_retake then 'Test retake' else 'Test score' end);
  end if;
  -- submitted_at is the deadline for a test graded late, so the day is the day they took it.
  perform private.mark_day(new.team_id, new.user_id, new.submitted_at);
  return null;
end;
$$;

create or replace function private.reward_practice_answer() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  attempt public.attempts;
begin
  select * into attempt from public.attempts where id = new.attempt_id;
  if attempt.mode not in ('free_practice', 'ciphering') then
    return null; -- tests are paid all at once by reward_test
  end if;

  if round(new.points) <> 0 and (attempt.daily_date is not null or not exists (
    select 1 from public.responses r
    join public.attempts a on a.id = r.attempt_id
    where r.question_id = new.question_id and r.id <> new.id and r.is_correct
      and a.user_id = attempt.user_id and a.team_id = attempt.team_id
      and a.mode in ('free_practice', 'ciphering')
      and r.graded_at >= private.season_start(attempt.team_id, new.graded_at)
  )) then
    insert into public.points_ledger (user_id, team_id, attempt_id, amount, reason)
    values (attempt.user_id, attempt.team_id, attempt.id, round(new.points),
      case when attempt.mode = 'ciphering' then 'Ciphering question'
        when attempt.daily_date is null then 'Practice question' else 'Daily problem' end);
  end if;
  perform private.mark_day(attempt.team_id, attempt.user_id, new.graded_at);
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Starting a test or practice
-- ---------------------------------------------------------------------------
-- The same as before, plus keeping the two contests apart.
create or replace function public.start_set(
  target_team_id uuid,
  target_template_id uuid,
  target_division_id uuid default null,
  target_topic_id uuid default null,
  target_source_id uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  format public.set_templates;
  chosen_division uuid;
  chosen_topic uuid;
  unfinished public.attempts;
  new_attempt uuid;
  picked integer;
begin
  -- Locking this row makes a second tap wait here until the first one is done.
  perform 1 from public.team_memberships
  where team_id = target_team_id and user_id = me and removed_at is null
  for update;
  if not found then
    raise exception 'not_on_team';
  end if;

  select * into unfinished from public.attempts
  where user_id = me and team_id = target_team_id
    and status = 'in_progress' and deadline_at is not null
  for update;
  if found then
    if now() < unfinished.deadline_at then
      return unfinished.id;
    end if;
    -- Time ran out while they were away. Grade it, then start the new one.
    perform private.grade_attempt(unfinished.id);
  end if;

  select * into format from public.set_templates
  where id = target_template_id and is_active
    and (team_id is null or team_id = target_team_id);
  if not found then
    raise exception 'format_not_found';
  end if;
  if not private.is_supported_format(format) then
    raise exception 'format_not_supported';
  end if;

  -- What the format has already decided wins over what the student picked.
  chosen_division := coalesce((format.filters ->> 'division_id')::uuid, target_division_id);
  chosen_topic := (format.filters ->> 'topic_id')::uuid;
  if chosen_division is null then
    raise exception 'division_required';
  end if;
  if exists (select 1 from public.divisions d where d.id = chosen_division and d.program <> format.program) then
    raise exception 'wrong_program';
  end if;
  -- AMC tests get harder as they go, so a random mix wouldn't feel like one. Real tests only.
  if format.program = 'amc' and target_source_id is null then
    raise exception 'test_required';
  end if;

  if target_source_id is not null then
    -- A format for one topic can't promise that a whole real test is about it.
    if format.real_test_minimum is null or chosen_topic is not null then
      raise exception 'format_not_supported';
    end if;
    if not exists (
      select 1 from public.sources s
      where s.id = target_source_id and s.team_id = target_team_id
        and s.test_kind = case format.mode when 'topic' then 'topic' else 'individual' end
    ) then
      raise exception 'test_not_found';
    end if;
  elsif format.mode = 'topic' then
    chosen_topic := coalesce(chosen_topic, target_topic_id);
    if chosen_topic is null then
      raise exception 'topic_required';
    end if;
  end if;

  insert into public.attempts
    (user_id, team_id, set_template_id, mode, scoring, deadline_at, source_id, program, is_retake)
  values (me, target_team_id, format.id, format.mode, format.scoring,
    now() + make_interval(secs => format.time_limit_seconds), target_source_id, format.program,
    exists (
      select 1 from private.real_tests_taken(me, target_team_id) t
      where t.source_id = target_source_id and t.division_id = chosen_division))
  returning id into new_attempt;

  -- This function skips RLS, so "verified" and "this team's" have to be checked here.
  if target_source_id is not null then
    -- Every question that's ready, in the order the test had them.
    insert into public.responses (attempt_id, question_id, position)
    select new_attempt, q.id, row_number() over (
      order by private.question_number(q.source_detail) nulls last, q.created_at, q.id)
    from public.questions q
    where q.team_id = target_team_id
      and q.source_id = target_source_id
      and q.division_id = chosen_division
      and q.verified
      and q.question_type = 'multiple_choice'
      and q.source_detail is distinct from '#0';
    get diagnostics picked = row_count;
    if picked < format.real_test_minimum or picked > format.question_count then
      raise exception 'not_enough_questions';
    end if;
    return new_attempt;
  end if;

  insert into public.responses (attempt_id, question_id, position)
  -- Shuffled again, or the new questions would always come before the repeats.
  select new_attempt, chosen.id, row_number() over (order by random())
  from (
    select q.id from public.questions q
    where q.team_id = target_team_id
      and q.division_id = chosen_division
      and q.verified
      and q.question_type = 'multiple_choice'
      and (chosen_topic is null or exists (
        select 1 from public.question_topics t
        where t.question_id = q.id and t.topic_id = chosen_topic))
    -- Questions they've never had come first, then the ones they've had least.
    order by (
      select count(*) from public.responses r
      join public.attempts a on a.id = r.attempt_id
      where r.question_id = q.id and a.user_id = me
    ), random()
    limit format.question_count
  ) chosen;

  get diagnostics picked = row_count;
  if picked < format.question_count then
    -- An error undoes everything above, so no empty test is left behind.
    raise exception 'not_enough_questions';
  end if;
  return new_attempt;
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
       'lowest_number', 'highest_number', 'only_missed', 'only_saved', 'saved_in', 'weak_topics',
       'question_type'] <> '{}'
     or filters ->> 'question_type' not in ('multiple_choice', 'free_response') then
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
  if exists (select 1 from public.divisions d where d.id = (all_filters ->> 'division_id')::uuid and d.program <> format.program) then
    raise exception 'wrong_program';
  end if;

  select id into unfinished from public.attempts
  where user_id = me and team_id = target_team_id
    and status = 'in_progress' and mode = 'free_practice'
  for update;
  if found then
    perform private.close_practice(unfinished);
  end if;

  insert into public.attempts (user_id, team_id, set_template_id, mode, scoring, program, endless_filters)
  values (me, target_team_id, format.id, format.mode, format.scoring, format.program,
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

-- ---------------------------------------------------------------------------
-- Whose level is what
-- ---------------------------------------------------------------------------
-- The level someone gets from their division today. Empty if AMC is switched off.
create function private.automatic_amc_level(student uuid, target_team_id uuid, moment timestamptz)
returns uuid
language sql stable security definer set search_path = '' as $$
  select level.id
  from public.profiles p
  join public.divisions mine on mine.id = p.division_id
  join public.teams t on t.id = target_team_id
  cross join lateral (
    select private.team_date(t.id, private.season_start(t.id, moment)) as starts,
      private.team_date(t.id, moment) as today
  ) season
  cross join lateral (
    -- A switch month before August is in the second half of the season, so the next year.
    select make_date(extract(year from season.starts)::integer
      + case when t.amc_switch_month < extract(month from season.starts) then 1 else 0 end,
      t.amc_switch_month, t.amc_switch_day) as day
  ) switch
  join public.divisions level on level.program = 'amc' and level.is_active
    and level.id = case when season.today >= switch.day then mine.amc_level_after
      else mine.amc_level_before end
  where p.id = student;
$$;

-- Which division's daily problem someone gets.
create function private.daily_division(student uuid, target_team_id uuid, wanted_program text)
returns uuid
language sql stable security definer set search_path = '' as $$
  select case when wanted_program = 'amc' then coalesce(
      (select d.id from public.divisions d where d.id = p.amc_division_id and d.is_active),
      private.automatic_amc_level(student, target_team_id, now()))
    else p.division_id end
  from public.profiles p where p.id = student;
$$;

-- The signed-in person's AMC level, and the one they'd have without picking. Empty ones mean AMC
-- is off, or that they haven't picked a division.
create function public.my_amc_level(target_team_id uuid)
returns table (level_id uuid, automatic_id uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  if target_team_id is null or target_team_id not in (select private.my_team_ids()) then
    raise exception 'not_on_team';
  end if;
  return query select private.daily_division(auth.uid(), target_team_id, 'amc'),
    private.automatic_amc_level(auth.uid(), target_team_id, now());
end;
$$;

revoke execute on function private.check_profile_levels(), private.keep_program(),
  private.automatic_amc_level(uuid, uuid, timestamptz), private.daily_division(uuid, uuid, text)
from public, anon, authenticated;
revoke execute on function public.my_amc_level(uuid) from public, anon;
grant execute on function public.my_amc_level(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- The daily problem
-- ---------------------------------------------------------------------------
-- One a day for each contest now.
drop index public.one_daily_problem_a_day;
create unique index one_daily_problem_a_day on public.attempts (user_id, team_id, daily_date, program)
  where daily_date is not null;

-- The same as before, minus the hardest questions if the division says so.
create or replace function private.daily_choices(target_team_id uuid, target_division_id uuid)
returns setof uuid
language sql stable security definer set search_path = '' as $$
  select q.id from public.questions q
  join public.divisions d on d.id = q.division_id
  where q.team_id = target_team_id and q.division_id = target_division_id
    and q.verified and q.question_type = 'multiple_choice'
    and (d.daily_highest_number is null
      or private.question_number(q.source_detail) <= d.daily_highest_number);
$$;

-- The next two are the same as before, for either contest. The app from before this change calls
-- them without `wanted_program`, which still works.
drop function public.my_daily_problem(uuid);
create function public.my_daily_problem(target_team_id uuid, wanted_program text default 'famat')
returns table (question_id uuid, attempt_id uuid, is_correct boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  me uuid := auth.uid();
begin
  if target_team_id is null or target_team_id not in (select private.my_team_ids()) then
    raise exception 'not_on_team';
  end if;

  return query
    select r.question_id, a.id, r.is_correct
    from public.attempts a
    join public.responses r on r.attempt_id = a.id
    where a.user_id = me and a.team_id = target_team_id and a.program = wanted_program
      and a.daily_date = private.team_date(target_team_id, now());
  if found then
    return;
  end if;

  return query
    select today.id, null::uuid, null::boolean
    from (
      select private.daily_question(target_team_id, mine.level) as id
      from (select private.daily_division(me, target_team_id, wanted_program) as level) mine
      where mine.level is not null
    ) today
    where today.id is not null;
end;
$$;

drop function public.my_daily_count(uuid);
create function public.my_daily_count(target_team_id uuid, wanted_program text default 'famat')
returns table (solved integer, week boolean[])
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  monday date;
begin
  if target_team_id is null or target_team_id not in (select private.my_team_ids()) then
    raise exception 'not_on_team';
  end if;
  monday := private.team_date(target_team_id, private.week_start(target_team_id));

  return query
    with mine as (
      select a.daily_date as day, r.is_correct as got_it
      from public.attempts a
      join public.responses r on r.attempt_id = a.id
      where a.user_id = me and a.team_id = target_team_id and a.daily_date is not null
        and a.program = wanted_program
    )
    select
      (select count(*) from mine where got_it)::integer,
      (select array_agg(mine.got_it order by n)
        from generate_series(0, 6) as n left join mine on mine.day = monday + n);
end;
$$;
revoke execute on function public.my_daily_problem(uuid, text), public.my_daily_count(uuid, text)
from public, anon;
grant execute on function public.my_daily_problem(uuid, text), public.my_daily_count(uuid, text)
to authenticated;

-- The same as before. The question says which contest it is.
create or replace function public.answer_daily_problem(
  target_team_id uuid, target_question_id uuid, new_answer text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  today date;
  which text; -- the FAMAT problem or the AMC one
  my_division uuid;
  rules jsonb;
  options text[];
  new_attempt uuid;
begin
  -- Locking this row makes a second tap wait here until the first one is done. start_set()
  -- locks it too, so a test can't start in between the check below and showing the answer.
  perform 1 from public.team_memberships
  where team_id = target_team_id and user_id = me and removed_at is null
  for update;
  if not found then
    raise exception 'not_on_team';
  end if;
  today := private.team_date(target_team_id, now());
  select d.program into which from public.questions q
  join public.divisions d on d.id = q.division_id
  where q.id = target_question_id and q.team_id = target_team_id;
  which := coalesce(which, 'famat');
  if exists (
    select 1 from public.attempts
    where user_id = me and team_id = target_team_id and daily_date = today and program = which
  ) then
    return; -- one try, and the first one counts
  end if;
  perform private.require_no_timed_set(me, target_team_id);

  my_division := private.daily_division(me, target_team_id, which);
  if target_question_id is distinct from private.daily_question(target_team_id, my_division) then
    raise exception 'daily_problem_changed';
  end if;
  select choices into options from public.questions where id = target_question_id;
  if new_answer is null or not private.is_choice(new_answer, options) then
    raise exception 'invalid_answer';
  end if;

  -- The scoring comes from the practice format, so the two always pay the same.
  select t.scoring into rules from public.set_templates t
  where (t.team_id is null or t.team_id = target_team_id) and private.is_practice_format(t)
    and t.program = which
  order by t.is_active desc, t.sort_order, t.name
  limit 1;
  if not found then
    raise exception 'format_not_found';
  end if;

  insert into public.attempts (user_id, team_id, mode, scoring, status, submitted_at, daily_date, program)
  values (me, target_team_id, 'free_practice', rules, 'submitted', now(), today, which)
  returning id into new_attempt;
  insert into public.responses (attempt_id, question_id, position, answer, answered_at)
  values (new_attempt, target_question_id, 1, new_answer, now());
  perform private.grade_responses(new_attempt);
  update public.attempts set
    score = (select points from public.responses where attempt_id = new_attempt)
  where id = new_attempt;
end;
$$;

-- ---------------------------------------------------------------------------
-- The leaderboard and the coach's page
-- ---------------------------------------------------------------------------
-- The same as before, with AMC points and AMC daily problems in their own columns.
drop function public.get_leaderboard(uuid, boolean);
create function public.get_leaderboard(target_team_id uuid, this_week boolean)
returns table (place integer, display_name text, points integer, is_me boolean,
  mock_points integer, topic_points integer, ciphering_points integer, practice_points integer,
  daily_solved integer, division_id uuid, points_ever integer,
  amc_points integer, amc_daily_solved integer)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  since timestamptz;
  since_day date;
begin
  if target_team_id is null or target_team_id not in (select private.my_team_ids()) then
    raise exception 'not_on_team';
  end if;
  since := case when this_week then private.week_start(target_team_id)
    else private.season_start(target_team_id, now()) end;
  since_day := private.team_date(target_team_id, since);

  return query
    with ever as (
      select l.user_id, sum(l.amount) as total
      from public.points_ledger l
      where l.team_id = target_team_id
      group by l.user_id
    ), earned as (
      select l.user_id,
        sum(l.amount) as total,
        coalesce(sum(l.amount) filter (where a.mode = 'mock' and a.program = 'famat'), 0) as mock,
        coalesce(sum(l.amount) filter (where a.mode = 'topic' and a.program = 'famat'), 0) as topic,
        coalesce(sum(l.amount) filter (where a.mode = 'ciphering' and a.program = 'famat'), 0) as ciphering,
        coalesce(sum(l.amount) filter (where a.program = 'amc'), 0) as amc
      from public.points_ledger l
      left join public.attempts a on a.id = l.attempt_id
      where l.team_id = target_team_id and l.created_at >= since
      group by l.user_id
    ), daily as (
      select a.user_id, count(*) filter (where a.program = 'famat') as solved,
        count(*) filter (where a.program = 'amc') as amc_solved
      from public.attempts a
      join public.responses r on r.attempt_id = a.id
      where a.team_id = target_team_id and a.daily_date >= since_day and r.is_correct
      group by a.user_id
    )
    select
      (rank() over (order by coalesce(e.total, 0) desc))::integer,
      p.display_name,
      coalesce(e.total, 0)::integer,
      m.user_id = auth.uid(),
      coalesce(e.mock, 0)::integer,
      coalesce(e.topic, 0)::integer,
      coalesce(e.ciphering, 0)::integer,
      -- Everything that's left, so the five always add up to the total.
      coalesce(e.total - e.mock - e.topic - e.ciphering - e.amc, 0)::integer,
      coalesce(d.solved, 0)::integer,
      p.division_id,
      coalesce(v.total, 0)::integer,
      coalesce(e.amc, 0)::integer,
      coalesce(d.amc_solved, 0)::integer
    from public.team_memberships m
    join public.profiles p on p.id = m.user_id
    left join ever v on v.user_id = m.user_id
    left join earned e on e.user_id = m.user_id
    left join daily d on d.user_id = m.user_id
    where m.team_id = target_team_id and m.removed_at is null and m.role = 'student'
    order by 1, 2;
end;
$$;
revoke execute on function public.get_leaderboard(uuid, boolean) from public, anon;
grant execute on function public.get_leaderboard(uuid, boolean) to authenticated;

-- The same as before, without the AMC levels.
create or replace function public.coach_divisions(target_team_id uuid)
returns table (division_id uuid, division_name text, students integer, practiced integer,
  has_questions boolean, recent_tries integer, recent_right integer, before_tries integer,
  before_right integer, lowest_topic text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  recent timestamptz := now() - interval '28 days';
  before timestamptz := now() - interval '56 days';
begin
  perform private.require_coach(target_team_id);
  return query
    with people as materialized (
      select * from private.division_students(target_team_id)
    )
    select d.id, d.name,
      (select count(*) from people where people.division_id = d.id)::integer,
      (select count(*) from people where people.division_id = d.id and people.practiced)::integer,
      exists (select 1 from public.questions q
        where q.team_id = target_team_id and q.division_id = d.id and q.verified),
      tries.recent_tries, tries.recent_right, tries.before_tries, tries.before_right,
      -- With fewer than 10 answers, a couple of unlucky misses could make a topic look low.
      (select t.topic_name from public.coach_topics(target_team_id, d.id) t
        where t.answered >= 10
        order by t.correct::numeric / t.answered, t.answered desc, t.topic_name limit 1)
    from public.divisions d
    cross join lateral (
      select
        (count(*) filter (where a.graded_at >= recent))::integer as recent_tries,
        (count(*) filter (where a.graded_at >= recent and a.is_correct))::integer as recent_right,
        (count(*) filter (where a.graded_at < recent))::integer as before_tries,
        (count(*) filter (where a.graded_at < recent and a.is_correct))::integer as before_right
      from private.division_answers(target_team_id, d.id) a
      where a.is_first and a.graded_at >= before
    ) tries
    where d.is_active and d.program = 'famat'
    order by d.sort_order, d.name;
end;
$$;
