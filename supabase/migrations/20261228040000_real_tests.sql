-- Real past tests (task 3.10): take a whole test from one contest, in its original order, instead
-- of a random mix. It works for individual tests, topic tests and ciphering rounds.
--
--   real_tests()       every test this student can pick, and how much of it they've had before
--   start_set()        can take a test's id now
--   start_ciphering()  can take one too
--
-- Points for taking the same test again (Andy, Dec 27, 2026; our own game choice, not a FAMAT rule):
--   - The first time each season pays the whole score, like any other test.
--   - A retake pays only for questions they hadn't gotten right yet that season. Blanks pay
--     nothing. So a question they missed can still earn points, but the same right answers can't
--     earn them twice. Their score still shows in full.
--   - Retakes stay off the score graph and the coach's page.
-- Ciphering already paid each question once a season, so that part didn't have to change.

-- ---------------------------------------------------------------------------
-- What gets saved
-- ---------------------------------------------------------------------------
-- Individual or topic test. Regionals, statewides and invitationals are individual tests. At State
-- and Nationals an individual test says so in its name ("Open" is State's individual-style
-- Statistics test), and the rest are topic tests. "Generated" means the database works it out from
-- the name and level, so uploads don't need a new column. It means nothing for ciphering rounds.
alter table public.sources add column test_kind text generated always as (
  case
    when level is null then null
    when level in ('state_convention', 'nationals') and name !~* '\y(individual|open)\y' then 'topic'
    else 'individual'
  end) stored;

-- A few tests are missing questions, because those had mistakes or aren't checked yet. This is the
-- fewest a real test can have and still be offered. Empty means no real tests in this format.
alter table public.set_templates add column real_test_minimum smallint check (real_test_minimum > 0);
-- The first two are also in seed.sql, for a new database.
update public.set_templates set real_test_minimum = 25
where id in ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000202');
update public.set_templates set real_test_minimum = 8
where id = '00000000-0000-4000-8000-000000000204';

alter table public.attempts
  -- The real test they took. Empty for a random mix.
  add column source_id uuid references public.sources (id) on delete set null,
  -- They'd already handed in this same test this season when they started.
  add column is_retake boolean not null default false;
create index on public.attempts (source_id) where source_id is not null;

-- ---------------------------------------------------------------------------
-- Helpers. Nobody can call these directly.
-- ---------------------------------------------------------------------------
-- The real tests someone has handed in this season. Quit ones don't count: those never showed
-- any answers. A test's name can be shared by two divisions, so this gives both.
create function private.real_tests_taken(student uuid, target_team_id uuid)
returns table (source_id uuid, division_id uuid)
language sql stable security definer set search_path = '' as $$
  select distinct a.source_id, q.division_id
  from public.attempts a
  join public.responses r on r.attempt_id = a.id
  join public.questions q on q.id = r.question_id
  where a.user_id = student and a.team_id = target_team_id
    and a.source_id is not null and a.status = 'submitted'
    and a.submitted_at >= private.season_start(target_team_id, now());
$$;

-- The same as before, but it can stick to one real test.
drop function private.ciphering_choices(uuid, uuid);
create function private.ciphering_choices(
  target_team_id uuid, target_division_id uuid, target_source_id uuid default null)
returns setof uuid
language sql stable security definer set search_path = '' as $$
  select q.id from public.questions q
  where q.team_id = target_team_id and q.division_id = target_division_id
    and q.verified and q.question_type = 'free_response'
    and q.source_detail is distinct from '#0'
    and (target_source_id is null or q.source_id = target_source_id);
$$;

revoke execute on function
  private.real_tests_taken(uuid, uuid), private.ciphering_choices(uuid, uuid, uuid)
from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The list to pick from
-- ---------------------------------------------------------------------------
-- One item for each test: its division, its kind ("mock" is an individual test), how many of its
-- questions are ready, how many of those they've had before, and whether taking it would be a
-- retake. It comes back as one piece of JSON, because our API silently cuts lists off at 1,000
-- rows. The page leaves out the ones with too few questions, and the start functions check that
-- again.
create function public.real_tests(target_team_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with had as materialized (
    select distinct r.question_id
    from public.responses r
    join public.attempts a on a.id = r.attempt_id
    where a.user_id = auth.uid()
  ), taken as materialized (
    select * from private.real_tests_taken(auth.uid(), target_team_id)
  ), tests as (
    select q.division_id, s.id, s.name, s.level, s.year, s.month,
      case
        when q.question_type = 'free_response' then 'ciphering'
        when s.test_kind = 'topic' then 'topic'
        else 'mock'
      end as mode,
      count(*) filter (where q.verified) as ready,
      count(*) filter (where q.verified and had.question_id is not null) as seen,
      max(private.question_number(q.source_detail)) as last_number
    from public.sources s
    join public.questions q on q.source_id = s.id
    left join had on had.question_id = q.id
    -- This skips RLS, so it has to check the team itself.
    where s.team_id = target_team_id and s.team_id in (select private.my_team_ids())
      -- No level means it isn't from a contest, such as a coach's worksheet.
      and s.level is not null
      and q.source_detail is distinct from '#0'
    group by q.division_id, s.id, 7
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'name', t.name, 'division_id', t.division_id, 'mode', t.mode,
    'level', t.level, 'year', t.year, 'month', t.month,
    'ready', t.ready, 'seen', t.seen, 'last_number', t.last_number,
    'taken', exists (select 1 from taken where taken.source_id = t.id and taken.division_id = t.division_id)
  )), '[]')
  from tests t
  where t.ready > 0;
