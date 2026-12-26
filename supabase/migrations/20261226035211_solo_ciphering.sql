-- Solo ciphering (task 2.7): 10 typed questions, one at a time, 3 minutes each. A right answer is
-- worth 12, 8 or 4 points by the minute it's handed in. See docs/FAMAT_RULES.md.
--
--   start_ciphering()   makes the round. No clock yet.
--   open_ciphering()    "I'm ready": picks the next question and starts its clock
--   answer_ciphering()  grades the one answer, which unlocks the right one
--   check_ciphering()   how long this question has been open. Grades it if time ran out.
--   stop_ciphering()    ends the round early, with the points so far
--
-- Only the database's clock counts. Refreshing or closing the page doesn't pause it. The next
-- question gets picked when they say they're ready, so nobody can read it ahead of time.

-- ---------------------------------------------------------------------------
-- The format
-- ---------------------------------------------------------------------------
-- `points` has one number for each step of the clock, and each step lasts `seconds_each`. The page
-- warns when `warning_seconds` are left in a step.
insert into public.set_templates
  (id, name, mode, question_count, question_time_limit_seconds, one_at_a_time, filters, scoring, sort_order)
values
  ('00000000-0000-4000-8000-000000000204', 'Ciphering', 'ciphering', 10, 180, true, '{}',
    '{"shape": "by_time", "points": [12, 8, 4], "seconds_each": 60, "warning_seconds": 15}', 4)
on conflict do nothing;

create unique index one_ciphering_round_at_a_time on public.attempts (user_id, team_id)
  where status = 'in_progress' and mode = 'ciphering';

-- What a round needs to remember besides its attempt.
create table public.ciphering_rounds (
  attempt_id uuid primary key references public.attempts (id) on delete cascade,
  division_id uuid not null references public.divisions (id),
  question_count integer not null check (question_count > 0),
  -- Only for the question that's open right now. Empty between questions. We don't keep how long
  -- each question took.
  question_started_at timestamptz
);
create index on public.ciphering_rounds (division_id);
alter table public.ciphering_rounds enable row level security;
revoke all on public.ciphering_rounds from anon, authenticated;
grant all on public.ciphering_rounds to service_role;
grant select on public.ciphering_rounds to authenticated;
-- The inner query obeys the attempts policy, the same way responses do.
create policy "See rounds of visible attempts" on public.ciphering_rounds for select to authenticated
  using (exists (select 1 from public.attempts a where a.id = attempt_id));

-- ---------------------------------------------------------------------------
-- Helpers. Nobody can call these directly.
-- ---------------------------------------------------------------------------
-- Can start_ciphering() run this format?
create function private.is_ciphering_format(format public.set_templates) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(
    format.mode = 'ciphering'
    and format.question_count is not null
    and format.time_limit_seconds is null
    and format.filters - 'division_id' = '{}'
    and format.scoring ->> 'shape' = 'by_time'
    and format.scoring ->> 'seconds_each' ~ '^[1-9]\d{0,3}$'
    and jsonb_typeof(format.scoring -> 'points') = 'array'
    and format.scoring ->> 'points' ~ '^\[\d{1,4}(, \d{1,4})*\]$'
    -- The steps have to fill the whole time.
    and format.question_time_limit_seconds =
      jsonb_array_length(format.scoring -> 'points') * (format.scoring ->> 'seconds_each')::integer,
    false);
$$;

