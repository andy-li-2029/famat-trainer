-- A practice or ciphering question now pays once per season instead of once ever (Andy, Dec 27,
-- 2026). Some people practice the same division two years in a row (Mu, for juniors who take
-- Statistics and Calculus together), and they'd earn nothing for the questions they got right the
-- first year. Seasons start August 1, the same as on the leaderboard.
--
-- Everything else is the same as before: only the first right answer pays, counting practice and
-- ciphering together, and the daily problem always pays. Points already earned don't change.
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
      and r.graded_at >= private.season_start(attempt.team_id, new.graded_at)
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
