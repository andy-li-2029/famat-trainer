-- The daily problem (task 2.11): one question per division each day, the same for everyone in
-- that division. These are our own game rules (Andy, Dec 25, 2026), not FAMAT rules:
--   - Any verified multiple choice question, picked at random. None comes back until they've
--     all had a turn.
--   - One try. It pays the same as a practice question, with no bonus.
--   - It's gone at midnight in the team's time zone. Missed days can't be made up.
--   - A division starts having one once it has 30 verified questions.
--
-- Answering makes a finished one-question practice set, so points, streaks, "Your topics" and
-- "missed" all count it without knowing about it.

-- ---------------------------------------------------------------------------
-- Which question goes with which day
-- ---------------------------------------------------------------------------
-- Nobody reads or writes this table directly, only through the functions below. So RLS is on
-- with no policies, which blocks everyone.
create table public.daily_questions (
  team_id uuid not null references public.teams (id),
  division_id uuid not null references public.divisions (id),
  question_date date not null,
  -- If a coach deletes the question, its day goes too, and a new one gets picked.
  question_id uuid not null references public.questions (id) on delete cascade,
  primary key (team_id, division_id, question_date)
);
create index on public.daily_questions (question_id);
alter table public.daily_questions enable row level security;
revoke all on public.daily_questions from anon, authenticated;
grant all on public.daily_questions to service_role;

-- Which day's problem a practice set was. Empty for every other set.
alter table public.attempts add column daily_date date;
-- One a day per person, even if they switch divisions.
create unique index one_daily_problem_a_day on public.attempts (user_id, team_id, daily_date)
  where daily_date is not null;

-- ---------------------------------------------------------------------------
-- Picking. Nobody can call these directly.
-- ---------------------------------------------------------------------------
create function private.daily_choices(target_team_id uuid, target_division_id uuid)
returns setof uuid
language sql stable security definer set search_path = '' as $$
  select q.id from public.questions q
  where q.team_id = target_team_id and q.division_id = target_division_id
    and q.verified and q.question_type = 'multiple_choice';
$$;

-- Today's question for one division. The first person to ask gets it picked and saved. Empty if
-- the division doesn't have enough questions.
create function private.daily_question(target_team_id uuid, target_division_id uuid)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  today date := private.team_date(target_team_id, now());
  saved uuid;
  picked uuid;
begin
  select question_id into saved from public.daily_questions
  where team_id = target_team_id and division_id = target_division_id and question_date = today;

  if saved in (select private.daily_choices(target_team_id, target_division_id)) then
    return saved;
  end if;
  -- 30 is only for starting a day. If today's question gets unverified, it's still replaced.
  if saved is null
     and (select count(*) from private.daily_choices(target_team_id, target_division_id)) < 30 then
    return null;
  end if;

  select choice into picked
  from private.daily_choices(target_team_id, target_division_id) as choice
  order by (
    select count(*) from public.daily_questions d
    where d.question_id = choice and d.team_id = target_team_id
  ), random()
  limit 1;
  if picked is null then
    return null;
  end if;

  -- Two people can get here at the same moment. The second one waits, then finds a good
  -- question already saved and leaves it, so everyone still gets the same one.
  insert into public.daily_questions as d (team_id, division_id, question_date, question_id)
  values (target_team_id, target_division_id, today, picked)
  on conflict (team_id, division_id, question_date) do update
    set question_id = excluded.question_id
    where d.question_id not in (
      select private.daily_choices(target_team_id, target_division_id));

  select question_id into saved from public.daily_questions
  where team_id = target_team_id and division_id = target_division_id and question_date = today;
  return saved;
end;
$$;

