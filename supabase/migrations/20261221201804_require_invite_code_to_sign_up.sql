-- No account without a team's invite code (task 1.5).
--
-- A "hook" is a function Supabase Auth calls by itself at a certain moment. This one is
-- the "Before User Created" hook: it runs just before a new account is saved, and the
-- account is refused if it returns an error. Checking only on our sign-up page wouldn't
-- be enough, because anyone can call Supabase's sign-up directly.
--
-- It covers every way a stranger could make an account, Google included. Google can't
-- pass on a code, so people sign up once with email + password + code; after that,
-- Google signs them in to that same account and this doesn't run.
--
-- THIS FILE ALONE DOES NOTHING. The hook also has to be switched on in the Supabase
-- dashboard (Authentication -> Hooks). See supabase/README.md.

create function private.require_invite_code(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  -- What the sign-up page sent along with the email and password.
  typed text := event -> 'user' -> 'user_metadata' ->> 'invite_code';
begin
  -- The same matching as join_team(): forgives lowercase letters, spaces and dashes.
  -- No code at all matches nothing, so it's refused too.
  if exists (
    select 1 from public.team_invites
    where code = upper(regexp_replace(typed, '[\s-]', '', 'g')) and is_open
  ) then
    return '{}';  -- empty = go ahead
  end if;

  return jsonb_build_object('error',
    jsonb_build_object('http_code', 403, 'message', 'invalid_invite_code'));
end;
$$;

-- Supabase Auth connects as `supabase_auth_admin`. Nobody else may call this, or it
-- could be used to test codes without signing up.
revoke execute on function private.require_invite_code(jsonb) from public, anon, authenticated;
grant usage on schema private to supabase_auth_admin;
grant execute on function private.require_invite_code(jsonb) to supabase_auth_admin;
