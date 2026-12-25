-- Free practice, part 3: pick a contest by month, choose how many questions and in what order,
-- or keep going with no limit. Also stops practice from paying twice for the same question.

-- ---------------------------------------------------------------------------
-- Which month a test is from
-- ---------------------------------------------------------------------------
-- Regionals and statewides in the same month cover the same topics, so students pick a month.
-- The month is already in the test's name ("January Regional 2099"). "Generated" means the
-- database works it out from the name and keeps it right, so uploads don't have to send it.
alter table public.sources add column month smallint generated always as (
  case
    when name ~ '\mJanuary\M' then 1
    when name ~ '\mFebruary\M' then 2
    when name ~ '\mMarch\M' then 3
    when name ~ '\mApril\M' then 4
    when name ~ '\mMay\M' then 5
    when name ~ '\mJune\M' then 6
    when name ~ '\mJuly\M' then 7
    when name ~ '\mAugust\M' then 8
    when name ~ '\mSeptember\M' then 9
    when name ~ '\mOctober\M' then 10
    when name ~ '\mNovember\M' then 11
    when name ~ '\mDecember\M' then 12
  end
) stored;

-- The contest a student picks: "month_1" for January regionals and statewides together, or the
-- level itself for the rest. The app's list is in src/lib/contests.ts.
create function private.contest(level text, month smallint) returns text
language sql immutable set search_path = '' as $$
  select case when level in ('regional', 'statewide') then 'month_' || month else level end;
$$;
revoke execute on function private.contest(text, smallint) from public, anon;
grant execute on function private.contest(text, smallint) to authenticated;

-- ---------------------------------------------------------------------------
-- Counts for the pickers
-- ---------------------------------------------------------------------------
-- How many questions a student could get, for each division, contest and topic. An empty
-- contest means "any contest", and an empty topic means "any topic". A question can have two
-- topics, so the app can't add these up itself.
--
-- Read only, and runs as the caller, like the other count functions.
create function public.practice_counts(target_team_id uuid)
returns table (division_id uuid, contest text, topic_id uuid, topic_name text, ready integer)
language sql stable security invoker set search_path = '' as $$
  with ready_question as (
    select q.id, q.division_id, private.contest(s.level, s.month) as contest
    from public.questions q
    join public.sources s on s.id = q.source_id
    where q.team_id = target_team_id and q.verified and q.question_type = 'multiple_choice'
  )
  select q.division_id, q.contest, null::uuid, null::text, count(*)::integer
  from ready_question q
  group by grouping sets ((q.division_id), (q.division_id, q.contest))
  -- A test with no level has no contest. "Any contest" already counts it.
  having grouping(q.contest) = 1 or q.contest is not null
  union all
  select q.division_id, q.contest, t.id, t.name, count(*)::integer
  from ready_question q
  join public.question_topics qt on qt.question_id = q.id
  join public.topics t on t.id = qt.topic_id
  group by grouping sets ((q.division_id, t.id, t.name), (q.division_id, q.contest, t.id, t.name))
  having grouping(q.contest) = 1 or q.contest is not null
  order by 4;
$$;
revoke execute on function public.practice_counts(uuid) from public, anon;
grant execute on function public.practice_counts(uuid) to authenticated;

-- The list of single tests also needs the month now, to sort by. A function's columns can't be
-- changed in place. Adding one is safe for the live app, which ignores columns it doesn't know.
drop function public.source_question_counts(uuid);
create function public.source_question_counts(target_team_id uuid)
returns table (
  division_id uuid, source_id uuid, source_name text, level text, year smallint, month smallint,
  ready integer
)
language sql stable security invoker set search_path = '' as $$
  select q.division_id, s.id, s.name, s.level, s.year, s.month, count(*)::integer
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

-- ---------------------------------------------------------------------------
-- Picking questions
-- ---------------------------------------------------------------------------
-- What an unlimited set was started with, so it can keep picking. Empty for every other set.
alter table public.attempts add column endless_filters jsonb;

