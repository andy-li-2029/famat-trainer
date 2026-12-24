-- Free practice (task 1.12): questions one at a time, no clock, answer shown right away.
--
-- It uses the same tables as timed sets: one attempt, with one response per question. The
-- difference is that each response is graded by itself, the moment the student checks it.
--   start_practice()   picks the questions
--   check_answer()     grades one question, which unlocks its correct answer
--   finish_practice()  ends the set early (checking the last question ends it too)
--
-- Practice shows correct answers, so it stops while the student has a timed test going.
-- Otherwise they could look up a test question here.

-- ---------------------------------------------------------------------------
-- The format
-- ---------------------------------------------------------------------------
-- 10 questions is our choice, not a FAMAT rule, and coaches can edit it like any other
-- format. One point per right answer makes the score "how many you got right". What
-- practice is worth on the leaderboard gets decided in task 1.15.
insert into public.set_templates
  (id, name, mode, question_count, time_limit_seconds, one_at_a_time, filters, scoring, sort_order)
values
  ('00000000-0000-4000-8000-000000000203', 'Free practice', 'free_practice', 10, null, true, '{}',
    '{"shape": "per_answer", "correct": 1, "wrong": 0, "blank": 0}', 3)
on conflict do nothing;

-- Starting a new practice set ends the old one. This makes sure of it.
create unique index one_practice_set_at_a_time on public.attempts (user_id, team_id)
  where status = 'in_progress' and mode = 'free_practice';

-- ---------------------------------------------------------------------------
-- Grading, shared with timed sets
-- ---------------------------------------------------------------------------
-- Grades one question, or every question if no position is given. Never grades one twice.
-- This was part of grade_attempt(). It's on its own now so both kinds of set use the same rules.
create function private.grade_responses(target_attempt_id uuid, only_position integer default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  rules jsonb;
begin
  -- The copy saved with the attempt, so editing a format doesn't change a set in progress.
  select scoring into rules from public.attempts where id = target_attempt_id;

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
      mine.answer is null or a.correct_choice is null as is_blank,
      coalesce(mine.answer = a.correct_choice, false) as is_correct
    from public.responses mine
    left join public.question_answers a on a.question_id = mine.question_id
    where mine.attempt_id = target_attempt_id and mine.graded_at is null
      and (only_position is null or mine.position = only_position)
  ) graded
  where r.id = graded.id;
end;
$$;

