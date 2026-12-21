-- Migration 1 of 3: accounts, schools, teams and invite codes.
--
-- Words used in these files:
--   RLS (Row Level Security): rules that decide which ROWS a user can see or change.
--   grant: permission to use a table at all, or only some of its COLUMNS.
--   A user needs both: a grant AND a policy that lets the row through.
--   auth.uid(): the id of whoever is logged in (empty if nobody is).
--   Database roles: `anon` = not logged in, `authenticated` = logged in,
--   `service_role` = our own server using the secret key (skips RLS completely).

-- ---------------------------------------------------------------------------
-- Closed by default
-- ---------------------------------------------------------------------------
-- Any table or function we create later starts with NO access for browsers. If a
-- future migration forgets a grant, the feature breaks instead of leaking data.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;

-- Helper functions live in `private`, which Supabase doesn't expose on the web.
create schema private;
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (btrim(name) <> ''),
  state text not null default 'FL',
  created_at timestamptz not null default now()
);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id),
  name text not null check (btrim(name) <> ''),
  -- Decides when a "day" starts for streaks. Florida has two time zones.
  time_zone text not null default 'America/New_York'
    check (time_zone in ('America/New_York', 'America/Chicago')),
  created_at timestamptz not null default now(),
  unique (school_id, name)
);

-- Separate from `teams` because every member can read their team's row, and
-- students must not be able to read the code.
create table public.team_invites (
  team_id uuid primary key references public.teams (id) on delete cascade,
  -- 8 characters, without 0/O and 1/I because they look alike.
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  is_open boolean not null default true,
  changed_at timestamptz not null default now()
);

-- One row per login. Emails and passwords stay in Supabase's own auth.users table.
-- Privacy rule: no other personal info goes here (see CLAUDE.md).
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null
    check (display_name = btrim(display_name) and char_length(display_name) between 1 and 40),
  created_at timestamptz not null default now()
);

create table public.team_memberships (
  team_id uuid not null references public.teams (id),
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'student' check (role in ('student', 'coach')),
  joined_at timestamptz not null default now(),
  -- Set when a coach removes someone. The row stays so that their scores are kept
  -- and they can't rejoin with a code.
  removed_at timestamptz,
  primary key (team_id, user_id)
);
create index on public.team_memberships (user_id);

-- People who run the app. Separate from team roles so a builder can also be a
-- normal student on the leaderboard. Rows are only added with SQL, never by the app.
create table public.site_admins (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Helper functions used by the policies
-- ---------------------------------------------------------------------------
-- `security definer` = runs with the owner's rights, so it can read memberships
-- without setting off the memberships policy again (that would loop forever).
-- Each one only ever answers questions about the person who is logged in.

create function private.is_site_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.site_admins where user_id = auth.uid());
$$;

create function private.my_team_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select team_id from public.team_memberships
  where user_id = auth.uid() and removed_at is null;
$$;

create function private.my_coach_team_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select team_id from public.team_memberships
  where user_id = auth.uid() and removed_at is null and role = 'coach';
$$;

-- Current teammates. Coaches also see people who were removed, so that old scores
-- still have a name next to them.
create function private.my_teammate_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select user_id from public.team_memberships
  where (removed_at is null and team_id in (select private.my_team_ids()))
     or team_id in (select private.my_coach_team_ids());
$$;

grant execute on function
  private.is_site_admin(), private.my_team_ids(),
  private.my_coach_team_ids(), private.my_teammate_ids()
to authenticated;