-- ---------------------------------------------------------------------------
-- What the app calls
-- ---------------------------------------------------------------------------
-- Today's problem for the signed-in person, in the division on their profile. No row means their
-- division doesn't have one. The last two are empty until they've answered. After that it's
-- always the one they answered, even if they switch divisions.
create function public.my_daily_problem(target_team_id uuid)
returns table (question_id uuid, attempt_id uuid, is_correct boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  me uuid := auth.uid();
begin
  if target_team_id is null or target_team_id not in (select private.my_team_ids()) then
    raise exception 'not_on_team';
  end if;

  return query
    select r.question_id, a.id, r.is_correct
    from public.attempts a
    join public.responses r on r.attempt_id = a.id
    where a.user_id = me and a.team_id = target_team_id
      and a.daily_date = private.team_date(target_team_id, now());
  if found then
    return;
  end if;

  return query
    select today.id, null::uuid, null::boolean
    from (
      select private.daily_question(target_team_id, p.division_id) as id
      from public.profiles p where p.id = me and p.division_id is not null
    ) today
    where today.id is not null;
end;
$$;

-- Answers it and grades it in one step, so there's never an unfinished one to mix up with a
-- practice set. The page sends which question it was showing, because the day can end, or a coach
-- can unverify the question, while someone is still working on it.
create function public.answer_daily_problem(
  target_team_id uuid, target_question_id uuid, new_answer text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  today date;
  my_division uuid;
  rules jsonb;
  options text[];
  new_attempt uuid;
begin
  -- Locking this row makes a second tap wait here until the first one is done. start_set()
  -- locks it too, so a test can't start in between the check below and showing the answer.
  perform 1 from public.team_memberships
  where team_id = target_team_id and user_id = me and removed_at is null
  for update;
  if not found then
    raise exception 'not_on_team';
  end if;
  today := private.team_date(target_team_id, now());
  if exists (
    select 1 from public.attempts
    where user_id = me and team_id = target_team_id and daily_date = today
  ) then
    return; -- one try, and the first one counts
  end if;
  perform private.require_no_timed_set(me, target_team_id);

  select division_id into my_division from public.profiles where id = me;
  if target_question_id is distinct from private.daily_question(target_team_id, my_division) then
    raise exception 'daily_problem_changed';
  end if;
  select choices into options from public.questions where id = target_question_id;
  if new_answer is null or not private.is_choice(new_answer, options) then
    raise exception 'invalid_answer';
  end if;

  -- The scoring comes from the practice format, so the two always pay the same.
  select t.scoring into rules from public.set_templates t
  where (t.team_id is null or t.team_id = target_team_id) and private.is_practice_format(t)
  order by t.is_active desc, t.sort_order, t.name
  limit 1;
  if not found then
    raise exception 'format_not_found';
  end if;

  insert into public.attempts (user_id, team_id, mode, scoring, status, submitted_at, daily_date)
  values (me, target_team_id, 'free_practice', rules, 'submitted', now(), today)
  returning id into new_attempt;
  insert into public.responses (attempt_id, question_id, position, answer, answered_at)
  values (new_attempt, target_question_id, 1, new_answer, now());
  perform private.grade_responses(new_attempt);
  update public.attempts set
    score = (select points from public.responses where attempt_id = new_attempt)
  where id = new_attempt;
end;
$$;

revoke execute on function
  private.daily_choices(uuid, uuid), private.daily_question(uuid, uuid)
from public, anon, authenticated;
revoke execute on function
  public.my_daily_problem(uuid), public.answer_daily_problem(uuid, uuid, text)
from public, anon;
grant execute on function
  public.my_daily_problem(uuid), public.answer_daily_problem(uuid, uuid, text)
to authenticated;

-- ---------------------------------------------------------------------------
-- Points
-- ---------------------------------------------------------------------------
-- The same as before, except that the daily problem pays even if they'd already gotten that
-- question right in practice. It's one a day, so nobody can repeat it for points.
create or replace function private.reward_practice_answer() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  attempt public.attempts;
begin
  select * into attempt from public.attempts where id = new.attempt_id;
  if attempt.mode <> 'free_practice' then
    return null; -- tests are paid all at once by reward_test
  end if;

  if new.points <> 0 and (attempt.daily_date is not null or not exists (
    select 1 from public.responses r
    join public.attempts a on a.id = r.attempt_id
    where r.question_id = new.question_id and r.id <> new.id and r.is_correct
      and a.user_id = attempt.user_id and a.team_id = attempt.team_id
      and a.mode = 'free_practice'
  )) then
    insert into public.points_ledger (user_id, team_id, attempt_id, amount, reason)
    values (attempt.user_id, attempt.team_id, attempt.id, new.points,
      case when attempt.daily_date is null then 'Practice question' else 'Daily problem' end);
  end if;
  perform private.mark_day(attempt.team_id, attempt.user_id, new.graded_at);
  return null;
end;
$$;
