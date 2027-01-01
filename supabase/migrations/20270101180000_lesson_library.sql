-- The lessons page (task 3.12), and which divisions allow calculators.
--
-- Until now a student only saw a lesson through a question they'd been graded on. The long
-- lessons teach a whole idea, like a chapter of a textbook, so they get a page of their own that
-- everyone on the team can browse by division and topic.

-- ---------------------------------------------------------------------------
-- Long lessons
-- ---------------------------------------------------------------------------
-- A long lesson is one piece of text in `body`, with its drawings placed inside it (how to read it
-- is in src/lib/lesson-body.ts). A short one still uses big_idea and the other parts.
alter table public.lessons
  add column body text check (btrim(body) <> ''),
  alter column big_idea drop not null,
  add constraint lesson_has_words check (body is not null or big_idea is not null);

-- Where a lesson is listed. One lesson can sit under several topics, and in several divisions.
create table public.lesson_topics (
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  -- These two links let the app look up the names. The one below is the rule.
  division_id uuid not null references public.divisions (id) on delete cascade,
  topic_id uuid not null references public.topics (id) on delete cascade,
  primary key (lesson_id, division_id, topic_id),
  -- Only a topic that division really has.
  foreign key (topic_id, division_id) references public.topic_divisions (topic_id, division_id)
    on delete cascade
);
create index on public.lesson_topics (division_id);
create index on public.lesson_topics (topic_id, division_id);

revoke all on public.lesson_topics from anon, authenticated;
grant all on public.lesson_topics to service_role;
grant select, insert, update, delete on public.lesson_topics to authenticated;
alter table public.lesson_topics enable row level security;

-- Everyone on the team can read a checked long lesson. This doesn't give away which lesson goes
-- with which question: that's in question_steps, which has its own rule.
create policy "See checked long lessons" on public.lessons for select to authenticated
  using (verified and body is not null and team_id in (select private.my_team_ids()));

-- The inner query obeys the rules on `lessons`, so this says "if you can see the lesson".
create policy "See where visible lessons are listed" on public.lesson_topics
  for select to authenticated
  using (exists (select 1 from public.lessons l where l.id = lesson_id));
create policy "Editors list lessons" on public.lesson_topics for all to authenticated
  using (exists (select 1 from public.lessons l where l.id = lesson_id
    and ((select private.is_site_admin()) or l.team_id in (select private.my_coach_team_ids()))));

-- ---------------------------------------------------------------------------
-- Calculators
-- ---------------------------------------------------------------------------
-- The Tests page says so before someone starts. Kept as data, because it's a rule of the contest.
alter table public.divisions add column calculator_allowed boolean not null default false;
update public.divisions set calculator_allowed = true where name = 'Statistics' and program = 'famat';
