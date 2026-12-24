-- The timed-set engine: start a set, save answers, submit and grade (task 1.11).
--
-- Students still can't write to attempts or responses. They can only call these three
-- functions, which check everything first:
--   start_set()    picks the questions and starts the clock
--   save_answer()  saves one answer
--   submit_set()   grades the whole set at once, which unlocks the correct answers
--
-- Each function either finishes completely or changes nothing, so a crash can't leave a
-- half-graded test. They run as the signed-in student, so our server doesn't need the
-- secret key. The rules (how many questions, how long, how many points) all come from the
-- set_templates row, never from this file.

-- ---------------------------------------------------------------------------
-- One timed set at a time
-- ---------------------------------------------------------------------------
-- start_set() already makes sure of this. The index is a second lock on the same door,
-- and makes "do I have a test going?" quick to look up.
create unique index one_timed_set_at_a_time on public.attempts (user_id, team_id)
  where status = 'in_progress' and deadline_at is not null;

-- ---------------------------------------------------------------------------
-- Helpers. Nobody can call these directly.
-- ---------------------------------------------------------------------------
-- An answer tapped in the last second still has to travel here over school Wi-Fi. This is
-- our own choice, not a FAMAT rule, and the page's timer doesn't mention it.
create function private.is_past_deadline(deadline timestamptz) returns boolean
language sql stable set search_path = '' as $$
  -- No deadline = untimed = never too late.
  select coalesce(now() > deadline + interval '10 seconds', false);
$$;

-- Is this one of the question's choices? With four choices, E isn't.
create function private.is_choice(answer text, choices text[]) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(
    answer in ('A', 'B', 'C', 'D', 'E') and ascii(answer) - ascii('A') < cardinality(choices),
    false);
$$;

-- Can start_set() run this format? Ciphering, speed and the rest come later, and a coach
-- can edit formats, so check instead of assuming.
create function private.is_supported_format(format public.set_templates) returns boolean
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
    -- Whole numbers only. A missing one makes this whole check come out empty, so "no".
    and format.scoring ->> 'correct' ~ '^-?\d{1,4}$'
    and format.scoring ->> 'wrong' ~ '^-?\d{1,4}$'
    and format.scoring ->> 'blank' ~ '^-?\d{1,4}$',
    false);
$$;

-- Grades every question in an attempt that isn't graded yet, then closes it. Only call this
-- after checking whose attempt it is and locking its row.
create function private.grade_attempt(target_attempt_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  rules jsonb;
  total integer;
begin
  -- The copy saved with the attempt, so editing a format doesn't change a test in progress.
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
      -- If someone deleted the answer key in the middle of a test, nobody can say who was
      -- right, so count the question as blank.
      mine.answer is null or a.correct_choice is null as is_blank,
      coalesce(mine.answer = a.correct_choice, false) as is_correct
    from public.responses mine
    left join public.question_answers a on a.question_id = mine.question_id
    where mine.attempt_id = target_attempt_id and mine.graded_at is null
  ) graded
  where r.id = graded.id;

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

revoke execute on function
  private.is_past_deadline(timestamptz), private.is_choice(text, text[]),
  private.is_supported_format(public.set_templates), private.grade_attempt(uuid)
from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Start
-- ---------------------------------------------------------------------------
-- Returns the attempt's id. If the student already has a timed set going, that's the one
-- they get back, so a double tap or a second device can't start two.
create function public.start_set(
  target_team_id uuid,
  target_template_id uuid,
  target_division_id uuid default null,
  target_topic_id uuid default null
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
  if format.mode = 'topic' then
    chosen_topic := coalesce(chosen_topic, target_topic_id);
    if chosen_topic is null then
      raise exception 'topic_required';
    end if;
  end if;
  if chosen_division is null then
    raise exception 'division_required';
  end if;

  insert into public.attempts (user_id, team_id, set_template_id, mode, scoring, deadline_at)
  values (me, target_team_id, format.id, format.mode, format.scoring,
    now() + make_interval(secs => format.time_limit_seconds))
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

-- ---------------------------------------------------------------------------
-- Save one answer
-- ---------------------------------------------------------------------------
-- An empty answer clears it, back to blank.
create function public.save_answer(
  target_attempt_id uuid,
  target_position integer,
  new_answer text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  attempt public.attempts;
  options text[];
begin
  -- The lock means an answer can't slip in while the set is being graded.
  select * into attempt from public.attempts
  where id = target_attempt_id and user_id = auth.uid()
    and team_id in (select private.my_team_ids())
  for update;
  if not found then
    raise exception 'attempt_not_found';
  end if;
  if attempt.status <> 'in_progress' then
    raise exception 'already_submitted';
  end if;
  if private.is_past_deadline(attempt.deadline_at) then
    raise exception 'time_is_up';
  end if;

  select q.choices into options from public.responses r
  join public.questions q on q.id = r.question_id
  where r.attempt_id = attempt.id and r.position = target_position and r.graded_at is null;
  if not found then
    raise exception 'question_not_found';
  end if;
  if new_answer is not null and not private.is_choice(new_answer, options) then
    raise exception 'invalid_answer';
  end if;

  update public.responses set
    answer = new_answer,
    answered_at = case when new_answer is null then null else now() end
  where attempt_id = attempt.id and position = target_position;
end;
$$;

-- ---------------------------------------------------------------------------
-- Submit
-- ---------------------------------------------------------------------------
-- Returns the score. Submitting twice is harmless: the second time only returns the score.
--
-- `unsaved_answers` is for answers that never got saved because the Wi-Fi dropped, by
-- position: {"3": "B", "7": null}. They only count while there's time left. Anything in
-- there that doesn't make sense is skipped, because an error would leave the student
-- unable to hand in their test.
create function public.submit_set(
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
  for update;
  if not found then
    raise exception 'attempt_not_found';
  end if;
  if attempt.status = 'submitted' then
    return attempt.score;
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

-- New functions start closed (see migration 1), so open these three to signed-in people.
revoke execute on function
  public.start_set(uuid, uuid, uuid, uuid), public.save_answer(uuid, integer, text),
  public.submit_set(uuid, jsonb)
from public, anon;
grant execute on function
  public.start_set(uuid, uuid, uuid, uuid), public.save_answer(uuid, integer, text),
  public.submit_set(uuid, jsonb)
to authenticated;
