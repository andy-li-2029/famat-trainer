-- Free practice: pick questions by the test they came from (task 1.12).
--
-- A student can ask for one test, or for a whole level, such as every regional.

-- ---------------------------------------------------------------------------
-- Start
-- ---------------------------------------------------------------------------
-- The same function as before, plus `target_source_level` and `target_source_id`. The old one
-- has to go first: adding inputs makes a second function with the same name, and then a call
-- could mean either one. Both new inputs can be left out, so the live app keeps working until
-- its update arrives.
drop function public.start_practice(uuid, uuid, uuid, uuid, integer, integer, boolean);

create function public.start_practice(
  target_team_id uuid,
  target_template_id uuid,
  target_division_id uuid default null,
  target_topic_id uuid default null,
  lowest_number integer default null,
  highest_number integer default null,
  only_missed boolean default false,
  target_source_level text default null,
  target_source_id uuid default null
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
      and (target_source_id is null or q.source_id = target_source_id)
      and (target_source_level is null or exists (
        select 1 from public.sources s
        where s.id = q.source_id and s.level = target_source_level))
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

revoke execute on function
  public.start_practice(uuid, uuid, uuid, uuid, integer, integer, boolean, text, uuid)
from public, anon;
grant execute on function
  public.start_practice(uuid, uuid, uuid, uuid, integer, integer, boolean, text, uuid)
to authenticated;

-- ---------------------------------------------------------------------------
-- Counts for the picker
-- ---------------------------------------------------------------------------
-- For each test, how many questions a student on this team could get in practice, per
-- division. Tests with none are left out, so the list only has ones worth picking.
--
-- Read only. It runs as the caller, like topic_question_counts(), so RLS decides what it can
-- count. It checks "verified" itself because coaches can see unverified questions too.
create function public.source_question_counts(target_team_id uuid)
returns table (
  division_id uuid, source_id uuid, source_name text, level text, year smallint, ready integer
)
language sql stable security invoker set search_path = '' as $$
  select q.division_id, s.id, s.name, s.level, s.year, count(*)::integer
  from public.sources s
  join public.questions q on q.source_id = s.id
  where q.team_id = target_team_id
    and q.verified
    and q.question_type = 'multiple_choice'
  group by q.division_id, s.id
  order by s.year desc nulls last, s.name;
$$;

revoke execute on function public.source_question_counts(uuid) from public, anon;
grant execute on function public.source_question_counts(uuid) to authenticated;