-- Works the same as before.
create or replace function private.grade_attempt(target_attempt_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  total integer;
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

-- ---------------------------------------------------------------------------
-- Helpers. Nobody can call these directly.
-- ---------------------------------------------------------------------------
-- Can start_practice() run this format?
create function private.is_practice_format(format public.set_templates) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(
    format.mode = 'free_practice'
    and format.question_count is not null
    and format.time_limit_seconds is null
    and format.question_time_limit_seconds is null
    -- A filter we don't know would be ignored, and students would get the wrong questions.
    and format.filters - 'division_id' - 'topic_id' = '{}'
    and format.scoring ->> 'shape' = 'per_answer'
    and format.scoring ->> 'correct' ~ '^-?\d{1,4}$'
    and format.scoring ->> 'wrong' ~ '^-?\d{1,4}$'
    and format.scoring ->> 'blank' ~ '^-?\d{1,4}$',
    false);
$$;

-- A question's number on its original test: "#12" gives 12. Empty if it doesn't have one.
create function private.question_number(source_detail text) returns integer
language sql immutable set search_path = '' as $$
  select substring(source_detail from '^#(\d{1,4})$')::integer;
$$;

-- Stops with an error if this student has a timed test going on this team. Call it after
-- locking their membership row: start_set() locks the same row, so a test can't start in
-- between this check and showing an answer.
create function private.require_no_timed_set(student uuid, target_team_id uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.attempts
    where user_id = student and team_id = target_team_id
      and status = 'in_progress' and deadline_at is not null
      -- Once time is up no more answers can be saved, so there's nothing left to protect.
      and not private.is_past_deadline(deadline_at)
  ) then
    raise exception 'test_in_progress';
  end if;
end;
$$;

-- Finds this student's own practice set and locks it, or stops with an error.
create function private.lock_practice(target_attempt_id uuid) returns public.attempts
language plpgsql security definer set search_path = '' as $$
declare
  attempt public.attempts;
begin
  -- Membership first, then the attempt: the same order as start_set() and start_practice(),
  -- so two of them can never end up waiting for each other.
  perform 1 from public.team_memberships m
  where m.user_id = auth.uid() and m.removed_at is null
    and m.team_id = (select a.team_id from public.attempts a where a.id = target_attempt_id)
  for update;
  if not found then
    raise exception 'attempt_not_found';
  end if;

  select * into attempt from public.attempts
  where id = target_attempt_id and user_id = auth.uid() and mode = 'free_practice'
  for update;
  if not found then
    raise exception 'attempt_not_found';
  end if;
  return attempt;
end;
$$;

-- Ends a practice set. Questions the student never got to are taken off it, so they still
-- count as new and nobody gets marked blank on a question they didn't see.
create function private.close_practice(target_attempt_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  total integer;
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

revoke execute on function
  private.grade_responses(uuid, integer), private.is_practice_format(public.set_templates),
  private.question_number(text), private.require_no_timed_set(uuid, uuid),
  private.lock_practice(uuid), private.close_practice(uuid)
from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Start
-- ---------------------------------------------------------------------------
-- Returns the attempt's id. Unlike a mock test, a set can be shorter than the format says:
-- if only 4 questions match, they get those 4.
--
-- `lowest_number` and `highest_number` filter by the question's number on its original test,
-- which stands in for difficulty (docs/DATA_MODEL.md).
create function public.start_practice(
  target_team_id uuid,
  target_template_id uuid,
  target_division_id uuid default null,
  target_topic_id uuid default null,
  lowest_number integer default null,
  highest_number integer default null,
  only_missed boolean default false
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  format public.set_templates;
  chosen_division uuid;
  chosen_topic uuid;
  unfinished uuid;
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

  -- What the format has already decided wins over what the student picked.
  chosen_division := coalesce((format.filters ->> 'division_id')::uuid, target_division_id);
  chosen_topic := coalesce((format.filters ->> 'topic_id')::uuid, target_topic_id);
  if chosen_division is null then
    raise exception 'division_required';
  end if;

  select id into unfinished from public.attempts
  where user_id = me and team_id = target_team_id
    and status = 'in_progress' and mode = 'free_practice'
  for update;
  if found then
    perform private.close_practice(unfinished);
  end if;

  insert into public.attempts (user_id, team_id, set_template_id, mode, scoring)
  values (me, target_team_id, format.id, format.mode, format.scoring)
  returning id into new_attempt;

  -- This function skips RLS, so "verified" and "this team's" have to be checked here.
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
      -- A question without a number doesn't match any range.
      and (lowest_number is null or private.question_number(q.source_detail) >= lowest_number)
      and (highest_number is null or private.question_number(q.source_detail) <= highest_number)
      -- "Missed" goes by the last time they were graded on it, in a test or in practice.
      -- Wrong and blank both count. Getting it right takes it off the list.
      and (only_missed is not true or (
        select not r.is_correct from public.responses r
        join public.attempts a on a.id = r.attempt_id
        where r.question_id = q.id and a.user_id = me and r.graded_at is not null
        order by r.graded_at desc
        limit 1))
    -- Questions they've never had come first, then the ones they've had least.
    order by (
      select count(*) from public.responses r
      join public.attempts a on a.id = r.attempt_id
      where r.question_id = q.id and a.user_id = me
    ), random()
    limit format.question_count
  ) chosen;

  get diagnostics picked = row_count;
  if picked = 0 then
    -- An error undoes everything above, so their old set stays open too.
    raise exception 'no_questions';
  end if;
  return new_attempt;
end;
$$;

-- ---------------------------------------------------------------------------
-- Check one answer
-- ---------------------------------------------------------------------------
-- An empty answer means "show me the answer", and counts as a miss. Checking the same
-- question twice changes nothing, so a double tap is harmless and nobody can fix an answer
-- after seeing the right one.
create function public.check_answer(
  target_attempt_id uuid,
  target_position integer,
  new_answer text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  attempt public.attempts := private.lock_practice(target_attempt_id);
  options text[];
  was_graded boolean;
begin
  select q.choices, r.graded_at is not null into options, was_graded
  from public.responses r
  join public.questions q on q.id = r.question_id
  where r.attempt_id = attempt.id and r.position = target_position;
  if not found then
    raise exception 'question_not_found';
  end if;
  if was_graded then
    return;
  end if;
  perform private.require_no_timed_set(attempt.user_id, attempt.team_id);
  if new_answer is not null and not private.is_choice(new_answer, options) then
    raise exception 'invalid_answer';
  end if;

  update public.responses set
    answer = new_answer,
    answered_at = case when new_answer is null then null else now() end
  where attempt_id = attempt.id and position = target_position;
  perform private.grade_responses(attempt.id, target_position);

  if not exists (
    select 1 from public.responses where attempt_id = attempt.id and graded_at is null
  ) then
    perform private.close_practice(attempt.id);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Finish early
-- ---------------------------------------------------------------------------
-- Finishing twice is harmless.
create function public.finish_practice(target_attempt_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  attempt public.attempts := private.lock_practice(target_attempt_id);
begin
  if attempt.status = 'in_progress' then
    perform private.close_practice(attempt.id);
  end if;
end;
$$;

revoke execute on function
  public.start_practice(uuid, uuid, uuid, uuid, integer, integer, boolean),
  public.check_answer(uuid, integer, text), public.finish_practice(uuid)
from public, anon;
grant execute on function
  public.start_practice(uuid, uuid, uuid, uuid, integer, integer, boolean),
  public.check_answer(uuid, integer, text), public.finish_practice(uuid)
to authenticated;

-- ---------------------------------------------------------------------------
-- submit_set() is only for timed sets now
-- ---------------------------------------------------------------------------
-- The same as before, except that it won't take a practice set. It grades everything at
-- once, so a student could have used it to unlock practice answers during a test.
create or replace function public.submit_set(
  target_attempt_id uuid,
  unsaved_answers jsonb default '{}'
) returns integer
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
