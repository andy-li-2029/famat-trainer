-- Prep tests (task 3.13): practice tests that aren't from a contest, but that students can take
-- whole on the Tests page, like a real past test. Only tests with a level can be picked there, so
-- these need a level of their own. Calling them an invitational would be wrong.
alter table public.sources
  drop constraint sources_level_check,
  add constraint sources_level_check check (level in
    ('regional', 'statewide', 'state_convention', 'nationals', 'invitational', 'amc', 'prep'));

-- Like State and Nationals, a prep test covers one topic unless its name says "Individual".
-- The database works this out again for every test. Nothing changes for the ones already in.
alter table public.sources alter column test_kind set expression as (
  case
    when level is null then null
    when level in ('state_convention', 'nationals', 'prep') and name !~* '\y(individual|open)\y' then 'topic'
    else 'individual'
  end);

-- Ciphering rounds that were loaded before there was a level for them.
update public.sources set level = 'prep'
where level is null and kind = 'coach_material' and name ~ '\yCiphering Prep\y';
