-- Quitting a timed set: it isn't scored, and it can't be continued.
--
-- The attempt stays, marked "quit", with no score and nothing graded. That way:
--   - The correct answers stay locked, so quitting can't be used to look them up.
--   - Its questions still count as seen, so the next test starts with different ones.
-- Anything that adds up scores or points must only use "submitted" attempts.

alter table public.attempts drop constraint attempts_status_check;
alter table public.attempts add constraint attempts_status_check
  check (status in ('in_progress', 'submitted', 'quit'));

-- Quitting twice is harmless.
create function public.quit_set(target_attempt_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  attempt public.attempts;
begin
  -- The lock means a set can't be quit while it's being graded, or the other way around.
  select * into attempt from public.attempts
  where id = target_attempt_id and user_id = auth.uid()
    and team_id in (select private.my_team_ids())
    and deadline_at is not null -- free practice has nothing to quit
  for update;
  if not found then
    raise exception 'attempt_not_found';
  end if;
  if attempt.status = 'submitted' then
    raise exception 'already_submitted';
  end if;
  -- Once time runs out, the test is over and gets graded.
  if attempt.status = 'in_progress' and private.is_past_deadline(attempt.deadline_at) then
    raise exception 'time_is_up';
  end if;

  update public.attempts set status = 'quit' where id = attempt.id;
end;
$$;

revoke execute on function public.quit_set(uuid) from public, anon;
grant execute on function public.quit_set(uuid) to authenticated;

-- The same as before, except that it refuses a set that was quit. (Another device could
-- still have the test open.) save_answer() already refuses anything not in progress.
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
