-- "Your topics" (task 2.4): how the signed-in person is doing on each topic of one division.
-- Read only. It only ever looks at the caller's own answers, even for a coach.

-- One row per topic students can practice there, including ones they haven't tried.
--   answered, correct: each question counts once, by its LATEST answer, so fixing a miss helps.
--   first_tries: right or wrong, oldest first, counting only the FIRST time they had each
--     question. Otherwise redoing one after seeing its answer would look like getting better.
-- A blank on a test isn't counted: they may have run out of time, or taken the points for a
-- blank. In free practice a blank means "Show answer", which counts as a miss there too.
create function public.my_topic_progress(target_team_id uuid, target_division_id uuid)
returns table (topic_id uuid, topic_name text, answered integer, correct integer,
  first_tries boolean[])
language sql stable security invoker set search_path = '' as $$
  with ready as (
    select qt.question_id, t.id as topic_id, t.name as topic_name
    from public.questions q
    join public.question_topics qt on qt.question_id = q.id
    join public.topics t on t.id = qt.topic_id
    where q.team_id = target_team_id and q.division_id = target_division_id
      and q.verified and q.question_type = 'multiple_choice'
  ),
  mine as (
    select r.question_id, r.is_correct, r.graded_at, r.position,
      r.answer is null and a.mode <> 'free_practice' as skipped,
      row_number() over (partition by r.question_id
        order by r.graded_at, a.started_at, r.id) as try
    from public.attempts a
    join public.responses r on r.attempt_id = a.id
    where a.user_id = (select auth.uid()) and a.team_id = target_team_id
      and r.graded_at is not null
  ),
  latest as (
    select distinct on (question_id) question_id, is_correct
    from mine where not skipped
    order by question_id, try desc
  ),
  -- If the first time was a blank on a test, they've seen the answer since. So that question
  -- never gets a first try.
  first as (
    select question_id, is_correct, graded_at, position from mine where try = 1 and not skipped
  )
  select ready.topic_id, ready.topic_name,
    count(latest.question_id)::integer,
    (count(*) filter (where latest.is_correct))::integer,
    coalesce(array_agg(first.is_correct order by first.graded_at, first.position, first.question_id)
      filter (where first.question_id is not null), '{}')
  from ready
  left join latest on latest.question_id = ready.question_id
  left join first on first.question_id = ready.question_id
  group by ready.topic_id, ready.topic_name
  order by ready.topic_name;
$$;
revoke execute on function public.my_topic_progress(uuid, uuid) from public, anon;
grant execute on function public.my_topic_progress(uuid, uuid) to authenticated;
