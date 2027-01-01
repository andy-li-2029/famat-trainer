-- Starting rows ("seed data") that every team shares. An empty team_id means shared: every
-- team sees the row and only site admins can edit it.
--
-- Every value comes from docs/FAMAT_RULES.md. Anything not confirmed there must be marked
-- UNVERIFIED (nothing here is right now). NO TOPICS in this file: this repo is public, so
-- topics load from the private data repo instead.
--
-- Safe to run twice. Each row has a fixed id, and "on conflict do nothing" skips any row
-- whose id or name is already there. So a row someone renamed or edited is left alone.
-- That also means changing a value HERE doesn't change a database that already has the
-- row: edit it as a site admin, or write a migration.
-- To retire a row, set is_active to false. A deleted row comes back the next time this runs.

-- The last two are the AMC level people start on, before and after the team's switch date. The AMC
-- levels themselves come from the amc.sql migration.
insert into public.divisions (id, name, course, sort_order, amc_level_before, amc_level_after) values
  ('00000000-0000-4000-8000-000000000101', 'Algebra 1',  'Algebra 1',   1,
    '00000000-0000-4000-8000-000000000111', '00000000-0000-4000-8000-000000000111'),
  ('00000000-0000-4000-8000-000000000102', 'Geometry',   'Geometry',    2,
    '00000000-0000-4000-8000-000000000111', '00000000-0000-4000-8000-000000000111'),
  ('00000000-0000-4000-8000-000000000103', 'Theta',      'Algebra 2',   3,
    '00000000-0000-4000-8000-000000000111', '00000000-0000-4000-8000-000000000111'),
  ('00000000-0000-4000-8000-000000000104', 'Alpha',      'Precalculus', 4,
    '00000000-0000-4000-8000-000000000111', '00000000-0000-4000-8000-000000000112'),
  ('00000000-0000-4000-8000-000000000105', 'Mu',         'Calculus',    5,
    '00000000-0000-4000-8000-000000000112', '00000000-0000-4000-8000-000000000112'),
  ('00000000-0000-4000-8000-000000000106', 'Statistics', 'Statistics',  6,
    '00000000-0000-4000-8000-000000000112', '00000000-0000-4000-8000-000000000112')
on conflict do nothing;

-- From FAMAT_RULES.md. The lesson_library.sql migration set this on the shared project.
update public.divisions set calculator_allowed = true
where id = '00000000-0000-4000-8000-000000000106';

-- Free practice isn't here: its migration (free_practice.sql) adds it.
--
-- Both formats: 30 questions, 60 minutes (3600 seconds), all questions at once, and
-- +5 correct / 0 wrong / +1 blank. What the scoring labels and the empty filters mean:
-- docs/DATA_MODEL.md, under set_templates. The 25 at the end: a real past test can be missing up to
-- 5 questions and still be offered. That's our own choice, not a FAMAT rule.
insert into public.set_templates
  (id, name, mode, question_count, time_limit_seconds, one_at_a_time, filters, scoring, sort_order,
   real_test_minimum)
values
  ('00000000-0000-4000-8000-000000000201', 'Mock test', 'mock', 30, 3600, false, '{}',
    '{"shape": "per_answer", "correct": 5, "wrong": 0, "blank": 1}', 1, 25),
  ('00000000-0000-4000-8000-000000000202', 'Topic test', 'topic', 30, 3600, false, '{}',
    '{"shape": "per_answer", "correct": 5, "wrong": 0, "blank": 1}', 2, 25)
on conflict do nothing;
