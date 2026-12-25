-- Counts for the topic test picker (task 1.13): for every topic the caller can see, how
-- many questions in each of its divisions a student on this team could get in a test.
--
-- Read only. It runs as the caller (security invoker), so RLS decides which topics and
-- questions it can count: nobody learns anything they couldn't already look up. It also
-- checks "verified" itself, because coaches can see unverified questions, and those never
-- go in a test. These are the same rules start_set uses to pick questions.
create function public.topic_question_counts(target_team_id uuid)
returns table (division_id uuid, topic_id uuid, topic_name text, ready integer)
language sql stable security invoker set search_path = '' as $$
  select
    td.division_id,
    t.id,
    t.name,
    (select count(*) from public.question_topics qt
     join public.questions q on q.id = qt.question_id
     where qt.topic_id = t.id
       and q.team_id = target_team_id
       and q.division_id = td.division_id
       and q.verified
       and q.question_type = 'multiple_choice')::integer
  from public.topics t
  join public.topic_divisions td on td.topic_id = t.id
  order by t.name;
$$;

revoke execute on function public.topic_question_counts(uuid) from public, anon;
grant execute on function public.topic_question_counts(uuid) to authenticated;
