-- Elf Royale — initial schema (Supabase / Postgres 15+).
-- Writes happen ONLY from Vercel functions using the service role key (bypasses RLS).
-- The anon/public role can read verified characters and nothing else.
-- Idempotent: safe to run more than once.

create extension if not exists pgcrypto;

do $$ begin
  create type character_status as enum ('pending', 'verified', 'failed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type intent_status as enum ('prepared', 'built', 'submitted', 'registered', 'failed');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------- characters
create table if not exists public.characters (
  id             uuid primary key default gen_random_uuid(),
  mint           text not null unique check (char_length(mint) between 32 and 44),
  creator_wallet text not null check (char_length(creator_wallet) between 32 and 44),
  name           text not null check (char_length(name) between 2 and 32),
  ticker         text not null check (ticker ~ '^[A-Z0-9]{2,10}$'),
  description    text check (char_length(description) <= 280),
  website        text check (website is null or website ~ '^https://'),
  x              text check (x is null or x ~ '^https://x\.com/'),
  telegram       text check (telegram is null or telegram ~ '^https://t\.me/'),
  combat_class   text not null check (combat_class in ('warrior','archer','knight','tank','cavalry','mage','siege','assassin','heavy','support')),
  config         jsonb not null,
  portrait_url   text not null,
  metadata_uri   text not null,
  signature      text not null unique,
  status         character_status not null default 'pending',
  created_at     timestamptz not null default now(),
  verified_at    timestamptz
);
create index if not exists characters_status_verified_idx on public.characters (status, verified_at desc);
create index if not exists characters_creator_idx on public.characters (creator_wallet);

-- ---------------------------------------------------------------- launch intents
create table if not exists public.launch_intents (
  nonce        text primary key,
  wallet       text not null,
  config       jsonb not null,
  token        jsonb not null,
  metadata_uri text not null,
  portrait_url text not null,
  mint         text unique,
  signature    text unique,
  status       intent_status not null default 'prepared',
  fail_reason  text,
  expires_at   timestamptz not null,
  created_at   timestamptz not null default now(),
  submitted_at timestamptz
);
create index if not exists launch_intents_wallet_idx on public.launch_intents (wallet, created_at desc);

-- ---------------------------------------------------------------- competitive results (server-verified only)
create table if not exists public.match_results (
  id            uuid primary key default gen_random_uuid(),
  match_id      text not null unique,
  mode          text not null default 'competitive' check (mode = 'competitive'),
  player_a      text not null,
  player_b      text not null,
  winner        text,                      -- null = draw
  deck_a        jsonb not null,
  deck_b        jsonb not null,
  deployments   jsonb not null default '{}'::jsonb, -- {characterId: count}
  balance_version text not null,
  replay_hash   text not null,             -- hash of the server-verified input log
  verified_by   text not null,             -- server instance that re-simulated the match
  played_at     timestamptz not null default now()
);

create table if not exists public.player_stats (
  wallet              text primary key,
  competitive_matches int not null default 0,
  wins                int not null default 0,
  losses              int not null default 0,
  ranking_points      int not null default 1000,
  current_streak      int not null default 0,
  best_streak         int not null default 0,
  updated_at          timestamptz not null default now()
);

create table if not exists public.character_stats (
  character_id   text primary key,         -- 'starter:*' or 'tok:<mint>'
  battles        int not null default 0,
  wins_in_deck   int not null default 0,
  deployments    int not null default 0,
  unique_players int not null default 0,
  updated_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------- rate limiting (token bucket)
create table if not exists public.rate_limits (
  key        text primary key,
  tokens     double precision not null,
  updated_at timestamptz not null default now()
);

create or replace function public.rate_limit_take(p_key text, p_capacity int, p_refill_per_sec double precision)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tokens double precision;
begin
  insert into public.rate_limits as r (key, tokens, updated_at)
  values (p_key, p_capacity - 1, now())
  on conflict (key) do update
    set tokens = least(p_capacity::double precision,
                       r.tokens + extract(epoch from (now() - r.updated_at)) * p_refill_per_sec) - 1,
        updated_at = now()
  returning tokens into v_tokens;
  if v_tokens < 0 then
    -- refund the negative balance so a blocked caller does not dig deeper
    update public.rate_limits set tokens = 0 where key = p_key;
    return false;
  end if;
  return true;
end $$;

revoke all on function public.rate_limit_take(text, int, double precision) from public, anon, authenticated;
grant execute on function public.rate_limit_take(text, int, double precision) to service_role;

-- ---------------------------------------------------------------- RLS
alter table public.characters      enable row level security;
alter table public.launch_intents  enable row level security;
alter table public.match_results   enable row level security;
alter table public.player_stats    enable row level security;
alter table public.character_stats enable row level security;
alter table public.rate_limits     enable row level security;

drop policy if exists "public reads verified characters" on public.characters;
create policy "public reads verified characters" on public.characters
  for select to anon, authenticated using (status = 'verified');

-- Leaderboard tables are readable (they only ever contain server-verified results).
drop policy if exists "public reads player stats" on public.player_stats;
create policy "public reads player stats" on public.player_stats for select to anon, authenticated using (true);
drop policy if exists "public reads character stats" on public.character_stats;
create policy "public reads character stats" on public.character_stats for select to anon, authenticated using (true);

-- No insert/update/delete policies anywhere: only the service role (which bypasses RLS) writes.
-- launch_intents, match_results and rate_limits have no policies at all => invisible to anon.
revoke insert, update, delete on all tables in schema public from anon, authenticated;

-- ---------------------------------------------------------------- storage bucket for portraits + metadata JSON
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('launch-assets', 'launch-assets', true, 1048576, array['image/png', 'application/json'])
on conflict (id) do nothing;
-- Public bucket = public read via /storage/v1/object/public/...; uploads only with the service role.

-- Housekeeping: expired, never-submitted intents can be deleted by a scheduled job:
--   delete from public.launch_intents where status in ('prepared','built') and expires_at < now() - interval '1 day';
