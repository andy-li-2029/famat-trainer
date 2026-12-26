-- The coach dashboard (tasks 2.1 and 2.2), and a tighter rule about what coaches can read.
--
-- Our own choices (Andy, Dec 26, 2026):
--   - Topics matter most. Coaches see how a division and each student do on topics.
--   - Coaches never see which answers a student gave. So from now on nobody can read anyone
--     else's attempts, answers, points or days, not even a coach. Coaches get totals from the
--     functions below, which check who's asking.
--   - Most-missed questions show how many missed them, never who.
--   - Mock test scores come one student at a time, never as a list to compare.
--
-- Nothing new is saved.

-- ---------------------------------------------------------------------------
-- Only your own rows
-- ---------------------------------------------------------------------------
-- The policies on responses and ciphering_rounds follow the one on attempts, so they tighten too.
drop policy "See your own attempts, or your team's if you coach it" on public.attempts;
create policy "See your own attempts" on public.attempts for select to authenticated
  using (user_id = (select auth.uid()));

drop policy "See your own points, or your team's if you coach it" on public.points_ledger;
create policy "See your own points" on public.points_ledger for select to authenticated
  using (user_id = (select auth.uid()));

drop policy "See your own days, or your team's if you coach it" on public.daily_activity;
create policy "See your own days" on public.daily_activity for select to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- One person's topics
-- ---------------------------------------------------------------------------
-- This is my_topic_progress from before, except that it takes the person as an input. That way a
-- coach sees the same percent as the student does. It runs as whoever calls it, so calling it
-- about someone else finds none of their answers. Only coach_student_topics gets around that.
create function private.topic_progress(target_user_id uuid, target_team_id uuid,
  target_division_id uuid)
returns table (topic_id uuid, topic_name text, answered integer, correct integer,
  first_tries boolean[], recent_answered integer, recent_correct integer, percent integer,
  weak_rank integer)
language sql stable security invoker set search_path = '' as $$
  with ready as (
    select qt.question_id, t.id as topic_id, t.name as topic_name
    from public.questions q
    join public.question_topics qt on qt.question_id = q.id
    join public.topics t on t.id = qt.topic_id
    where q.team_id = target_team_id and q.division_id = target_division_id
      and q.verified
  ),
  mine as (
    select r.question_id, r.is_correct, r.graded_at, r.position,
      r.answer is null and a.mode <> 'free_practice' as skipped,
      row_number() over (partition by r.question_id
        order by r.graded_at, a.started_at, r.id) as try
    from public.attempts a
    join public.responses r on r.attempt_id = a.id
    where a.user_id = target_user_id and a.team_id = target_team_id
      and r.graded_at is not null
  ),
  latest as (
    select distinct on (question_id) question_id, is_correct, graded_at, position
    from mine where not skipped
    order by question_id, try desc
  ),
  -- If the first time was a blank on a test, they've seen the answer since. So that question
  -- never gets a first try.
  first as (
    select question_id, is_correct, graded_at, position from mine where try = 1 and not skipped
  ),
  latest_in_topic as (
    select ready.topic_id, latest.question_id, latest.is_correct,
      row_number() over (partition by ready.topic_id
        order by latest.graded_at desc, latest.position desc, latest.question_id) <= 20 as recent
    from ready
    join latest on latest.question_id = ready.question_id
  ),
  totals as (
    select ready.topic_id, ready.topic_name,
      count(l.question_id)::integer as answered,
      (count(*) filter (where l.is_correct))::integer as correct,
      coalesce(array_agg(first.is_correct
        order by first.graded_at, first.position, first.question_id)
        filter (where first.question_id is not null), '{}') as first_tries,
      (count(*) filter (where l.recent))::integer as recent_answered,
      (count(*) filter (where l.recent and l.is_correct))::integer as recent_correct
    from ready
    left join latest_in_topic l
      on l.topic_id = ready.topic_id and l.question_id = ready.question_id
    left join first on first.question_id = ready.question_id
    group by ready.topic_id, ready.topic_name
  ),
  scored as (
    select *, round(50.0 * correct / nullif(answered, 0)
      + 50.0 * recent_correct / nullif(recent_answered, 0))::integer as percent
    from totals
  ),
  ranked as (
    select *, answered >= 5 and percent < 80 as weak,
      -- In a tie, more answers means we're surer about it.
      row_number() over (partition by answered >= 5 and percent < 80
        order by percent, answered desc, topic_name)::integer as place
    from scored
  )
  select topic_id, topic_name, answered, correct, first_tries, recent_answered, recent_correct,
    percent, case when weak and place <= 3 then place end
  from ranked
  order by topic_name;
