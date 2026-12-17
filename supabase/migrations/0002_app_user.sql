-- A separate database login just for the game, so it doesn't need (or share)
-- your project's main database password. It can only use the "snowball"
-- tables. Run this AFTER 0001_init.sql.
--
-- The first run creates the login and shows its new password once in the
-- results: copy it. Running it again never changes the password. If you lose
-- the password, run:  alter role snowball_app password 'something-new';
--
-- This script creates no tables and deletes nothing.

do $$
declare
  pw text;
  t text;
begin
  if not exists (select 1 from pg_roles where rolname = 'snowball_app') then
    pw := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    execute format('create role snowball_app login password %L', pw);
    perform set_config('snowball.setup_message',
      'Password for snowball_app (copy it now, it is not shown again): ' || pw, false);
  else
    perform set_config('snowball.setup_message', 'snowball_app already exists: password unchanged.', false);
  end if;

  execute 'grant usage on schema snowball to snowball_app';
  execute 'grant select, insert, update, delete on all tables in schema snowball to snowball_app';

  -- Row-level security stays on. These policies let only snowball_app through;
  -- browsers (anon / authenticated) still have no access at all.
  foreach t in array array['word_packs', 'rooms', 'players', 'rounds', 'submissions', 'score_events'] loop
    if not exists (
      select 1 from pg_policies where schemaname = 'snowball' and tablename = t and policyname = 'snowball_app_all'
    ) then
      execute format('create policy snowball_app_all on snowball.%I for all to snowball_app using (true) with check (true)', t);
    end if;
  end loop;
end $$;

select current_setting('snowball.setup_message') as result;