-- What a right answer is worth at this moment, or empty once time is up. Each step gets 2 extra
-- seconds, because the question and the answer both have to travel over school Wi-Fi. That's our
-- own choice, not a FAMAT rule, and the page's clock doesn't mention it.
create function private.ciphering_worth(target_attempt_id uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select (a.scoring -> 'points' ->> greatest(0, ceil(
    (extract(epoch from now() - c.question_started_at) - 2) / (a.scoring ->> 'seconds_each')::integer
  )::integer - 1))::integer
  from public.ciphering_rounds c
  join public.attempts a on a.id = c.attempt_id
  where c.attempt_id = target_attempt_id and c.question_started_at is not null;
$$;

-- The questions a round can use. Question 0 is a warm-up that isn't scored, so it's only in
-- untimed practice.
create function private.ciphering_choices(target_team_id uuid, target_division_id uuid)
returns setof uuid
language sql stable security definer set search_path = '' as $$
  select q.id from public.questions q
  where q.team_id = target_team_id and q.division_id = target_division_id
    and q.verified and q.question_type = 'free_response'
    and q.source_detail is distinct from '#0';
$$;

-- Finds this student's own round and locks it, or stops with an error.
create function private.lock_ciphering(target_attempt_id uuid) returns public.attempts
language plpgsql security definer set search_path = '' as $$
declare
  attempt public.attempts;
begin
  -- Membership first, then the attempt, in the same order as everything else that locks both. So
  -- two of them can never end up waiting for each other.
  perform 1 from public.team_memberships m
  where m.user_id = auth.uid() and m.removed_at is null
    and m.team_id = (select a.team_id from public.attempts a where a.id = target_attempt_id)
  for update;
  if not found then
    raise exception 'attempt_not_found';
  end if;

  select * into attempt from public.attempts
  where id = target_attempt_id and user_id = auth.uid() and mode = 'ciphering'
  for update;
  if not found then
    raise exception 'attempt_not_found';
  end if;
  return attempt;
end;
$$;

-- Ends a round with the points so far. One with nothing graded is marked "quit", which never
-- counts for anything.
create function private.close_ciphering(target_attempt_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  total integer;
begin
  select sum(points) into total from public.responses where attempt_id = target_attempt_id;
  update public.attempts set
    status = case when total is null then 'quit' else 'submitted' end,
    submitted_at = case when total is null then null else now() end,
    score = total
  where id = target_attempt_id;
end;
$$;

-- Grades the open question, stops its clock, and ends the round if that was the last one.
create function private.grade_ciphering(target_attempt_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.grade_responses(target_attempt_id);
  update public.ciphering_rounds set question_started_at = null where attempt_id = target_attempt_id;
  if (select count(*) from public.responses where attempt_id = target_attempt_id)
     >= (select question_count from public.ciphering_rounds where attempt_id = target_attempt_id) then
    perform private.close_ciphering(target_attempt_id);
  end if;
end;
$$;

-- The same as before, except for the lines about time.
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
      when graded.is_blank then (rules ->> 'blank')::integer
      when graded.is_correct then (rules ->> 'correct')::integer
      else (rules ->> 'wrong')::integer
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

-- The same as before, plus an open ciphering question. Practice shows answers, so it waits until
-- that question is over: 3 minutes at most.
create or replace function private.require_no_timed_set(student uuid, target_team_id uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.attempts
    where user_id = student and team_id = target_team_id
      and status = 'in_progress' and deadline_at is not null
      -- Once time is up no more answers can be saved, so there's nothing left to protect.
      and not private.is_past_deadline(deadline_at)
  ) or exists (
    select 1 from public.attempts a
    join public.ciphering_rounds c on c.attempt_id = a.id
    where a.user_id = student and a.team_id = target_team_id and a.status = 'in_progress'
      and c.question_started_at is not null and private.ciphering_worth(a.id) is not null
  ) then
    raise exception 'test_in_progress';
  end if;
end;
$$;

revoke execute on function
  private.is_ciphering_format(public.set_templates), private.ciphering_worth(uuid),
  private.ciphering_choices(uuid, uuid), private.lock_ciphering(uuid),
  private.close_ciphering(uuid), private.grade_ciphering(uuid)
from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- What the app calls
-- ---------------------------------------------------------------------------
-- Returns the round's id. If they already have one going, that's the one they get back.
create function public.start_ciphering(
  target_team_id uuid, target_template_id uuid, target_division_id uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  format public.set_templates;
  chosen_division uuid;
  round uuid;
begin
  -- Locking this row makes a second tap wait here until the first one is done.
  perform 1 from public.team_memberships
  where team_id = target_team_id and user_id = me and removed_at is null
  for update;
  if not found then
    raise exception 'not_on_team';
  end if;

  select id into round from public.attempts
  where user_id = me and team_id = target_team_id
    and status = 'in_progress' and mode = 'ciphering';
  if found then
    return round;
  end if;
  perform private.require_no_timed_set(me, target_team_id);

  select * into format from public.set_templates
  where id = target_template_id and is_active
    and (team_id is null or team_id = target_team_id);
  if not found then
    raise exception 'format_not_found';
  end if;
  if not private.is_ciphering_format(format) then
    raise exception 'format_not_supported';
  end if;
  -- What the format has already decided wins over what the student picked.
  chosen_division := coalesce((format.filters ->> 'division_id')::uuid, target_division_id);
  if chosen_division is null then
    raise exception 'division_required';
  end if;
  if (select count(*) from private.ciphering_choices(target_team_id, chosen_division))
     < format.question_count then
    raise exception 'not_enough_questions';
  end if;

  insert into public.attempts (user_id, team_id, set_template_id, mode, scoring)
  values (me, target_team_id, format.id, format.mode, format.scoring)
  returning id into round;
  insert into public.ciphering_rounds (attempt_id, division_id, question_count)
  values (round, chosen_division, format.question_count);
  return round;
end;
$$;

-- How many milliseconds the open question has had, or empty if none is open. The page calls this
-- before it draws anything, so it also cleans up: a question whose time ran out while they were
-- away gets 0, and one a coach just took out gets swapped for another without counting.
create function public.check_ciphering(target_attempt_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  attempt public.attempts := private.lock_ciphering(target_attempt_id);
  started timestamptz;
begin
  if attempt.status <> 'in_progress' then
    return null;
  end if;
  select question_started_at into started
  from public.ciphering_rounds where attempt_id = attempt.id;
  if started is null then
    return null;
  end if;
  delete from public.responses r using public.questions q
  where r.attempt_id = attempt.id and r.graded_at is null
    and q.id = r.question_id and not q.verified;
  if found then
    update public.ciphering_rounds set question_started_at = null where attempt_id = attempt.id;
    return null;
  end if;
  if private.ciphering_worth(attempt.id) is null then
    perform private.grade_ciphering(attempt.id);
    return null;
  end if;
  return extract(epoch from now() - started) * 1000;
end;
$$;

-- "I'm ready": opens this question and starts its clock. The page says which one it means, so a
-- double tap, or a retry after the Wi-Fi dropped, can't open two or restart the clock.
create function public.open_ciphering(target_attempt_id uuid, target_position integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  attempt public.attempts := private.lock_ciphering(target_attempt_id);
  next_position integer;
begin
  -- Settles a question that ran out of time first. If one is still open, that's the one they get.
  if public.check_ciphering(attempt.id) is not null then
    return;
  end if;
  select * into attempt from public.attempts where id = attempt.id;
  select count(*) + 1 into next_position from public.responses where attempt_id = attempt.id;
  if attempt.status <> 'in_progress' or target_position is distinct from next_position then
    return; -- already done: the page only needs to draw itself again
  end if;
  perform private.require_no_timed_set(attempt.user_id, attempt.team_id);

  insert into public.responses (attempt_id, question_id, position)
  select attempt.id, choice, next_position
  from private.ciphering_choices(attempt.team_id,
    (select division_id from public.ciphering_rounds where attempt_id = attempt.id)) as choice
  where not exists (
    select 1 from public.responses r where r.attempt_id = attempt.id and r.question_id = choice)
  -- Questions they've never had come first, then the ones they've had least.
  order by (
    select count(*) from public.responses r
    join public.attempts a on a.id = r.attempt_id
    where r.question_id = choice and a.user_id = attempt.user_id
  ), random()
  limit 1;
  if not found then
    -- Coaches took out so many that there's nothing left to ask.
    perform private.close_ciphering(attempt.id);
    return;
  end if;
  update public.ciphering_rounds set question_started_at = now() where attempt_id = attempt.id;
end;
$$;

-- One try. Sending it again is harmless: the first one counts.
create function public.answer_ciphering(
  target_attempt_id uuid, target_position integer, new_answer text, new_key jsonb
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  attempt public.attempts := private.lock_ciphering(target_attempt_id);
begin
  -- If time ran out, this grades it as blank, so the late answer is ignored below.
  perform public.check_ciphering(attempt.id);
  if exists (
    select 1 from public.responses
    where attempt_id = attempt.id and position = target_position and graded_at is not null
  ) then
    return;
  end if;
  if not exists (
    select 1 from public.responses where attempt_id = attempt.id and position = target_position
  ) then
    raise exception 'question_not_found';
  end if;
  if new_answer is null or private.is_typed_answer(new_answer, new_key) is not true then
    raise exception 'invalid_answer';
  end if;

  update public.responses set answer = new_answer, answer_key = new_key, answered_at = now()
  where attempt_id = attempt.id and position = target_position;
  perform private.grade_ciphering(attempt.id);
end;
$$;

-- Ends the round early. An open question gets 0. Stopping twice is harmless.
create function public.stop_ciphering(target_attempt_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  attempt public.attempts := private.lock_ciphering(target_attempt_id);
begin
  if public.check_ciphering(attempt.id) is not null then
    perform private.grade_ciphering(attempt.id);
  end if;
  if exists (select 1 from public.attempts where id = attempt.id and status = 'in_progress') then
    perform private.close_ciphering(attempt.id);
  end if;
end;
$$;

revoke execute on function
  public.start_ciphering(uuid, uuid, uuid), public.check_ciphering(uuid),
  public.open_ciphering(uuid, integer), public.answer_ciphering(uuid, integer, text, jsonb),
  public.stop_ciphering(uuid)
from public, anon;
grant execute on function
  public.start_ciphering(uuid, uuid, uuid), public.check_ciphering(uuid),
  public.open_ciphering(uuid, integer), public.answer_ciphering(uuid, integer, text, jsonb),
  public.stop_ciphering(uuid)
to authenticated;

-- ---------------------------------------------------------------------------
-- Points
-- ---------------------------------------------------------------------------
-- Ciphering pays each question the moment it's graded, like practice, so someone who leaves
-- halfway keeps what they earned. So the trigger for whole tests skips it.
drop trigger reward_test on public.attempts;
create trigger reward_test
after update of status on public.attempts
for each row
when (new.status = 'submitted' and old.status is distinct from 'submitted'
  and new.mode not in ('free_practice', 'ciphering'))
execute function private.reward_test();

-- The same as before, plus ciphering. A question only pays the first time they get it right,
-- counting both practice and ciphering. Otherwise someone could memorize a few answers and type
-- them in over and over for 12 points each. The daily problem still always pays.
create or replace function private.reward_practice_answer() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  attempt public.attempts;
begin
  select * into attempt from public.attempts where id = new.attempt_id;
  if attempt.mode not in ('free_practice', 'ciphering') then
    return null; -- tests are paid all at once by reward_test
  end if;

  if new.points <> 0 and (attempt.daily_date is not null or not exists (
    select 1 from public.responses r
    join public.attempts a on a.id = r.attempt_id
    where r.question_id = new.question_id and r.id <> new.id and r.is_correct
      and a.user_id = attempt.user_id and a.team_id = attempt.team_id
      and a.mode in ('free_practice', 'ciphering')
  )) then
    insert into public.points_ledger (user_id, team_id, attempt_id, amount, reason)
    values (attempt.user_id, attempt.team_id, attempt.id, new.points,
      case when attempt.mode = 'ciphering' then 'Ciphering question'
        when attempt.daily_date is null then 'Practice question' else 'Daily problem' end);
  end if;
  perform private.mark_day(attempt.team_id, attempt.user_id, new.graded_at);
  return null;
end;
$$;
