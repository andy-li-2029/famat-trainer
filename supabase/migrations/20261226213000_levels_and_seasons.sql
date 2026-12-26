-- Levels, seasons and divisions on the leaderboard (tasks 2.5 and 2.17).
--
-- These are our own game choices (Andy, Dec 26, 2026), not FAMAT rules:
--   - The leaderboard shows this week or this season. A season starts August 1 at midnight, team
--     time, so nobody starts the year far behind someone who's been here for three.
--   - A level comes from every point someone has ever earned on this team, so it never starts over.
--     The names and cutoffs are in src/lib/levels.ts, because only the pages use them.
--   - The page can show one division or a few, so each row says which division it is.
--
-- Nothing new is saved and nothing is deleted. Points from past seasons stay in points_ledger.

-- When the season that this moment falls in started. To move it, change the 8 (August) in a new
-- migration.
create function private.season_start(target_team_id uuid, moment timestamptz) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select make_date(
      extract(year from local.at)::integer - case when extract(month from local.at) < 8 then 1 else 0 end,
      8, 1)::timestamp at time zone t.time_zone
  from public.teams t
  cross join lateral (select moment at time zone t.time_zone as at) local
  where t.id = target_team_id;
$$;

revoke execute on function private.season_start(uuid, timestamptz) from public, anon, authenticated;

-- The same as before, except that `this_week = false` now means this season instead of all time,
-- and there are two new columns at the end. It's called the same way, so the app from before this
-- change keeps working. What a function gives back can't be changed in place, so the old one has
-- to go first.
drop function public.get_leaderboard(uuid, boolean);
create function public.get_leaderboard(target_team_id uuid, this_week boolean)
returns table (place integer, display_name text, points integer, is_me boolean,
  mock_points integer, topic_points integer, ciphering_points integer, practice_points integer,
  daily_solved integer, division_id uuid, points_ever integer)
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
      coalesce(d.solved, 0)::integer,
      p.division_id,
      coalesce(v.total, 0)::integer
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
