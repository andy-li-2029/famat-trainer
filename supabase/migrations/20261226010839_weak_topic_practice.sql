-- Weak-topic practice (task 3.2): a practice set that leans toward the caller's weakest topics.

-- "Your topics" and the question picker both use this function, so they always agree on what's
-- weak. It has new columns, and Postgres can only add those by dropping it first.
--   recent_answered, recent_correct: like answered and correct, but only the last 20 questions.
--   percent: the average of all time and the last 20. All time keeps it steady, and the last 20
--     let it move when someone gets better. The same number for both until they've done over 20.
--   weak_rank: 1 for the weakest topic, up to 3. Empty for the rest. Weak means under 80%, with
--     at least 5 answers (ENOUGH_ANSWERS in src/lib/topic-stats.ts).
-- The rules for what counts haven't changed. See 20261225230000_topic_progress.sql.
drop function public.my_topic_progress(uuid, uuid);
create function public.my_topic_progress(target_team_id uuid, target_division_id uuid)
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
revoke execute on function public.my_topic_progress(uuid, uuid) from public, anon;
grant execute on function public.my_topic_progress(uuid, uuid) to authenticated;

-- Every question a practice set could use, and how often this student has had each one. It was
-- part of add_practice_questions, but now there are two ways to pick from it.
create function private.practice_matches(attempt public.attempts, filters jsonb)
returns table (id uuid, number integer, times_had bigint)
language sql stable set search_path = '' as $$
  -- The functions that use this skip RLS, so "verified" and "this team's" have to be checked here.
  select q.id, private.question_number(q.source_detail), (
    select count(*) from public.responses r
    join public.attempts a on a.id = r.attempt_id
    where r.question_id = q.id and a.user_id = attempt.user_id)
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
    -- `saved_in` lists folder ids, and "none" for questions that aren't in any folder. Empty
    -- means every saved question.
    and ((filters ->> 'only_saved')::boolean is not true or exists (
      select 1 from public.saved_questions s
      where s.user_id = attempt.user_id and s.question_id = q.id
        and (filters ->> 'saved_in' is null
          or exists (
            select 1 from public.saved_question_folders f
            where f.user_id = s.user_id and f.question_id = s.question_id
              and filters -> 'saved_in' ? f.folder_id::text)
          or (filters -> 'saved_in' ? 'none' and not exists (
            select 1 from public.saved_question_folders f
            where f.user_id = s.user_id and f.question_id = s.question_id)))));
$$;
revoke execute on function private.practice_matches(public.attempts, jsonb)
  from public, anon, authenticated;

-- Picks questions for a set with "Focus on my weak topics" on. About 7 in 10 come from the weak
-- topics, shared out evenly, and the weakest gets any extra. The rest come from other topics.
-- If either side runs out, the other fills the gap.
create function private.pick_weak_topics(
  attempt public.attempts, filters jsonb, how_many integer, last_position integer
) returns table (id uuid, number integer)
language sql volatile set search_path = '' as $$
  with topics as materialized (
    -- This goes by who's signed in. That's always the set's owner, because only they can start a
    -- set or answer in it.
    select topic_id, weak_rank,
      -- How many of the last 7 questions in this set came from it. An unlimited set picks one
      -- question at a time, so this is how it remembers whose turn it is.
      (select count(*) from public.responses r
        join public.question_topics qt on qt.question_id = r.question_id
        where r.attempt_id = attempt.id and r.position > last_position - 7
          and qt.topic_id = p.topic_id) as lately,
      -- A random order for the other topics. One with under 5 answers is 3 times as likely to
      -- come first, so we find out whether it's weak.
      -ln(1 - random()) / case when answered < 5 then 3 else 1 end as turn
    from public.my_topic_progress(attempt.team_id, (filters ->> 'division_id')::uuid) p
  ),
  matches as materialized (
    -- A question with two topics goes with the weaker one.
    select distinct on (m.id) m.id, m.number, m.times_had, random() as shuffle,
      t.topic_id, t.weak_rank, t.lately, coalesce(t.turn, random()) as turn
    from private.practice_matches(attempt, filters) m
    left join public.question_topics qt on qt.question_id = m.id
    left join topics t on t.topic_id = qt.topic_id
    order by m.id, t.weak_rank nulls last, t.turn
  ),
  -- Within a topic, new questions come first, then the ones they've had least.
  in_topic as (
    select *,
      row_number() over (partition by topic_id order by times_had, shuffle) as nth,
      row_number() over (partition by topic_id, times_had order by shuffle) as nth_as_new
    from matches
  ),
  lined_up as (
    select *, row_number() over (partition by weak_rank is null order by
      case when weak_rank is not null then lately + nth end, weak_rank,
      times_had, nth_as_new, turn, shuffle) as place
    from in_topic
  ),
  -- 7 of 10. When it doesn't come out even, chance decides: 5 questions get 3 or 4, and an
  -- unlimited set's next question has a 7 in 10 chance.
  slots as materialized (select floor(0.7 * how_many + random())::integer as weak)
  select lined_up.id, lined_up.number
  from lined_up, slots
  order by case when weak_rank is null then place > how_many - slots.weak
    else place > slots.weak end, place
  limit how_many;
$$;
revoke execute on function private.pick_weak_topics(public.attempts, jsonb, integer, integer)
  from public, anon, authenticated;

-- The same as before, plus the weak-topic way of picking.
create or replace function private.add_practice_questions(
  target_attempt_id uuid, filters jsonb, how_many integer, easy_first boolean
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  attempt public.attempts;
  last_position integer;
  chosen_ids uuid[];
  numbers integer[];
begin
  select * into attempt from public.attempts where id = target_attempt_id;
  select coalesce(max(position), 0) into last_position
  from public.responses where attempt_id = attempt.id;

  if (filters ->> 'weak_topics')::boolean then
    select array_agg(p.id), array_agg(p.number) into chosen_ids, numbers
    from private.pick_weak_topics(attempt, filters, how_many, last_position) p;
  else
    -- Questions they've never had come first, then the ones they've had least.
    select array_agg(m.id), array_agg(m.number) into chosen_ids, numbers
    from (
      select * from private.practice_matches(attempt, filters)
      order by times_had, random()
      limit how_many
    ) m;
  end if;

  insert into public.responses (attempt_id, question_id, position)
  -- Easy to hard goes by the question's number on its test. Otherwise shuffle again, or the
  -- new questions would always come before the repeats.
  select attempt.id, chosen.id, last_position + row_number() over (
    order by case when easy_first then chosen.number end nulls last, random())
  from unnest(chosen_ids, numbers) as chosen(id, number);
  return coalesce(cardinality(chosen_ids), 0);
end;
$$;

-- The same as before, but it knows the weak_topics filter.
create or replace function public.start_practice(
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
       'lowest_number', 'highest_number', 'only_missed', 'only_saved', 'saved_in', 'weak_topics'] <> '{}' then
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
