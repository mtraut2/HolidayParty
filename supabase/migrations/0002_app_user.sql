-- A separate database login just for the game, so it doesn't need (or share)
-- your project's main database password. It can only use the "snowball"
-- tables. Run this AFTER 0001_init.sql.
--
-- The first run creates the login and shows its new password once in the
-- results: copy it. Running it again never changes the password. If you lose
-- the password, run:  alter role snowball_app password 'something-new';

create temporary table if not exists snowball_app_result (message text);
truncate snowball_app_result;

do $$
declare pw text;
begin
  if not exists (select 1 from pg_roles where rolname = 'snowball_app') then
    pw := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    execute format('create role snowball_app login password %L', pw);
    insert into snowball_app_result values ('Password for snowball_app (copy it now, it is not shown again): ' || pw);
  else
    insert into snowball_app_result values ('snowball_app already exists: password unchanged.');
  end if;
end $$;

grant usage on schema snowball to snowball_app;
grant select, insert, update, delete on all tables in schema snowball to snowball_app;

-- Row-level security stays on. These policies let only snowball_app through;
-- browsers (anon / authenticated) still have no access at all.
do $$
declare t text;
begin
  foreach t in array array['word_packs', 'rooms', 'players', 'rounds', 'submissions', 'score_events'] loop
    execute format('drop policy if exists snowball_app_all on snowball.%I', t);
    execute format('create policy snowball_app_all on snowball.%I for all to snowball_app using (true) with check (true)', t);
  end loop;
end $$;

select message from snowball_app_result;