$$;

create or replace function public.my_topic_progress(target_team_id uuid, target_division_id uuid)
returns table (topic_id uuid, topic_name text, answered integer, correct integer,
  first_tries boolean[], recent_answered integer, recent_correct integer, percent integer,
  weak_rank integer)
language sql stable security invoker set search_path = '' as $$
  select * from private.topic_progress((select auth.uid()), target_team_id, target_division_id);
$$;

-- ---------------------------------------------------------------------------
-- Helpers. Nobody can call these directly, except the one above.
-- ---------------------------------------------------------------------------
-- Stops anyone who isn't a current coach of this team. Being a site admin isn't enough.
create function private.require_coach(target_team_id uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if target_team_id is null
      or target_team_id not in (select private.my_coach_team_ids()) then
    raise exception 'not_a_coach';
  end if;
end;
$$;

-- A division's students right now, and whether each has practiced since Monday.
create function private.division_students(target_team_id uuid)
returns table (user_id uuid, display_name text, division_id uuid, practiced boolean)
language sql stable security definer set search_path = '' as $$
  select m.user_id, p.display_name, p.division_id, exists (
    select 1 from public.daily_activity d
    where d.team_id = m.team_id and d.user_id = m.user_id
      and d.activity_date >= private.team_date(m.team_id, private.week_start(m.team_id)))
  from public.team_memberships m
  join public.profiles p on p.id = m.user_id
  where m.team_id = target_team_id and m.removed_at is null and m.role = 'student';
$$;

-- What a division's current students answered on its own questions, counted the same way as in
-- topic_progress: blanks on tests don't count, but "Show answer" in practice does. `is_first`
-- and `is_latest` mark each student's first and latest time with a question.
create function private.division_answers(target_team_id uuid, target_division_id uuid)
returns table (user_id uuid, question_id uuid, answer text, is_correct boolean,
  graded_at timestamptz, is_first boolean, is_latest boolean)
language sql stable security definer set search_path = '' as $$
  with every_try as (
    select a.user_id, r.question_id, r.answer, r.is_correct, r.graded_at,
      r.answer is null and a.mode <> 'free_practice' as skipped,
      row_number() over (partition by a.user_id, r.question_id
        order by r.graded_at, a.started_at, r.id) as try
    from private.division_students(target_team_id) s
    join public.attempts a on a.user_id = s.user_id and a.team_id = target_team_id
    join public.responses r on r.attempt_id = a.id
    join public.questions q on q.id = r.question_id
    where s.division_id = target_division_id
      and q.division_id = target_division_id and q.team_id = target_team_id
      and q.verified and r.graded_at is not null
  )
  select t.user_id, t.question_id, t.answer, t.is_correct, t.graded_at, t.try = 1,
    t.try = max(t.try) over (partition by t.user_id, t.question_id)
  from every_try t where not t.skipped;
$$;

-- ---------------------------------------------------------------------------
-- For coaches: one division
-- ---------------------------------------------------------------------------
-- Every topic with a verified question.
--   students, answered, correct: each student's latest answer to each question.
--   recent_*, before_*: first tries in the last 4 weeks, and in the 4 weeks before. Only first
--     tries, because redoing a question after seeing its answer isn't getting better.
create function public.coach_topics(target_team_id uuid, target_division_id uuid)
returns table (topic_id uuid, topic_name text, students integer, answered integer,
  correct integer, recent_tries integer, recent_right integer, before_tries integer,
  before_right integer)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  recent timestamptz := now() - interval '28 days';
  before timestamptz := now() - interval '56 days';
begin
  perform private.require_coach(target_team_id);
  return query
    with answers as (
      select * from private.division_answers(target_team_id, target_division_id)
    )
    select t.id, t.name,
      (count(distinct a.user_id))::integer,
      (count(*) filter (where a.is_latest))::integer,
      (count(*) filter (where a.is_latest and a.is_correct))::integer,
      (count(*) filter (where a.is_first and a.graded_at >= recent))::integer,
      (count(*) filter (where a.is_first and a.graded_at >= recent and a.is_correct))::integer,
      (count(*) filter (where a.is_first and a.graded_at >= before and a.graded_at < recent))::integer,
      (count(*) filter (where a.is_first and a.graded_at >= before and a.graded_at < recent
        and a.is_correct))::integer
    from public.questions q
    join public.question_topics qt on qt.question_id = q.id
    join public.topics t on t.id = qt.topic_id
    left join answers a on a.question_id = q.id
    where q.team_id = target_team_id and q.division_id = target_division_id
      and q.verified
    group by t.id, t.name
    order by t.name;
end;
$$;

-- All active divisions at once, for the first page. A question with two topics counts once here.
create function public.coach_divisions(target_team_id uuid)
returns table (division_id uuid, division_name text, students integer, practiced integer,
  has_questions boolean, recent_tries integer, recent_right integer, before_tries integer,
  before_right integer, lowest_topic text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  recent timestamptz := now() - interval '28 days';
  before timestamptz := now() - interval '56 days';
begin
  perform private.require_coach(target_team_id);
  return query
    with people as materialized (
      select * from private.division_students(target_team_id)
    )
    select d.id, d.name,
      (select count(*) from people where people.division_id = d.id)::integer,
      (select count(*) from people where people.division_id = d.id and people.practiced)::integer,
      exists (select 1 from public.questions q
        where q.team_id = target_team_id and q.division_id = d.id and q.verified),
      tries.recent_tries, tries.recent_right, tries.before_tries, tries.before_right,
      -- With fewer than 10 answers, a couple of unlucky misses could make a topic look low.
      (select t.topic_name from public.coach_topics(target_team_id, d.id) t
        where t.answered >= 10
        order by t.correct::numeric / t.answered, t.answered desc, t.topic_name limit 1)
    from public.divisions d
    cross join lateral (
      select
        (count(*) filter (where a.graded_at >= recent))::integer as recent_tries,
        (count(*) filter (where a.graded_at >= recent and a.is_correct))::integer as recent_right,
        (count(*) filter (where a.graded_at < recent))::integer as before_tries,
        (count(*) filter (where a.graded_at < recent and a.is_correct))::integer as before_right
      from private.division_answers(target_team_id, d.id) a
      where a.is_first and a.graded_at >= before
    ) tries
    where d.is_active
    order by d.sort_order, d.name;
end;
$$;

-- The last 12 weeks, oldest first, for the graph: first tries, how many were right, and how many
-- of the division's current students practiced.
create function public.coach_weeks(target_team_id uuid, target_division_id uuid)
returns table (week_start date, tries integer, correct integer, practiced integer)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  this_week date;
begin
  perform private.require_coach(target_team_id);
  this_week := private.team_date(target_team_id, private.week_start(target_team_id));
  return query
    with weeks as (
      select this_week - 7 * n as monday from generate_series(0, 11) as n
    ), firsts as (
      select private.team_date(target_team_id, a.graded_at) as day, a.is_correct
      from private.division_answers(target_team_id, target_division_id) a
      where a.is_first and a.graded_at >= now() - interval '90 days'
    )
    select w.monday,
      (select count(*) from firsts f where f.day >= w.monday and f.day < w.monday + 7)::integer,
      (select count(*) from firsts f
        where f.day >= w.monday and f.day < w.monday + 7 and f.is_correct)::integer,
      (select count(distinct d.user_id) from public.daily_activity d
        join private.division_students(target_team_id) s on s.user_id = d.user_id
        where d.team_id = target_team_id and s.division_id = target_division_id
          and d.activity_date >= w.monday and d.activity_date < w.monday + 7)::integer
    from weeks w
    order by w.monday;
end;
$$;

-- The 10 questions most students missed on their first try in the last 8 weeks. At least 3
-- students must have tried one, and at least half must have missed it. The wrong answer is only
-- given if at least 2 of them picked it.
create function public.coach_missed_questions(target_team_id uuid, target_division_id uuid)
returns table (question_id uuid, source_name text, source_detail text, prompt text,
  topics text[], tried integer, missed integer, common_wrong text, correct_choice text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_coach(target_team_id);
  return query
    with firsts as (
      select a.question_id, a.answer, a.is_correct
      from private.division_answers(target_team_id, target_division_id) a
      where a.is_first and a.graded_at >= now() - interval '56 days'
    ), counted as (
      select f.question_id, count(*) as tried, count(*) filter (where not f.is_correct) as missed
      from firsts f group by f.question_id
    )
    select q.id, s.name, q.source_detail, q.prompt,
      (select array_agg(t.name order by t.name) from public.question_topics qt
        join public.topics t on t.id = qt.topic_id where qt.question_id = q.id),
      c.tried::integer, c.missed::integer,
      -- Only for A to E. Typed answers can be written many ways, so there's rarely a common one.
      (select f.answer from firsts f
        where q.question_type = 'multiple_choice' and f.question_id = q.id and not f.is_correct and f.answer is not null
        group by f.answer having count(*) >= 2
        order by count(*) desc, f.answer limit 1),
      k.correct_choice
    from counted c
    join public.questions q on q.id = c.question_id
    join public.sources s on s.id = q.source_id
    left join public.question_answers k on k.question_id = q.id
    where c.tried >= 3 and c.missed * 2 >= c.tried
    order by c.missed desc, c.missed::numeric / c.tried desc, q.id
    limit 10;
end;
$$;

-- What came up on past contests: for each contest and topic, how many of its questions were on
-- that topic. It counts unverified questions too, because this is about what the contests asked,
-- not what students can practice yet. Typed questions are left out, because they come from
-- ciphering, which is its own event. A question can have two topics, so these can add up to more
-- than contest_questions.
create function public.coach_contest_topics(target_team_id uuid, target_division_id uuid)
returns table (contest text, topic_id uuid, topic_name text, questions integer,
  contest_questions integer)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_coach(target_team_id);
  return query
    with asked as (
      select q.id, private.contest(s.level, s.month) as contest
      from public.questions q
      join public.sources s on s.id = q.source_id
      where q.team_id = target_team_id and q.division_id = target_division_id
        and q.question_type = 'multiple_choice'
        and exists (select 1 from public.question_topics qt where qt.question_id = q.id)
    ), sizes as (
      select a.contest, count(*) as size from asked a group by a.contest
    )
    select a.contest, t.id, t.name, count(*)::integer, z.size::integer
    from asked a
    join sizes z on z.contest = a.contest
    join public.question_topics qt on qt.question_id = a.id
    join public.topics t on t.id = qt.topic_id
    group by a.contest, t.id, t.name, z.size
    order by a.contest, count(*) desc, t.name;
end;
$$;

-- Who has practiced this week, by name. No points, scores or counts.
create function public.coach_students(target_team_id uuid, target_division_id uuid)
returns table (user_id uuid, display_name text, practiced boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_coach(target_team_id);
  return query
    select s.user_id, s.display_name, s.practiced
    from private.division_students(target_team_id) s
    where s.division_id = target_division_id
    order by lower(s.display_name), s.user_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- For coaches: one student
-- ---------------------------------------------------------------------------
-- Nothing comes back if this isn't a current student on the team.
create function public.coach_student(target_team_id uuid, target_user_id uuid)
returns table (display_name text, division_id uuid, division_name text, practiced boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.require_coach(target_team_id);
  return query
    select s.display_name, d.id, d.name, s.practiced
    from private.division_students(target_team_id) s
    join public.divisions d on d.id = s.division_id
    where s.user_id = target_user_id;
end;
$$;

-- Their topics in their own division, with the same percent they see on "Your topics", plus
-- first tries in the last 4 weeks and the 4 before.
create function public.coach_student_topics(target_team_id uuid, target_user_id uuid)
returns table (topic_id uuid, topic_name text, answered integer, correct integer,
  percent integer, recent_tries integer, recent_right integer, before_tries integer,
  before_right integer)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  their_division uuid;
  recent timestamptz := now() - interval '28 days';
  before timestamptz := now() - interval '56 days';
begin
  perform private.require_coach(target_team_id);
  select s.division_id into their_division
  from private.division_students(target_team_id) s where s.user_id = target_user_id;
  if their_division is null then
    return;
  end if;

  return query
    with firsts as (
      select qt.topic_id, a.is_correct, a.graded_at >= recent as is_recent
      from private.division_answers(target_team_id, their_division) a
      join public.question_topics qt on qt.question_id = a.question_id
      where a.user_id = target_user_id and a.is_first and a.graded_at >= before
    )
    select p.topic_id, p.topic_name, p.answered, p.correct, p.percent,
      (count(f.is_correct) filter (where f.is_recent))::integer,
      (count(f.is_correct) filter (where f.is_recent and f.is_correct))::integer,
      (count(f.is_correct) filter (where not f.is_recent))::integer,
      (count(f.is_correct) filter (where not f.is_recent and f.is_correct))::integer
    from private.topic_progress(target_user_id, target_team_id, their_division) p
    left join firsts f on f.topic_id = p.topic_id
    group by p.topic_id, p.topic_name, p.answered, p.correct, p.percent
    order by p.topic_name;
end;
$$;

-- Their mock test scores in their own division, oldest first. An attempt doesn't store its
-- division, so that comes from its questions.
create function public.coach_student_mocks(target_team_id uuid, target_user_id uuid)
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
      and n.in_division and (a.scoring ->> 'correct')::numeric > 0
    order by a.submitted_at;
end;
$$;

-- ---------------------------------------------------------------------------
-- Who can call what
-- ---------------------------------------------------------------------------
revoke execute on function
  private.topic_progress(uuid, uuid, uuid), private.require_coach(uuid),
  private.division_students(uuid), private.division_answers(uuid, uuid)
from public, anon, authenticated;
-- my_topic_progress runs as the student, so the student needs this one.
grant execute on function private.topic_progress(uuid, uuid, uuid) to authenticated;

revoke execute on function
  public.coach_topics(uuid, uuid), public.coach_divisions(uuid), public.coach_weeks(uuid, uuid),
  public.coach_missed_questions(uuid, uuid), public.coach_contest_topics(uuid, uuid),
  public.coach_students(uuid, uuid), public.coach_student(uuid, uuid),
  public.coach_student_topics(uuid, uuid), public.coach_student_mocks(uuid, uuid)
from public, anon;
grant execute on function
  public.coach_topics(uuid, uuid), public.coach_divisions(uuid), public.coach_weeks(uuid, uuid),
  public.coach_missed_questions(uuid, uuid), public.coach_contest_topics(uuid, uuid),
  public.coach_students(uuid, uuid), public.coach_student(uuid, uuid),
  public.coach_student_topics(uuid, uuid), public.coach_student_mocks(uuid, uuid)
to authenticated;