-- Adds up to `how_many` questions to the end of a practice set, and returns how many it found.
-- Never adds one that's already in the set.
create function private.add_practice_questions(
  target_attempt_id uuid, filters jsonb, how_many integer, easy_first boolean
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  attempt public.attempts;
  last_position integer;
  picked integer;
begin
  select * into attempt from public.attempts where id = target_attempt_id;
  select coalesce(max(position), 0) into last_position
  from public.responses where attempt_id = attempt.id;

  -- This function skips RLS, so "verified" and "this team's" have to be checked here.
  insert into public.responses (attempt_id, question_id, position)
  -- Easy to hard goes by the question's number on its test. Otherwise shuffle again, or the
  -- new questions would always come before the repeats.
  select attempt.id, chosen.id, last_position + row_number() over (
    order by case when easy_first then chosen.number end nulls last, random())
  from (
    select q.id, private.question_number(q.source_detail) as number
    from public.questions q
    join public.sources s on s.id = q.source_id
    where q.team_id = attempt.team_id
      and q.division_id = (filters ->> 'division_id')::uuid
      and q.verified
      and q.question_type = 'multiple_choice'
      and not exists (
        select 1 from public.responses r where r.attempt_id = attempt.id and r.question_id = q.id)
      and (filters ->> 'topic_id' is null or exists (
        select 1 from public.question_topics t
        where t.question_id = q.id and t.topic_id = (filters ->> 'topic_id')::uuid))
      and (filters ->> 'source_id' is null or s.id = (filters ->> 'source_id')::uuid)
      and (filters ->> 'contest' is null
        or private.contest(s.level, s.month) = filters ->> 'contest')
      -- A question without a number doesn't match any range.
      and (filters ->> 'lowest_number' is null
        or private.question_number(q.source_detail) >= (filters ->> 'lowest_number')::integer)
      and (filters ->> 'highest_number' is null
        or private.question_number(q.source_detail) <= (filters ->> 'highest_number')::integer)
      -- "Missed" goes by the last time they were graded on it, in a test or in practice.
      -- Wrong and blank both count. Getting it right takes it off the list.
      and ((filters ->> 'only_missed')::boolean is not true or (
        select not r.is_correct from public.responses r
        join public.attempts a on a.id = r.attempt_id
        where r.question_id = q.id and a.user_id = attempt.user_id and r.graded_at is not null
        order by r.graded_at desc
        limit 1))
    -- Questions they've never had come first, then the ones they've had least.
    order by (
      select count(*) from public.responses r
      join public.attempts a on a.id = r.attempt_id
      where r.question_id = q.id and a.user_id = attempt.user_id
    ), random()
    limit how_many
  ) chosen;

  get diagnostics picked = row_count;
  return picked;
end;
$$;
revoke execute on function private.add_practice_questions(uuid, jsonb, integer, boolean)
from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Start
-- ---------------------------------------------------------------------------
-- Takes the filters as one object, so the next filter won't need a new function:
--   division_id (required unless the format has one), topic_id, source_id, contest,
--   lowest_number, highest_number, only_missed
-- `wanted_count` is how many questions, or empty for the format's own number. An `endless`
-- set starts with one question, and check_answer() adds the next one each time.
--
-- The older start_practice(), with one input per filter, stays until the live app stops using
-- it. Then a later migration removes it.
create function public.start_practice(
  target_team_id uuid,
  target_template_id uuid,
  filters jsonb,
  wanted_count integer default null,
  endless boolean default false,
  easy_first boolean default false
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  format public.set_templates;
  all_filters jsonb;
  unfinished uuid;
  new_attempt uuid;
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

  -- A filter we don't know would be ignored, and students would get the wrong questions.
  if jsonb_typeof(filters) is distinct from 'object'
     or filters - array['division_id', 'topic_id', 'source_id', 'contest',
       'lowest_number', 'highest_number', 'only_missed'] <> '{}' then
    raise exception 'unknown_filter';
  end if;
  if wanted_count not between 1 and 100 then
    raise exception 'invalid_count';
  end if;
  -- What the format has already decided wins over what the student picked.
  all_filters := filters || format.filters;
  if all_filters ->> 'division_id' is null then
    raise exception 'division_required';
  end if;

  select id into unfinished from public.attempts
  where user_id = me and team_id = target_team_id
    and status = 'in_progress' and mode = 'free_practice'
  for update;
  if found then
    perform private.close_practice(unfinished);
  end if;

  insert into public.attempts (user_id, team_id, set_template_id, mode, scoring, endless_filters)
  values (me, target_team_id, format.id, format.mode, format.scoring,
    case when endless then all_filters end)
  returning id into new_attempt;

  if private.add_practice_questions(
    new_attempt, all_filters,
    case when endless then 1 else coalesce(wanted_count, format.question_count) end,
    coalesce(easy_first, false)
  ) = 0 then
    -- An error undoes everything above, so their old set stays open too.
    raise exception 'no_questions';
  end if;
  return new_attempt;
end;
$$;
revoke execute on function
  public.start_practice(uuid, uuid, jsonb, integer, boolean, boolean) from public, anon;
grant execute on function
  public.start_practice(uuid, uuid, jsonb, integer, boolean, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Check one answer
-- ---------------------------------------------------------------------------
-- The same as before, except that an unlimited set gets its next question here. It ends when
-- nothing else matches, or after 100 questions, so the summary page doesn't get too heavy for
-- a phone.
create or replace function public.check_answer(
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

  if exists (
    select 1 from public.responses where attempt_id = attempt.id and graded_at is null
  ) then
    return;
  end if;
  if attempt.endless_filters is not null and target_position < 100
     and private.add_practice_questions(attempt.id, attempt.endless_filters, 1, false) > 0 then
    return;
  end if;
  perform private.close_practice(attempt.id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Points: a practice question pays once
-- ---------------------------------------------------------------------------
-- It used to pay every time, so someone could repeat easy questions to climb the leaderboard.
-- Now it pays the first time a student gets it right in practice. Tests still pay their full
-- score. Points already earned stay.
create or replace function private.reward_practice_answer() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  attempt public.attempts;
begin
  select * into attempt from public.attempts where id = new.attempt_id;
  if attempt.mode <> 'free_practice' then
    return null; -- tests are paid all at once by reward_test
  end if;

  if new.points <> 0 and not exists (
    select 1 from public.responses r
    join public.attempts a on a.id = r.attempt_id
    where r.question_id = new.question_id and r.id <> new.id and r.is_correct
      and a.user_id = attempt.user_id and a.team_id = attempt.team_id
      and a.mode = 'free_practice'
  ) then
    insert into public.points_ledger (user_id, team_id, attempt_id, amount, reason)
    values (attempt.user_id, attempt.team_id, attempt.id, new.points, 'Practice question');
  end if;
  perform private.mark_day(attempt.team_id, attempt.user_id, new.graded_at);
  return null;
end;
$$;