-- ---------------------------------------------------------------------------
-- Invite codes
-- ---------------------------------------------------------------------------
create function private.new_invite_code() returns text
language sql volatile set search_path = '' as $$
  -- gen_random_uuid() is made of secure random bytes. Six bits of it are fixed
  -- (they sit in bytes 6 and 8), so we skip those two. The alphabet has exactly
  -- 32 characters, so taking a byte modulo 32 is perfectly even.
  select string_agg(
    substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', get_byte(r.bytes, i) % 32 + 1, 1), '')
  from (select uuid_send(gen_random_uuid()) as bytes) r,
       unnest(array[0, 1, 2, 3, 4, 5, 9, 10]) as i;
$$;

-- Every new team gets a code automatically.
create function private.create_team_invite() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.team_invites (team_id, code) values (new.id, private.new_invite_code());
  return new;
end;
$$;
create trigger create_team_invite after insert on public.teams
  for each row execute function private.create_team_invite();

-- For a leaked code: makes a new one, and the old one stops working at once.
create function public.change_invite_code(target_team_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  new_code text := private.new_invite_code();
begin
  if not (private.is_site_admin()
          or target_team_id in (select private.my_coach_team_ids())) then
    raise exception 'not_allowed';
  end if;
  update public.team_invites set code = new_code, changed_at = now()
  where team_id = target_team_id;
  if not found then
    raise exception 'team_not_found';
  end if;
  return new_code;
end;
$$;

-- The only way for a student to join. They send a code and get a team id back. They
-- never read the codes table, and there is no way to ask for a role.
create function public.join_team(invite_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  target uuid;
  was_removed boolean;
begin
  if me is null then
    raise exception 'not_logged_in';
  end if;
  if not exists (select 1 from public.profiles where id = me) then
    raise exception 'profile_required';
  end if;

  -- Forgive lowercase letters, spaces and dashes.
  select team_id into target from public.team_invites
  where code = upper(regexp_replace(invite_code, '[\s-]', '', 'g')) and is_open;
  if target is null then
    raise exception 'invalid_code';
  end if;

  insert into public.team_memberships (team_id, user_id, role)
  values (target, me, 'student')
  on conflict (team_id, user_id) do nothing;

  -- Already had a row: fine if they're still a member, blocked if they were removed.
  select removed_at is not null into was_removed from public.team_memberships
  where team_id = target and user_id = me;
  if was_removed then
    raise exception 'removed_from_team';
  end if;
  return target;
end;
$$;

grant execute on function public.join_team(text), public.change_invite_code(uuid)
to authenticated;

-- ---------------------------------------------------------------------------
-- Grants: which tables and columns a logged-in user may touch at all
-- ---------------------------------------------------------------------------
-- (Default privileges can differ between Supabase projects, so revoke first.)
revoke all on public.schools, public.teams, public.team_invites, public.profiles,
  public.team_memberships, public.site_admins from anon, authenticated;
grant all on public.schools, public.teams, public.team_invites, public.profiles,
  public.team_memberships, public.site_admins to service_role;

grant select, insert, update on public.schools to authenticated;
grant select, insert on public.teams to authenticated;
grant update (name, time_zone) on public.teams to authenticated;
-- The code itself only changes through change_invite_code().
grant select, update (is_open) on public.team_invites to authenticated;
grant select, insert (id, display_name), update (display_name) on public.profiles to authenticated;
grant select, insert (team_id, user_id, role), update (role, removed_at)
  on public.team_memberships to authenticated;
grant select on public.site_admins to authenticated;

-- ---------------------------------------------------------------------------
-- Policies: which rows
-- ---------------------------------------------------------------------------
-- Wrapping a function in (select ...) makes Postgres run it once per query instead
-- of once per row, which keeps big tables fast.
alter table public.schools enable row level security;
alter table public.teams enable row level security;
alter table public.team_invites enable row level security;
alter table public.profiles enable row level security;
alter table public.team_memberships enable row level security;
alter table public.site_admins enable row level security;

create policy "Members see their team" on public.teams for select to authenticated
  using (id in (select private.my_team_ids()) or (select private.is_site_admin()));
create policy "Site admins create teams" on public.teams for insert to authenticated
  with check ((select private.is_site_admin()));
create policy "Coaches and site admins edit teams" on public.teams for update to authenticated
  using (id in (select private.my_coach_team_ids()) or (select private.is_site_admin()));

create policy "Members see their school" on public.schools for select to authenticated
  using ((select private.is_site_admin())
         -- This inner query obeys the teams policy, so it only finds my teams.
         or id in (select school_id from public.teams));
create policy "Site admins create schools" on public.schools for insert to authenticated
  with check ((select private.is_site_admin()));
create policy "Site admins edit schools" on public.schools for update to authenticated
  using ((select private.is_site_admin()));

create policy "Coaches and site admins see codes" on public.team_invites for select to authenticated
  using (team_id in (select private.my_coach_team_ids()) or (select private.is_site_admin()));
create policy "Coaches and site admins open or close joining" on public.team_invites for update to authenticated
  using (team_id in (select private.my_coach_team_ids()) or (select private.is_site_admin()));

create policy "See yourself and teammates" on public.profiles for select to authenticated
  using (id = (select auth.uid())
         or id in (select private.my_teammate_ids())
         or (select private.is_site_admin()));
create policy "Create your own profile" on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));
create policy "Edit your own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid()));

create policy "See your own row and current teammates" on public.team_memberships for select to authenticated
  using (user_id = (select auth.uid())
         or (removed_at is null and team_id in (select private.my_team_ids()))
         or team_id in (select private.my_coach_team_ids())
         or (select private.is_site_admin()));
create policy "Site admins add members" on public.team_memberships for insert to authenticated
  with check ((select private.is_site_admin()));
create policy "Coaches and site admins set roles and remove members" on public.team_memberships for update to authenticated
  using (team_id in (select private.my_coach_team_ids()) or (select private.is_site_admin()));

create policy "See whether you are a site admin" on public.site_admins for select to authenticated
  using (user_id = (select auth.uid()));
