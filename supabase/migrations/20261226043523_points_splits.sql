-- Where everyone's points came from, and a count of daily problems (task 2.16).
--
-- These are our own game choices (Andy, with Shawn's OK, Dec 25, 2026), not FAMAT rules:
--   - Teammates can see each other's points split four ways: mock tests, topic tests,
--     ciphering and practice. The four always add up to the total.
--   - The daily problem's points stay in practice. What gets counted is how many someone got
--     right. Which days they missed is only for them.
--
-- Nothing new is saved. Every points row already knows its set, and every set knows its kind.

-- The same as before, plus the split. What a function gives back can't be changed in place, so
-- the old one has to go first. The app from before this change ignores the new columns.
drop function public.get_leaderboard(uuid, boolean);
create function public.get_leaderboard(target_team_id uuid, this_week boolean)
returns table (place integer, display_name text, points integer, is_me boolean,
  mock_points integer, topic_points integer, ciphering_points integer, practice_points integer,
  daily_solved integer)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  since timestamptz;
  since_day date;
begin
  if target_team_id is null or target_team_id not in (select private.my_team_ids()) then
    raise exception 'not_on_team';
  end if;
  since := case when this_week then private.week_start(target_team_id) else '-infinity' end;
  since_day := case when this_week then private.team_date(target_team_id, since) else '-infinity' end;

  return query
    with earned as (
      select l.user_id,
        sum(l.amount) as total,
        coalesce(sum(l.amount) filter (where a.mode = 'mock'), 0) as mock,
        coalesce(sum(l.amount) filter (where a.mode = 'topic'), 0) as topic,
        coalesce(sum(l.amount) filter (where a.mode = 'ciphering'), 0) as ciphering
      from public.points_ledger l
      left join public.attempts a on a.id = l.attempt_id
      where l.team_id = target_team_id and l.created_at >= since
      group by l.user_id
    ), daily as (
      select a.user_id, count(*) as solved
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
      -- Everything that's left, so the four always add up to the total.
      coalesce(e.total - e.mock - e.topic - e.ciphering, 0)::integer,
      coalesce(d.solved, 0)::integer
    from public.team_memberships m
    join public.profiles p on p.id = m.user_id
    left join earned e on e.user_id = m.user_id
    left join daily d on d.user_id = m.user_id
    where m.team_id = target_team_id and m.removed_at is null and m.role = 'student'
    order by 1, 2;
end;
$$;

-- The signed-in person's own daily problems: how many they've ever gotten right, and how each
-- day of this week went, Monday first. A day is true (right), false (tried it) or empty.
create function public.my_daily_count(target_team_id uuid)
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
    )
    select
      (select count(*) from mine where got_it)::integer,
      (select array_agg(mine.got_it order by n)
        from generate_series(0, 6) as n left join mine on mine.day = monday + n);
end;
$$;

revoke execute on function public.get_leaderboard(uuid, boolean), public.my_daily_count(uuid)
from public, anon;
grant execute on function public.get_leaderboard(uuid, boolean), public.my_daily_count(uuid)
to authenticated;
