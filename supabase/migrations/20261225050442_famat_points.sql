-- Points now match FAMAT scoring (Andy, Dec 25, 2026). Before this, every right answer was
-- worth 10 points, which had nothing to do with the score on the results page.
--
--   - A test earns exactly its score: +5 right, 0 wrong, +1 blank.
--   - A practice question earns what the practice format says: 5 if right, otherwise 0.
--     Practice has no points for a blank, because there a blank means "Show answer".
--
-- Nothing here says "5". The triggers copy the points the grading already worked out from the
-- format's scoring rules. So a format with other rules, like ciphering's 12/8/4, will pay its
-- own score without changing this.

-- ---------------------------------------------------------------------------
-- Paying out
-- ---------------------------------------------------------------------------
-- A test was handed in (or graded after its time ran out).
create or replace function private.reward_test() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- The ledger doesn't take rows worth 0.
  if new.score <> 0 then
    insert into public.points_ledger (user_id, team_id, attempt_id, amount, reason)
    values (new.user_id, new.team_id, new.id, new.score, 'Test score');
  end if;
  -- submitted_at is the deadline for a test graded late, so the day is the day they took it.
  perform private.mark_day(new.team_id, new.user_id, new.submitted_at);
  return null;
end;
$$;

-- A practice question was checked.
create or replace function private.reward_practice_answer() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  attempt public.attempts;
begin
  select * into attempt from public.attempts where id = new.attempt_id;
  if attempt.mode <> 'free_practice' then
    return null; -- tests are paid all at once by reward_test
  end if;

  if new.points <> 0 then
    insert into public.points_ledger (user_id, team_id, attempt_id, amount, reason)
    values (attempt.user_id, attempt.team_id, attempt.id, new.points, 'Practice question');
  end if;
  perform private.mark_day(attempt.team_id, attempt.user_id, new.graded_at);
  return null;
end;
$$;

-- Nothing uses this anymore.
drop function private.points_per_right_answer();

-- ---------------------------------------------------------------------------
-- Practice: 5 for a right answer instead of 1
-- ---------------------------------------------------------------------------
-- Only if it still has its starting rules, so a coach's edit isn't lost.
update public.set_templates
set scoring = '{"shape": "per_answer", "correct": 5, "wrong": 0, "blank": 0}'
where id = '00000000-0000-4000-8000-000000000203'
  and scoring = '{"shape": "per_answer", "correct": 1, "wrong": 0, "blank": 0}';

-- Practice sets someone is in the middle of keep their own copy of the rules.
update public.attempts
set scoring = '{"shape": "per_answer", "correct": 5, "wrong": 0, "blank": 0}'
where mode = 'free_practice' and status = 'in_progress'
  and scoring = '{"shape": "per_answer", "correct": 1, "wrong": 0, "blank": 0}';

-- ---------------------------------------------------------------------------
-- Points already earned under the old rule
-- ---------------------------------------------------------------------------
update public.points_ledger set amount = 5, reason = 'Practice question'
where reason = 'Right in practice' and amount = 10;

update public.points_ledger l set amount = a.score, reason = 'Test score'
from public.attempts a
where a.id = l.attempt_id and l.reason like '% right in a test' and a.score <> 0;
