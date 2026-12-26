# Supabase

- `migrations/`: every change to the database, in order. The file name starts with the date.
- `seed.sql`: starting rows every team shares (divisions, test formats). Never topics or
  questions.
- `tests/`: checks the access rules with made-up users.
- `config.jsonc`: settings for the Supabase command-line tool. No secrets go in it.

## Changing the database

1. Tell the other person. Only one of us changes the schema at a time.
2. Make a new file: `npx supabase migration new add_something`. **Never edit a
   migration that has already been applied**; add a new one that changes it.
3. New tables start closed. Each one needs `grant`s, `enable row level security` and
   policies in the same file. Copy the pattern from an existing migration.
4. Add checks to `tests/access.test.mjs`, then run `npm run test:db`. It uses a
   throwaway database in memory, so it can't harm the real one.
5. Open a PR and tell the other person. If they haven't said no, apply it (below).

## Applying migrations to `famat-trainer-dev`

Once per computer, log in and pick the dev project from the list:

```bash
npx supabase login
```

```bash
npx supabase link
```

See what would run, without changing anything:

```bash
npx supabase db push --remote --dry-run
```

Apply it:

```bash
npx supabase db push --remote
```

Supabase remembers which files have run, so each one only ever runs once.

## Loading the starting rows

After the migrations, preview and then load `seed.sql`:

```bash
npx supabase db push --remote --include-seed --dry-run
```

```bash
npx supabase db push --remote --include-seed
```

It only adds rows that are missing, so it never overwrites an edit. To change a row that's
already loaded, edit it as a site admin or write a migration; changing `seed.sql` alone
won't do it.

## Login settings (in the dashboard)

These live in the Supabase dashboard, not in our code, so set them up again for any new
project (such as `-prod`). Everything is under **Authentication** in the left menu.

1. **URL Configuration.** Site URL: `https://famat-trainer.vercel.app`. Redirect URLs, exactly
   these two:
   - `https://famat-trainer.vercel.app/auth/confirm`
   - `http://localhost:3000/auth/confirm`

   Don't add a `*` address for Vercel's preview links. Someone could make their own Vercel site
   with a matching name and catch our password-reset links. (So email links don't work from
   previews; test those on localhost.)
2. **Sign In / Providers → Email.** Confirm email: on. Minimum password length: 8. If there's a
   setting that asks for the current password before changing it, turn it on; people who come
   from a reset link are let through.
3. **Emails → SMTP Settings.** Turn on custom SMTP. This is the outside sender; Supabase's own
   only reaches our Supabase team. For the app's Gmail account: host `smtp.gmail.com`, port
   `465` (if that fails, `587`), username and sender = the Gmail address, password = its
   16-letter **app password**. That password is a secret: it goes in this box and nowhere else.
4. **Emails → Templates.** Only editable once step 3 is done. Replace the link in these two.

   Confirm signup:

   ```html
   <h2>Welcome to FAMAT Trainer</h2>
   <p>Tap this link to finish making your account:</p>
   <p><a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email">Confirm my email</a></p>
   <p>Didn't sign up? You can ignore this.</p>
   ```

   Reset password:

   ```html
   <h2>Pick a new password</h2>
   <p>Tap this link to pick a new password for FAMAT Trainer:</p>
   <p><a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery">Pick a new password</a></p>
   <p>Didn't ask for this? You can ignore it; your password hasn't changed.</p>
   ```
5. **Rate Limits.** Supabase counts per internet address, and a whole team at practice (or our
   Vercel server, which sends sign-ins on everyone's behalf) looks like one or a few. The normal
   limits are too low for a team joining at once, so raise these three to about 150: sending
   emails (per hour), sign-ups and sign-ins, and token verifications (both per 5 minutes; the
   last one counts people tapping "Confirm my email").
6. **Hooks → Before User Created.** Do this last, after the migrations are applied and a team
   exists (next section). Type: Postgres function. Schema: `private`. Function:
   `require_invite_code`. **Until this is on, anyone can make an account without a code.**

The app itself needs `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, in
`.env.local` on our computers and under Settings → Environment Variables on Vercel. Without
them every page shows an error.

## The first school and team

Nobody can sign up without a team's code, and the app has no form for making a team yet (that's
task 3.6). So make it in the SQL Editor. Put in the real names:

```sql
with school as (insert into public.schools (name) values ('School name') returning id)
insert into public.teams (school_id, name) select id, 'Team name' from school;
```

Then see its code (after that, coaches and site admins find it in the app under Me → Team):

```sql
select code from public.team_invites;
```

## The first site admins

The app can't create site admins, on purpose. After someone has signed up and made a
profile, add them in the Supabase dashboard's SQL Editor. (This adds a row; it doesn't
change a table, so it isn't a migration.) Use the id shown under Authentication → Users:

```sql
insert into public.site_admins (user_id) values ('paste-the-user-id-here');
```