$$;
revoke execute on function public.real_tests(uuid) from public, anon;
grant execute on function public.real_tests(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Starting a test
-- ---------------------------------------------------------------------------
-- The same as before, plus `target_source_id` for a real test. Adding an input means the old one
-- has to go first. It's still called the same way without it, so the app from before this change
-- keeps working.
drop function public.start_set(uuid, uuid, uuid, uuid);
create function public.start_set(
  target_team_id uuid,
  target_template_id uuid,
  target_division_id uuid default null,
  target_topic_id uuid default null,
  target_source_id uuid default null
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
  if chosen_division is null then
    raise exception 'division_required';
  end if;

  if target_source_id is not null then
    -- A format for one topic can't promise that a whole real test is about it.
    if format.real_test_minimum is null or chosen_topic is not null then
      raise exception 'format_not_supported';
    end if;
    if not exists (
      select 1 from public.sources s
      where s.id = target_source_id and s.team_id = target_team_id
        and s.test_kind = case format.mode when 'topic' then 'topic' else 'individual' end
    ) then
      raise exception 'test_not_found';
    end if;
  elsif format.mode = 'topic' then
    chosen_topic := coalesce(chosen_topic, target_topic_id);
    if chosen_topic is null then
      raise exception 'topic_required';
    end if;
  end if;

  insert into public.attempts
    (user_id, team_id, set_template_id, mode, scoring, deadline_at, source_id, is_retake)
  values (me, target_team_id, format.id, format.mode, format.scoring,
    now() + make_interval(secs => format.time_limit_seconds), target_source_id,
    exists (
      select 1 from private.real_tests_taken(me, target_team_id) t
      where t.source_id = target_source_id and t.division_id = chosen_division))
  returning id into new_attempt;

  -- This function skips RLS, so "verified" and "this team's" have to be checked here.
  if target_source_id is not null then
    -- Every question that's ready, in the order the test had them.
    insert into public.responses (attempt_id, question_id, position)
    select new_attempt, q.id, row_number() over (
      order by private.question_number(q.source_detail) nulls last, q.created_at, q.id)
    from public.questions q
    where q.team_id = target_team_id
      and q.source_id = target_source_id
      and q.division_id = chosen_division
      and q.verified
      and q.question_type = 'multiple_choice'
      and q.source_detail is distinct from '#0';
    get diagnostics picked = row_count;
    if picked < format.real_test_minimum or picked > format.question_count then
      raise exception 'not_enough_questions';
    end if;
    return new_attempt;
  end if;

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
revoke execute on function public.start_set(uuid, uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.start_set(uuid, uuid, uuid, uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Starting a ciphering round
-- ---------------------------------------------------------------------------
-- The same as before, plus `target_source_id`. A real round is as long as the real one was.
drop function public.start_ciphering(uuid, uuid, uuid);
create function public.start_ciphering(
  target_team_id uuid, target_template_id uuid, target_division_id uuid default null,
  target_source_id uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  format public.set_templates;
  chosen_division uuid;
  round uuid;
  ready integer;
begin
  -- Locking this row makes a second tap wait here until the first one is done.
  perform 1 from public.team_memberships
  where team_id = target_team_id and user_id = me and removed_at is null
  for update;
  if not found then
    raise exception 'not_on_team';
  end if;

  select id into round from public.attempts
  where user_id = me and team_id = target_team_id
    and status = 'in_progress' and mode = 'ciphering';
  if found then
    return round;
  end if;
  perform private.require_no_timed_set(me, target_team_id);

  select * into format from public.set_templates
  where id = target_template_id and is_active
    and (team_id is null or team_id = target_team_id);
  if not found then
    raise exception 'format_not_found';
  end if;
  if not private.is_ciphering_format(format)
     or (target_source_id is not null and format.real_test_minimum is null) then
    raise exception 'format_not_supported';
  end if;
  -- What the format has already decided wins over what the student picked.
  chosen_division := coalesce((format.filters ->> 'division_id')::uuid, target_division_id);
  if chosen_division is null then
    raise exception 'division_required';
  end if;
  if target_source_id is not null and not exists (
    select 1 from public.sources s
    where s.id = target_source_id and s.team_id = target_team_id and s.level is not null
  ) then
    raise exception 'test_not_found';
  end if;
  select count(*) into ready
  from private.ciphering_choices(target_team_id, chosen_division, target_source_id);
  if ready < (case when target_source_id is null then format.question_count
      else format.real_test_minimum end) then
    raise exception 'not_enough_questions';
  end if;

  insert into public.attempts (user_id, team_id, set_template_id, mode, scoring, source_id, is_retake)
  values (me, target_team_id, format.id, format.mode, format.scoring, target_source_id,
    exists (
      select 1 from private.real_tests_taken(me, target_team_id) t
      where t.source_id = target_source_id and t.division_id = chosen_division))
  returning id into round;
  insert into public.ciphering_rounds (attempt_id, division_id, question_count)
  values (round, chosen_division,
    case when target_source_id is null then format.question_count else ready end);
  return round;
end;
$$;
revoke execute on function public.start_ciphering(uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.start_ciphering(uuid, uuid, uuid, uuid) to authenticated;

-- The same as before, except that a real round goes in its own order.
create or replace function public.open_ciphering(target_attempt_id uuid, target_position integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  attempt public.attempts := private.lock_ciphering(target_attempt_id);
  next_position integer;
begin
  -- Settles a question that ran out of time first. If one is still open, that's the one they get.
  if public.check_ciphering(attempt.id) is not null then
    return;
  end if;
  select * into attempt from public.attempts where id = attempt.id;
  select count(*) + 1 into next_position from public.responses where attempt_id = attempt.id;
  if attempt.status <> 'in_progress' or target_position is distinct from next_position then
    return; -- already done: the page only needs to draw itself again
  end if;
  perform private.require_no_timed_set(attempt.user_id, attempt.team_id);

  insert into public.responses (attempt_id, question_id, position)
  select attempt.id, q.id, next_position
  from private.ciphering_choices(attempt.team_id,
    (select division_id from public.ciphering_rounds where attempt_id = attempt.id),
    attempt.source_id) as choice
  join public.questions q on q.id = choice
  where not exists (
    select 1 from public.responses r where r.attempt_id = attempt.id and r.question_id = choice)
  order by
    -- Empty for a random round, so that one goes by the next line.
    case when attempt.source_id is not null then private.question_number(q.source_detail) end,
    -- Questions they've never had come first, then the ones they've had least.
    (
      select count(*) from public.responses r
      join public.attempts a on a.id = r.attempt_id
      where r.question_id = choice and a.user_id = attempt.user_id
    ), random()
  limit 1;
  if not found then
    -- Coaches took out so many that there's nothing left to ask.
    perform private.close_ciphering(attempt.id);
    return;
  end if;
  update public.ciphering_rounds set question_started_at = now() where attempt_id = attempt.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Points
-- ---------------------------------------------------------------------------
-- The same as before, plus retakes (see the top of this file).
create or replace function private.reward_test() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  owed integer := new.score;
begin
  if new.is_retake then
    select coalesce(sum(r.points), 0) into owed
    from public.responses r
    where r.attempt_id = new.id and r.is_correct
      -- Right anywhere else this season: a test, practice, or the last retake.
      and not exists (
        select 1 from public.responses other
        join public.attempts a on a.id = other.attempt_id
        where other.question_id = r.question_id and other.id <> r.id and other.is_correct
          and a.user_id = new.user_id and a.team_id = new.team_id
          and other.graded_at >= private.season_start(new.team_id, new.submitted_at));
  end if;
  -- The ledger doesn't take rows worth 0.
  if owed <> 0 then
    insert into public.points_ledger (user_id, team_id, attempt_id, amount, reason)
    values (new.user_id, new.team_id, new.id, owed,
      case when new.is_retake then 'Test retake' else 'Test score' end);
  end if;
  -- submitted_at is the deadline for a test graded late, so the day is the day they took it.
  perform private.mark_day(new.team_id, new.user_id, new.submitted_at);
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- The coach's page
-- ---------------------------------------------------------------------------
-- The same as before, without retakes: someone who just saw the answers scores higher.
create or replace function public.coach_student_mocks(target_team_id uuid, target_user_id uuid)
returns table (taken_on date, score integer, best integer)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_coach(target_team_id);
  return query
    select private.team_date(target_team_id, a.submitted_at), a.score,
      (n.questions * (a.scoring ->> 'correct')::numeric)::integer
    from private.division_students(target_team_id) s
    join public.attempts a on a.user_id = s.user_id and a.team_id = target_team_id
    cross join lateral (
      select count(*) as questions, bool_or(q.division_id = s.division_id) as in_division
      from public.responses r join public.questions q on q.id = r.question_id
      where r.attempt_id = a.id
    ) n
    where s.user_id = target_user_id and a.mode = 'mock' and a.status = 'submitted'
      and not a.is_retake
      and n.in_division and (a.scoring ->> 'correct')::numeric > 0
    order by a.submitted_at;
end;
$$;
