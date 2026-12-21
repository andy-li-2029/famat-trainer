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
5. Open a PR and wait for approval. Then apply it (below).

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

## The first site admins

The app can't create site admins, on purpose. After someone has signed up and made a
profile, add them in the Supabase dashboard's SQL Editor. (This adds a row; it doesn't
change a table, so it isn't a migration.) Use the id shown under Authentication → Users:

```sql
insert into public.site_admins (user_id) values ('paste-the-user-id-here');
```
