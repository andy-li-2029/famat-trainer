-- Typed answers (task 2.12), and practice with the questions that use them: ciphering.

-- ---------------------------------------------------------------------------
-- Keys: a typed answer boiled down so the database can compare it
-- ---------------------------------------------------------------------------
-- The app's server works a key out (src/lib/typed-answer.ts): what the answer is worth, how it's
-- written with the order taken out, and whether it's simplified. The database does the
-- comparing, so the right answers never leave it before a student is graded. Someone who sends
-- a made-up key gets nothing out of it: they'd still have to know what the answer is worth.
alter table public.question_answers
  -- One for each accepted answer, in the same order.
  add column answer_keys jsonb,
  -- The question asks for a certain form, so only the listed ones count.
  add column exact_form boolean not null default false,
  add constraint a_key_for_each_answer check (case
    when accepted_answers is null then answer_keys is null and not exact_form
    else coalesce(jsonb_typeof(answer_keys) = 'array'
      and jsonb_array_length(answer_keys) = cardinality(accepted_answers), false)
  end);

alter table public.responses add column answer_key jsonb;

-- The same rules as isRight() in src/lib/typed-answer.ts.
create function private.typed_answer_fits(given jsonb, accepted jsonb, exact_form boolean)
returns boolean
language sql immutable set search_path = '' as $$
  select exists (
    select 1 from jsonb_array_elements(accepted) as key
    -- The x in "x = 5" can be left out, but it can't be a different letter.
    where coalesce(given ->> 'name' = key ->> 'name', true)
      and (given ->> 'form' = key ->> 'form' or (
        not exact_form
        and (given ->> 'simple')::boolean
        and given ->> 'shape' = key ->> 'shape'
        and jsonb_array_length(given -> 'values') = jsonb_array_length(key -> 'values')
        and not exists (
          select 1
          from jsonb_array_elements_text(given -> 'values') with ordinality as a(value, n)
          join jsonb_array_elements_text(key -> 'values') with ordinality as b(value, n) using (n)
          -- Computers round a little, so exactly equal would be too strict.
          where abs(a.value::numeric - b.value::numeric) >
            greatest(1e-14, 1e-12 * greatest(abs(a.value::numeric), abs(b.value::numeric)))))));
$$;

-- Whether it's something the app could have sent.
create function private.is_typed_answer(answer text, key jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(
    btrim(answer) <> '' and length(answer) <= 120
    and length(key::text) <= 5000
    and jsonb_typeof(key -> 'form') = 'string'
    and jsonb_typeof(key -> 'shape') = 'string'
    and jsonb_typeof(key -> 'simple') = 'boolean'
    and jsonb_typeof(key -> 'values') = 'array'
    and not jsonb_path_exists(key, '$.values[*] ? (@.type() != "number")'), false);
$$;
revoke execute on function private.typed_answer_fits(jsonb, jsonb, boolean),
  private.is_typed_answer(text, jsonb) from public, anon, authenticated;

-- The same as before, but it can grade typed answers too.
create or replace function private.grade_responses(target_attempt_id uuid, only_position integer default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  rules jsonb;
begin
  -- The copy saved with the attempt, so editing a format doesn't change a set in progress.
  select scoring into rules from public.attempts where id = target_attempt_id;

  update public.responses r set
    is_correct = graded.is_correct,
    points = case
      when graded.is_blank then (rules ->> 'blank')::integer
      when graded.is_correct then (rules ->> 'correct')::integer
      else (rules ->> 'wrong')::integer
    end,
    graded_at = now()
  from (
    select mine.id,
      -- If someone deleted the answer key in the middle of a set, nobody can say who was
      -- right, so count the question as blank.
      mine.answer is null or a.question_id is null as is_blank,
      coalesce(case
        when a.correct_choice is not null then mine.answer = a.correct_choice
        else private.typed_answer_fits(mine.answer_key, a.answer_keys, a.exact_form)
      end, false) as is_correct
    from public.responses mine
    left join public.question_answers a on a.question_id = mine.question_id
    where mine.attempt_id = target_attempt_id and mine.graded_at is null
      and (only_position is null or mine.position = only_position)
  ) graded
  where r.id = graded.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Practice
-- ---------------------------------------------------------------------------
-- The same as before, plus the key of a typed answer. Adding something to what a function takes
-- makes a second copy of it, so the old one has to go first. The app can still call this one
-- without new_key.
drop function public.check_answer(uuid, integer, text);
create function public.check_answer(
  target_attempt_id uuid,
  target_position integer,
  new_answer text default null,
  new_key jsonb default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  attempt public.attempts := private.lock_practice(target_attempt_id);
  options text[];
  is_typed boolean;
  was_graded boolean;
begin
  select q.choices, q.question_type = 'free_response', r.graded_at is not null
  into options, is_typed, was_graded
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
  if new_answer is not null and not (case
    when is_typed then private.is_typed_answer(new_answer, new_key)
    else private.is_choice(new_answer, options)
  end) then
    raise exception 'invalid_answer';
  end if;

  update public.responses set
    answer = new_answer,
    answer_key = case when is_typed and new_answer is not null then new_key end,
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
revoke execute on function public.check_answer(uuid, integer, text, jsonb) from public, anon;
grant execute on function public.check_answer(uuid, integer, text, jsonb) to authenticated;

-- The same as before, but sets can ask for typed questions.
create or replace function private.practice_matches(attempt public.attempts, filters jsonb)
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
    -- The two kinds never mix in one set. Multiple choice unless the set asks for typed ones.
    and q.question_type = coalesce(filters ->> 'question_type', 'multiple_choice')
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
       'lowest_number', 'highest_number', 'only_missed', 'only_saved', 'saved_in', 'weak_topics',
       'question_type'] <> '{}'
     or filters ->> 'question_type' not in ('multiple_choice', 'free_response') then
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

-- The counts for the pickers, for either kind of question.
drop function public.practice_counts(uuid);
create function public.practice_counts(
  target_team_id uuid, wanted_type text default 'multiple_choice')
returns table (division_id uuid, contest text, topic_id uuid, topic_name text, ready integer)
language sql stable security invoker set search_path = '' as $$
  with ready_question as (
    select q.id, q.division_id, private.contest(s.level, s.month) as contest
    from public.questions q
    join public.sources s on s.id = q.source_id
    where q.team_id = target_team_id and q.verified and q.question_type = wanted_type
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
revoke execute on function public.practice_counts(uuid, text) from public, anon;
grant execute on function public.practice_counts(uuid, text) to authenticated;

drop function public.source_question_counts(uuid);
create function public.source_question_counts(
  target_team_id uuid, wanted_type text default 'multiple_choice')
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
    and q.question_type = wanted_type
  group by q.division_id, s.id
  order by s.year desc nulls last, s.name;
$$;
revoke execute on function public.source_question_counts(uuid, text) from public, anon;
grant execute on function public.source_question_counts(uuid, text) to authenticated;

-- "Your topics" counts typed questions too. Nothing else about it changed.
create or replace function public.my_topic_progress(target_team_id uuid, target_division_id uuid)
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
