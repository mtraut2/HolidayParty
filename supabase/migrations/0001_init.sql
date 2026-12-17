-- Snowball Fight schema.
-- Run this in the Supabase SQL editor (or `psql "$DATABASE_URL" -f ...`).
--
-- Security model: browsers NEVER read these tables. Row-level security is
-- enabled on every table with no policies, and all privileges are revoked from
-- the `anon` and `authenticated` roles. Only the Next.js server (connecting as
-- the database owner through DATABASE_URL) can read or write them.

-- Everything lives in its own "snowball" schema, so it can share a Supabase
-- project with other apps without touching their tables.
create schema if not exists snowball;
set search_path to snowball, public;

create table if not exists word_packs (
  id          text primary key,
  name        text not null,
  category    text not null,
  words       jsonb not null default '[]'::jsonb, -- [{ "word": "...", "alternates": ["..."] }]
  sort_order  int not null default 0,
  updated_at  timestamptz not null default now()
);

create table if not exists rooms (
  id                   uuid primary key default gen_random_uuid(),
  code                 text not null unique,
  host_token_hashes    text[] not null,      -- one per unlocked host screen
  host_pin_hash        text not null,
  pin_attempts         int not null default 0,
  settings             jsonb not null,          -- { rounds, packIds, sound }
  phase                text not null default 'lobby',
  phase_seq            int not null default 0,  -- bumps on every phase change
  phase_started_at     timestamptz not null default now(),
  phase_ends_at        timestamptz,             -- null = waits for the host
  paused_remaining_ms  int,                     -- non-null while paused
  round_number         int not null default 0,
  game_number          int not null default 1,
  used_words           jsonb not null default '[]'::jsonb,
  dev_mode             boolean not null default false,
  version              int not null default 0,  -- bumps on every state change
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create table if not exists players (
  id                uuid primary key default gen_random_uuid(),
  room_id           uuid not null references rooms(id) on delete cascade,
  token_hash        text not null,
  name              text not null,
  name_key          text not null,      -- lower-cased name, for uniqueness
  hat_color         text not null,
  scarf_color       text not null,
  score             int not null default 0,
  active_from_round int not null default 1, -- late joiners sit out until this round
  is_bot            boolean not null default false,
  kicked            boolean not null default false,
  last_seen         timestamptz not null default now(),
  joined_at         timestamptz not null default clock_timestamp(),
  unique (room_id, token_hash)
);
create unique index if not exists players_room_name_uniq
  on players (room_id, name_key) where not kicked;
create index if not exists players_room_idx on players (room_id);

create table if not exists rounds (
  id               uuid primary key default gen_random_uuid(),
  room_id          uuid not null references rooms(id) on delete cascade,
  game_number      int not null,
  round_number     int not null,
  pack_id          text not null,
  category         text not null,
  password         text not null,      -- SECRET until the round-results reveal
  alternates       jsonb not null default '[]'::jsonb,
  participant_ids  uuid[] not null,
  spy_ids          uuid[] not null,    -- SECRET until the Splat!
  hit_ids          uuid[],
  scored           boolean not null default false,
  created_at       timestamptz not null default now(),
  unique (room_id, game_number, round_number)
);

-- One row per (round, player, kind). kind: ack | codeword | target | guess
create table if not exists submissions (
  id          uuid primary key default gen_random_uuid(),
  round_id    uuid not null references rounds(id) on delete cascade,
  player_id   uuid not null references players(id) on delete cascade,
  kind        text not null,
  value       text not null,
  flagged     boolean not null default false, -- codeword contained the Password
  removed     boolean not null default false, -- host replaced it with ❄️
  correct     boolean,                         -- guess matched the Password
  created_at  timestamptz not null default now(),
  unique (round_id, player_id, kind)
);

create table if not exists score_events (
  id          uuid primary key default gen_random_uuid(),
  room_id     uuid not null references rooms(id) on delete cascade,
  game_number int not null,
  round_id    uuid not null references rounds(id) on delete cascade,
  player_id   uuid not null references players(id) on delete cascade,
  role        text not null,   -- crew | spy (the role when the points were earned)
  reason      text not null,   -- hit_spy | survived | guessed | rule_break
  points      int not null,
  created_at  timestamptz not null default now()
);
create index if not exists score_events_room_idx on score_events (room_id, game_number);

-- Lock everything down.
alter table word_packs   enable row level security;
alter table rooms        enable row level security;
alter table players      enable row level security;
alter table rounds       enable row level security;
alter table submissions  enable row level security;
alter table score_events enable row level security;

do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on all tables in schema snowball from %I', r);
      execute format('revoke all on schema snowball from %I', r);
    end if;
  end loop;
end $$;
