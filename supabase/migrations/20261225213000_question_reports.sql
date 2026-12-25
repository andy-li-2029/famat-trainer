-- "Report a problem" (task 2.9): a student says a question looks wrong, and the people who
-- edit questions get a list to look into.
--
-- Students send reports through report_question() below and can't read any, not even their
-- own. Editors see who sent each one, so they can ask about it and say when it's fixed. The
-- form tells students that.

create table public.question_reports (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  reason text not null check (reason in ('wrong_answer', 'typo', 'picture', 'other')),
  note text check (btrim(note) <> '' and length(note) <= 500), -- empty = they didn't add one
  created_at timestamptz not null default now(),
  resolved_at timestamptz -- empty = nobody has dealt with it yet
);
create unique index one_open_report_each on public.question_reports (question_id, reporter_id)
  where resolved_at is null;
create index on public.question_reports (reporter_id);

-- ---------------------------------------------------------------------------
-- Send a report
-- ---------------------------------------------------------------------------
-- Reporting the same question again replaces the first report, so nobody can flood the list.
create function public.report_question(
  target_question_id uuid,
  new_reason text,
  new_note text default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Only after being graded on it. Until then the database says nothing about the question,
  -- and a report can't be used to find out whether a question exists.
  if not exists (
    select 1 from public.questions q
    join public.responses r on r.question_id = q.id
    join public.attempts a on a.id = r.attempt_id
    where q.id = target_question_id
      and q.verified
      and q.team_id in (select private.my_team_ids())
      and a.user_id = auth.uid()
      and r.graded_at is not null
  ) then
    raise exception 'question_not_found';
  end if;

  insert into public.question_reports (question_id, reporter_id, reason, note)
  values (target_question_id, auth.uid(), new_reason, nullif(btrim(new_note), ''))
  on conflict (question_id, reporter_id) where resolved_at is null
  do update set reason = excluded.reason, note = excluded.note, created_at = now();
end;
$$;
revoke execute on function public.report_question(uuid, text, text) from public, anon;
grant execute on function public.report_question(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Grants and policies
-- ---------------------------------------------------------------------------
revoke all on public.question_reports from anon, authenticated;
grant all on public.question_reports to service_role;
grant select on public.question_reports to authenticated;
-- Editors can mark a report done, but not change what it says or who sent it.
grant update (resolved_at) on public.question_reports to authenticated;

alter table public.question_reports enable row level security;

create policy "Editors see reports" on public.question_reports for select to authenticated
  using (exists (
    select 1 from public.questions q
    where q.id = question_id
      and ((select private.is_site_admin())
        or q.team_id in (select private.my_coach_team_ids()))));
create policy "Editors resolve reports" on public.question_reports for update to authenticated
  using (exists (
    select 1 from public.questions q
    where q.id = question_id
      and ((select private.is_site_admin())
        or q.team_id in (select private.my_coach_team_ids()))));
