-- Migration 2 of 3: divisions, topics, sources, questions and answers.
--
-- In divisions and topics, an empty team_id means "shared with every team". A filled
-- one means "only this team sees it", which is how team-only topic names stay private.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.divisions (
  id uuid primary key default gen_random_uuid(),
  team_id uuid references public.teams (id),
  name text not null check (btrim(name) <> ''),
  course text,
  description text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  -- "nulls not distinct" stops two shared divisions from having the same name.
  unique nulls not distinct (team_id, name)
);

-- "My division": a default for practice, not a limit.
alter table public.profiles
  add column division_id uuid references public.divisions (id) on delete set null;

create table public.topics (
  id uuid primary key default gen_random_uuid(),
  team_id uuid references public.teams (id),
  name text not null check (btrim(name) <> ''),
  unique nulls not distinct (team_id, name)
);

-- A topic can belong to several divisions.
create table public.topic_divisions (
  topic_id uuid not null references public.topics (id) on delete cascade,
  division_id uuid not null references public.divisions (id) on delete cascade,
  primary key (topic_id, division_id)
);
create index on public.topic_divisions (division_id);

create table public.sources (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id),
  kind text not null check (kind in
    ('famat_public_bank', 'team_private', 'coach_material', 'ai_generated', 'other')),
  level text check (level in ('regional', 'statewide', 'state_convention', 'nationals')),
  year smallint check (year between 1950 and 2100),
  name text not null check (btrim(name) <> ''),
  -- The only allowed value for now. Sharing between schools (Phase 3) needs its own
  -- migration, so nothing can be shared by accident before then.
  visibility text not null default 'team_only' check (visibility = 'team_only'),
  unique (team_id, name),
  unique (id, team_id)
);

-- Everything a student may see BEFORE answering. Correct answers and solutions are in
-- question_answers, because RLS can hide rows but not columns.
create table public.questions (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id),
  division_id uuid not null references public.divisions (id),
  source_id uuid not null,
  source_detail text,
  -- A stable name from the upload file, so uploading a file twice can update
  -- questions instead of duplicating them.
  import_key text,
  question_type text not null default 'multiple_choice'
    check (question_type in ('multiple_choice', 'free_response')),
  difficulty smallint check (difficulty between 1 and 5), -- empty = not rated yet
  -- Text shared by a group of questions ("Use this for #4-6"). Each question keeps its
  -- own copy so it makes sense by itself in free practice.
  shared_stem text,
  prompt text not null check (btrim(prompt) <> ''),
  -- In order: the first is A, the second is B, and so on.
  choices text[],
  answer_format_note text,
  -- List of {"path": "...", "alt": "..."}. The files go in Supabase Storage (task 1.9).
  images jsonb not null default '[]' check (jsonb_typeof(images) = 'array'),
  verified boolean not null default false,
  verified_by uuid references public.profiles (id) on delete set null,
  verified_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  -- The question and its source must belong to the same team.
  foreign key (source_id, team_id) references public.sources (id, team_id),
  unique (team_id, import_key),
  constraint choices_match_type check (
    case question_type
      when 'multiple_choice' then choices is not null
        and cardinality(choices) between 2 and 5
        and array_position(choices, null) is null
      else choices is null
    end)
);
create index on public.questions (team_id, division_id) where verified;
create index on public.questions (source_id);

create table public.question_answers (
  question_id uuid primary key references public.questions (id) on delete cascade,
  correct_choice text check (correct_choice in ('A', 'B', 'C', 'D', 'E')),
  -- Free response: every exact form we accept, such as {7/2, \frac{7}{2}}.
  accepted_answers text[],
  solution text,
  constraint one_kind_of_answer check (
    num_nonnulls(correct_choice, accepted_answers) = 1
    and (accepted_answers is null or cardinality(accepted_answers) > 0))
);

create table public.question_topics (
  question_id uuid not null references public.questions (id) on delete cascade,
  topic_id uuid not null references public.topics (id),
  primary key (question_id, topic_id)
);
create index on public.question_topics (topic_id);

-- ---------------------------------------------------------------------------
-- A verified question always has an answer that fits it
-- ---------------------------------------------------------------------------
-- Otherwise a student could be graded on a question with no answer, or with answer E
-- when there are only four choices.
create function private.answer_fits(
  question_type text, choices text[], correct_choice text, accepted_answers text[]
) returns boolean
language sql immutable set search_path = '' as $$
  select case question_type
    when 'multiple_choice' then
      correct_choice is not null and ascii(correct_choice) - ascii('A') < cardinality(choices)
    else accepted_answers is not null
  end;
$$;

