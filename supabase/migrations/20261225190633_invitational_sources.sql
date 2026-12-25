-- Lets a test's level be "invitational", for tests from invitational contests. Until now the
-- list only had regionals, statewides, State Convention and Nationals, so uploads of
-- invitationals were refused.
--
-- A check can't be edited, so this swaps the old one for a longer one. Every level that was
-- allowed still is, so no saved row has to change.
alter table public.sources
  drop constraint sources_level_check,
  add constraint sources_level_check check (level in
    ('regional', 'statewide', 'state_convention', 'nationals', 'invitational'));
