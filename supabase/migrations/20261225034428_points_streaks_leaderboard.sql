-- Points, daily streaks and the team leaderboard (tasks 1.15 and 1.16).
--
-- These are our own game rules, not FAMAT rules:
--   - 10 points for every right answer, in tests and in practice. Wrong and blank answers
--     give nothing, so handing in an empty test earns no points.
--   - A day counts toward a streak when the student hands in a test or checks a practice
--     question that day, in their team's time zone. A quit test never counts.
--   - The week starts Monday at midnight, in the team's time zone.
--   - The leaderboard lists the team's current students (not coaches), with their totals.
--
-- Points and days are written by triggers at the moment answers are graded, so the test
-- and practice functions don't change, and students still can't write any of these rows.
--   - A test is graded all at once, so it pays out when it's handed in (or when time ran
--     out and it gets graded later).
--   - Practice is graded one question at a time, so each checked question pays out right
--     away. Otherwise a student who left halfway would get nothing until their next visit,
--     and on the wrong day for their streak.

-- ---------------------------------------------------------------------------
-- Helpers. Nobody can call these directly.
-- ---------------------------------------------------------------------------
-- Points for one right answer. To change the game, change this in a new migration.
create function private.points_per_right_answer() returns integer
language sql immutable set search_path = '' as $$
  select 10;
$$;

-- What date a moment falls on for this team, in its time zone.
create function private.team_date(target_team_id uuid, moment timestamptz) returns date
language sql stable security definer set search_path = '' as $$
  select (moment at time zone t.time_zone)::date from public.teams t where t.id = target_team_id;
$$;

-- When this week started for the team: Monday at midnight, in its time zone.
create function private.week_start(target_team_id uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select date_trunc('week', now() at time zone t.time_zone) at time zone t.time_zone
  from public.teams t where t.id = target_team_id;
$$;

-- Marks a day as practiced. Marking the same day twice is harmless.
create function private.mark_day(target_team_id uuid, target_user_id uuid, moment timestamptz)
returns void
language sql security definer set search_path = '' as $$
  insert into public.daily_activity (team_id, user_id, activity_date)
  values (target_team_id, target_user_id, private.team_date(target_team_id, moment))
  on conflict do nothing;
$$;

-- ---------------------------------------------------------------------------
-- Paying out
-- ---------------------------------------------------------------------------
-- A test was handed in (or graded after its time ran out).
create function private.reward_test() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  right_answers integer;
begin
  select count(*) into right_answers
  from public.responses where attempt_id = new.id and is_correct;

  if right_answers > 0 then
    insert into public.points_ledger (user_id, team_id, attempt_id, amount, reason)
    values (new.user_id, new.team_id, new.id,
      right_answers * private.points_per_right_answer(),
      format('%s right in a test', right_answers));
  end if;
  -- submitted_at is the deadline for a test graded late, so the day is the day they took it.
  perform private.mark_day(new.team_id, new.user_id, new.submitted_at);
  return null;
end;
$$;

-- Only the change to "submitted" pays, so it happens once. Practice is paid per question
-- below, so it's left out here.
create trigger reward_test
after update of status on public.attempts
for each row
when (new.status = 'submitted' and old.status is distinct from 'submitted'
  and new.mode <> 'free_practice')
execute function private.reward_test();

-- A practice question was checked.
create function private.reward_practice_answer() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  attempt public.attempts;
begin
  select * into attempt from public.attempts where id = new.attempt_id;
  if attempt.mode <> 'free_practice' then
    return null; -- tests are paid all at once by reward_test
  end if;

  if new.is_correct then
    insert into public.points_ledger (user_id, team_id, attempt_id, amount, reason)
    values (attempt.user_id, attempt.team_id, attempt.id,
      private.points_per_right_answer(), 'Right in practice');
  end if;
  perform private.mark_day(attempt.team_id, attempt.user_id, new.graded_at);
  return null;
end;
$$;

-- Only the moment a question gets graded pays, so it happens once per question.
create trigger reward_practice_answer
after update of graded_at on public.responses
for each row
when (old.graded_at is null and new.graded_at is not null)
execute function private.reward_practice_answer();

-- ---------------------------------------------------------------------------
-- Reading
-- ---------------------------------------------------------------------------
-- The signed-in person's own points and streak, for the Home page.
-- The streak stays alive all day: if they haven't practiced yet today, it counts back
-- from yesterday, and `practiced_today` tells the page to nudge them.
create function public.my_progress(target_team_id uuid)
returns table (points_total integer, points_this_week integer, streak_days integer,
  practiced_today boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  today date;
  since timestamptz;
  day date;
begin
  if target_team_id is null or target_team_id not in (select private.my_team_ids()) then
    raise exception 'not_on_team';
  end if;
  today := private.team_date(target_team_id, now());
  since := private.week_start(target_team_id);

  select coalesce(sum(l.amount), 0), coalesce(sum(l.amount) filter (where l.created_at >= since), 0)
  into points_total, points_this_week
  from public.points_ledger l where l.user_id = me and l.team_id = target_team_id;

  practiced_today := exists (select 1 from public.daily_activity a
    where a.team_id = target_team_id and a.user_id = me and a.activity_date = today);

  streak_days := 0;
  day := case when practiced_today then today else today - 1 end;
  while exists (select 1 from public.daily_activity a
      where a.team_id = target_team_id and a.user_id = me and a.activity_date = day) loop
    streak_days := streak_days + 1;
    day := day - 1;
  end loop;
  return next;
end;
$$;

-- The team leaderboard: names and totals only, never anyone's answers or ledger rows.
-- Students can't read each other's points (RLS), which is why this function exists.
-- Everyone tied gets the same place.
create function public.get_leaderboard(target_team_id uuid, this_week boolean)
returns table (place integer, display_name text, points integer, is_me boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  since timestamptz;
begin
  if target_team_id is null or target_team_id not in (select private.my_team_ids()) then
    raise exception 'not_on_team';
  end if;
  since := case when this_week then private.week_start(target_team_id) else '-infinity' end;

  return query
    select
      (rank() over (order by coalesce(sum(l.amount), 0) desc))::integer,
      p.display_name,
      coalesce(sum(l.amount), 0)::integer,
      m.user_id = auth.uid()
    from public.team_memberships m
    join public.profiles p on p.id = m.user_id
    left join public.points_ledger l
      on l.team_id = m.team_id and l.user_id = m.user_id and l.created_at >= since
    where m.team_id = target_team_id and m.removed_at is null and m.role = 'student'
    group by m.user_id, p.display_name
    order by 1, 2;
end;
$$;

-- ---------------------------------------------------------------------------
-- Who can call what
-- ---------------------------------------------------------------------------
revoke execute on function
  private.points_per_right_answer(), private.team_date(uuid, timestamptz),
  private.week_start(uuid), private.mark_day(uuid, uuid, timestamptz),
  private.reward_test(), private.reward_practice_answer()
from public, anon, authenticated;

revoke execute on function public.my_progress(uuid), public.get_leaderboard(uuid, boolean)
from public, anon;
grant execute on function public.my_progress(uuid), public.get_leaderboard(uuid, boolean)
to authenticated;
