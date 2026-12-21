-- The parts of a real Supabase project that our migrations rely on, so they can run in
-- a plain test database. ONLY for tests; never run this on a real project.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role supabase_auth_admin nologin; -- Supabase's own login system
grant usage on schema public to anon, authenticated, service_role;

create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (id uuid primary key);
-- Supabase reads the logged-in user's id from the request; the tests set it by hand.
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

-- Worst case: older Supabase projects give browsers access to every new table. Our
-- migrations have to be safe even then.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
