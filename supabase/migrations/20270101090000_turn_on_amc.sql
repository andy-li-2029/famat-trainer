-- Turns AMC on (task 3.11). Apply this only after the app that knows about AMC is live and the AMC
-- questions are loaded: an older app would list "AMC 10" as a division to sign up for.
--
-- To hide AMC again, set is_active to false on the same four rows. Nobody loses points or scores.
update public.divisions set is_active = true
where id in ('00000000-0000-4000-8000-000000000111', '00000000-0000-4000-8000-000000000112');
update public.set_templates set is_active = true
where id in ('00000000-0000-4000-8000-000000000211', '00000000-0000-4000-8000-000000000212');