create function private.before_question_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
  end if;

  if not new.verified then
    new.verified_by := null;
    new.verified_at := null;
    return new;
  end if;

  if not exists (
    select 1 from public.question_answers a
    where a.question_id = new.id
      and private.answer_fits(new.question_type, new.choices, a.correct_choice, a.accepted_answers)
  ) then
    raise exception 'verified_question_needs_matching_answer';
  end if;

  if tg_op = 'UPDATE' and old.verified then
    -- Still verified: keep the original record of who checked it.
    new.verified_by := case when new.verified_by is null then null else old.verified_by end;
    new.verified_at := old.verified_at;
  else
    new.verified_by := coalesce(auth.uid(), new.verified_by);
    new.verified_at := now();
  end if;
  return new;
end;
$$;
create trigger before_question_change before insert or update on public.questions
  for each row execute function private.before_question_change();

create function private.after_answer_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- `old` is the row before the change, so this also catches deleted answers. If the
  -- question itself was deleted, nothing is found here and that's fine.
  if exists (
    select 1 from public.questions q
    where q.id = old.question_id and q.verified
      and not exists (
        select 1 from public.question_answers a
        where a.question_id = q.id
          and private.answer_fits(q.question_type, q.choices, a.correct_choice, a.accepted_answers))
  ) then
    raise exception 'verified_question_needs_matching_answer';
  end if;
  return null;
end;
$$;
create trigger after_answer_change after update or delete on public.question_answers
  for each row execute function private.after_answer_change();

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on public.divisions, public.topics, public.topic_divisions, public.sources,
  public.questions, public.question_answers, public.question_topics from anon, authenticated;
grant all on public.divisions, public.topics, public.topic_divisions, public.sources,
  public.questions, public.question_answers, public.question_topics to service_role;

grant select, insert, update, delete on public.divisions, public.topics,
  public.topic_divisions, public.sources, public.questions, public.question_topics
  to authenticated;
grant select, insert, update on public.question_answers to authenticated;
grant insert (division_id), update (division_id) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Policies
-- ---------------------------------------------------------------------------
-- Editing rule used everywhere below: site admins edit all content, coaches edit
-- their own team's. For shared rows team_id is empty, so only site admins match.
alter table public.divisions enable row level security;
alter table public.topics enable row level security;
alter table public.topic_divisions enable row level security;
alter table public.sources enable row level security;
alter table public.questions enable row level security;
alter table public.question_answers enable row level security;
alter table public.question_topics enable row level security;

create policy "See shared and own team divisions" on public.divisions for select to authenticated
  using (team_id is null or team_id in (select private.my_team_ids()));
create policy "Editors manage divisions" on public.divisions for all to authenticated
  using ((select private.is_site_admin()) or team_id in (select private.my_coach_team_ids()));

create policy "See shared and own team topics" on public.topics for select to authenticated
  using (team_id is null or team_id in (select private.my_team_ids()));
create policy "Editors manage topics" on public.topics for all to authenticated
  using ((select private.is_site_admin()) or team_id in (select private.my_coach_team_ids()));

-- Inner queries obey the other table's policy, so "exists in topics" really means
-- "exists AND I'm allowed to see it".
create policy "See links between visible topics and divisions" on public.topic_divisions for select to authenticated
  using (exists (select 1 from public.topics t where t.id = topic_id)
         and exists (select 1 from public.divisions d where d.id = division_id));
create policy "Editors link topics to divisions" on public.topic_divisions for all to authenticated
  using (exists (select 1 from public.divisions d where d.id = division_id)
         and exists (select 1 from public.topics t where t.id = topic_id
           and ((select private.is_site_admin()) or t.team_id in (select private.my_coach_team_ids()))));

create policy "See own team sources" on public.sources for select to authenticated
  using (team_id in (select private.my_team_ids()));
create policy "Editors manage sources" on public.sources for all to authenticated
  using ((select private.is_site_admin()) or team_id in (select private.my_coach_team_ids()));

create policy "Members see verified questions" on public.questions for select to authenticated
  using (verified and team_id in (select private.my_team_ids()));
create policy "Editors manage questions" on public.questions for all to authenticated
  using ((select private.is_site_admin()) or team_id in (select private.my_coach_team_ids()));

create policy "See topics of visible questions" on public.question_topics for select to authenticated
  using (exists (select 1 from public.questions q where q.id = question_id)
         and exists (select 1 from public.topics t where t.id = topic_id));
create policy "Editors tag questions" on public.question_topics for all to authenticated
  using (exists (select 1 from public.topics t where t.id = topic_id)
         and exists (select 1 from public.questions q where q.id = question_id
           and ((select private.is_site_admin()) or q.team_id in (select private.my_coach_team_ids()))));

-- Students get their own, much stricter policy on this table in migration 3.
create policy "Editors manage answers" on public.question_answers for all to authenticated
  using (exists (select 1 from public.questions q where q.id = question_id
    and ((select private.is_site_admin()) or q.team_id in (select private.my_coach_team_ids()))));
