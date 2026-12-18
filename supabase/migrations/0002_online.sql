-- Merry Mayhem — online player-vs-player battles.
-- Clients never touch these tables. The Vercel API calls the mm_* functions below with the
-- anon key plus a server-only secret (MM_DB_SECRET); each function checks the secret first.
-- Only the secret's SHA-256 is stored here. Idempotent.

create schema if not exists mm_private;
revoke all on schema mm_private from public, anon, authenticated;

create table if not exists mm_private.config (
  id          int primary key default 1 check (id = 1),
  secret_hash text not null
);

create or replace function mm_private.check_secret(p_secret text) returns void
language plpgsql security definer set search_path = mm_private, public, extensions as $$
begin
  if p_secret is null or encode(extensions.digest(p_secret, 'sha256'), 'hex') is distinct from (select secret_hash from mm_private.config where id = 1) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end $$;

alter table public.player_stats add column if not exists display_name text check (display_name is null or char_length(display_name) <= 16);

create table if not exists public.online_matches (
  id              uuid primary key default gen_random_uuid(),
  mode            text not null check (mode in ('invite', 'quick')),
  code            text unique check (code is null or code ~ '^[A-Z2-9]{6}$'),
  status          text not null default 'waiting' check (status in ('waiting', 'active', 'finished', 'void', 'cancelled', 'expired')),
  seed            int not null,
  channel_key     text not null,
  balance_version text not null,
  created_at      timestamptz not null default now(),
  started_at      timestamptz,
  finished_at     timestamptz,
  p0_token_hash   text not null,
  p0_name         text not null,
  p0_deck         jsonb not null,
  p0_wallet       text,
  p0_seen         timestamptz not null default now(),
  p0_report       jsonb,
  p1_token_hash   text,
  p1_name         text,
  p1_deck         jsonb,
  p1_wallet       text,
  p1_seen         timestamptz,
  p1_report       jsonb,
  result          jsonb,
  ranked          boolean not null default false
);
create index if not exists online_matches_quick_idx on public.online_matches (mode, status, created_at) where status = 'waiting';

create table if not exists public.online_inputs (
  match_id   uuid not null references public.online_matches (id) on delete cascade,
  seat       smallint not null check (seat in (0, 1)),
  seq        int not null check (seq between 1 and 2000),
  tick       int not null check (tick between 0 and 20000),
  hand_index smallint not null check (hand_index between 0 and 3),
  x          double precision not null check (x >= 0 and x <= 18),
  y          double precision not null check (y >= 0 and y <= 32),
  created_at timestamptz not null default now(),
  primary key (match_id, seat, seq)
);

alter table public.online_matches enable row level security;
alter table public.online_inputs  enable row level security;
-- no policies: invisible to anon/authenticated; only the mm_* functions touch them.
revoke all on public.online_matches, public.online_inputs from anon, authenticated;

-- ---------------------------------------------------------------- functions
create or replace function public.mm_rate(p_secret text, p_key text, p_capacity int, p_refill double precision)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  perform mm_private.check_secret(p_secret);
  return public.rate_limit_take(p_key, p_capacity, p_refill);
end $$;

-- new match with this player in seat 0 (invite: has a code; quick: waits in the queue)
create or replace function public.mm_create(p_secret text, p_mode text, p_code text, p_seed int, p_channel text, p_balance text,
  p_token_hash text, p_name text, p_deck jsonb, p_wallet text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform mm_private.check_secret(p_secret);
  insert into public.online_matches (mode, code, seed, channel_key, balance_version, p0_token_hash, p0_name, p0_deck, p0_wallet)
  values (p_mode, p_code, p_seed, p_channel, p_balance, p_token_hash, p_name, p_deck, p_wallet)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'seat', 0);
end $$;

-- quick match: take the oldest live waiting player (seen in the last 12 s), else queue a new match
create or replace function public.mm_quick(p_secret text, p_seed int, p_channel text, p_balance text,
  p_token_hash text, p_name text, p_deck jsonb, p_wallet text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform mm_private.check_secret(p_secret);
  select id into v_id from public.online_matches
    where mode = 'quick' and status = 'waiting' and p0_seen > now() - interval '12 seconds'
      and balance_version = p_balance and p0_token_hash <> p_token_hash
      and (p_wallet is null or p0_wallet is null or p0_wallet <> p_wallet)
    order by created_at limit 1 for update skip locked;
  if v_id is not null then
    update public.online_matches set status = 'active', started_at = now() + interval '3 seconds',
      p1_token_hash = p_token_hash, p1_name = p_name, p1_deck = p_deck, p1_wallet = p_wallet, p1_seen = now()
      where id = v_id;
    return jsonb_build_object('id', v_id, 'seat', 1);
  end if;
  return public.mm_create(p_secret, 'quick', null, p_seed, p_channel, p_balance, p_token_hash, p_name, p_deck, p_wallet);
end $$;

create or replace function public.mm_join(p_secret text, p_code text, p_token_hash text, p_name text, p_deck jsonb, p_wallet text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_status text; v_t0 text; v_w0 text;
begin
  perform mm_private.check_secret(p_secret);
  select id, status, p0_token_hash, p0_wallet into v_id, v_status, v_t0, v_w0 from public.online_matches
    where code = p_code and mode = 'invite' and created_at > now() - interval '30 minutes' for update;
  if v_id is null then return jsonb_build_object('error', 'not_found'); end if;
  if v_status <> 'waiting' then return jsonb_build_object('error', 'taken'); end if;
  if v_t0 = p_token_hash then return jsonb_build_object('error', 'self'); end if;
  update public.online_matches set status = 'active', started_at = now() + interval '3 seconds',
    p1_token_hash = p_token_hash, p1_name = p_name, p1_deck = p_deck, p1_wallet = case when p_wallet = v_w0 then null else p_wallet end, p1_seen = now()
    where id = v_id;
  return jsonb_build_object('id', v_id, 'seat', 1);
end $$;

-- full row (the API checks the caller's token hash and strips secrets before replying); also marks the seat as seen
create or replace function public.mm_get(p_secret text, p_id uuid, p_seat int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  perform mm_private.check_secret(p_secret);
  if p_seat = 0 then update public.online_matches set p0_seen = now() where id = p_id;
  elsif p_seat = 1 then update public.online_matches set p1_seen = now() where id = p_id; end if;
  select to_jsonb(m) || jsonb_build_object('now', now()) into v from public.online_matches m where id = p_id;
  return v;
end $$;

create or replace function public.mm_add_inputs(p_secret text, p_id uuid, p_seat int, p_cmds jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform mm_private.check_secret(p_secret);
  if not exists (select 1 from public.online_matches where id = p_id and status = 'active') then return -1; end if;
  if (select count(*) from public.online_inputs where match_id = p_id and seat = p_seat) > 400 then return -2; end if;
  insert into public.online_inputs (match_id, seat, seq, tick, hand_index, x, y)
    select p_id, p_seat, (c->>'seq')::int, (c->>'tick')::int, (c->>'h')::smallint, (c->>'x')::double precision, (c->>'y')::double precision
    from jsonb_array_elements(p_cmds) c
    on conflict (match_id, seat, seq) do nothing;
  get diagnostics n = row_count;
  if p_seat = 0 then update public.online_matches set p0_seen = now() where id = p_id;
  else update public.online_matches set p1_seen = now() where id = p_id; end if;
  return n;
end $$;

create or replace function public.mm_inputs(p_secret text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform mm_private.check_secret(p_secret);
  return coalesce((select jsonb_agg(jsonb_build_object('seat', seat, 'seq', seq, 'tick', tick, 'h', hand_index, 'x', x, 'y', y) order by tick, seat, seq)
    from public.online_inputs where match_id = p_id), '[]'::jsonb);
end $$;

create or replace function public.mm_report(p_secret text, p_id uuid, p_seat int, p_report jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform mm_private.check_secret(p_secret);
  if p_seat = 0 then update public.online_matches set p0_report = coalesce(p0_report, p_report), p0_seen = now() where id = p_id;
  else update public.online_matches set p1_report = coalesce(p1_report, p_report), p1_seen = now() where id = p_id; end if;
end $$;

-- cancel a waiting match (only while nobody has joined)
create or replace function public.mm_cancel(p_secret text, p_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  perform mm_private.check_secret(p_secret);
  update public.online_matches set status = 'cancelled', finished_at = now() where id = p_id and status = 'waiting';
  return found;
end $$;

-- Final, server-verified outcome. Idempotent: only an 'active' match can be finalized.
-- p_result: {winner: 0|1|null, reason, crowns:[a,b], durationTicks, ...}; p_deploy: {characterId: count}
-- Ranked (both seats wallet-verified, different wallets, status 'finished'): Elo K=32 + leaderboard stats.
create or replace function public.mm_finalize(p_secret text, p_id uuid, p_status text, p_result jsonb, p_deploy jsonb, p_replay_hash text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare m public.online_matches; v_ranked boolean; v_w int; ra int; rb int; ea double precision; sa double precision; d int;
  wa text; wb text; v_winner text; c text;
begin
  perform mm_private.check_secret(p_secret);
  select * into m from public.online_matches where id = p_id for update;
  if m.id is null then return jsonb_build_object('error', 'not_found'); end if;
  if m.status <> 'active' then return jsonb_build_object('already', m.status, 'result', m.result, 'ranked', m.ranked); end if;
  if p_status not in ('finished', 'void') then raise exception 'bad status'; end if;
  v_ranked := p_status = 'finished' and m.p0_wallet is not null and m.p1_wallet is not null and m.p0_wallet <> m.p1_wallet;
  update public.online_matches set status = p_status, result = p_result, finished_at = now(), ranked = v_ranked where id = p_id;
  if not v_ranked then return jsonb_build_object('status', p_status, 'result', p_result, 'ranked', false); end if;

  wa := m.p0_wallet; wb := m.p1_wallet;
  v_w := case when p_result->>'winner' is null or p_result->>'winner' = 'null' then -1 else (p_result->>'winner')::int end;
  v_winner := case v_w when 0 then wa when 1 then wb else null end;
  insert into public.player_stats (wallet, display_name) values (wa, m.p0_name) on conflict (wallet) do update set display_name = excluded.display_name;
  insert into public.player_stats (wallet, display_name) values (wb, m.p1_name) on conflict (wallet) do update set display_name = excluded.display_name;
  select ranking_points into ra from public.player_stats where wallet = wa for update;
  select ranking_points into rb from public.player_stats where wallet = wb for update;
  ea := 1.0 / (1.0 + power(10.0, (rb - ra) / 400.0));
  sa := case v_w when 0 then 1.0 when 1 then 0.0 else 0.5 end;
  d := round(32 * (sa - ea));
  update public.player_stats set competitive_matches = competitive_matches + 1,
    wins = wins + (v_w = 0)::int, losses = losses + (v_w = 1)::int, ranking_points = greatest(0, ranking_points + d),
    current_streak = case when v_w = 0 then current_streak + 1 else 0 end,
    best_streak = greatest(best_streak, case when v_w = 0 then current_streak + 1 else 0 end), updated_at = now()
    where wallet = wa;
  update public.player_stats set competitive_matches = competitive_matches + 1,
    wins = wins + (v_w = 1)::int, losses = losses + (v_w = 0)::int, ranking_points = greatest(0, ranking_points - d),
    current_streak = case when v_w = 1 then current_streak + 1 else 0 end,
    best_streak = greatest(best_streak, case when v_w = 1 then current_streak + 1 else 0 end), updated_at = now()
    where wallet = wb;

  -- character stats: each distinct character in a deck = one battle for it; wins for the winner's deck
  for c in select distinct jsonb_array_elements_text(m.p0_deck) loop
    insert into public.character_stats as s (character_id, battles, wins_in_deck, deployments, unique_players)
    values (c, 1, (v_w = 0)::int, coalesce((p_deploy->>c)::int, 0), 1)
    on conflict (character_id) do update set battles = s.battles + 1, wins_in_deck = s.wins_in_deck + (v_w = 0)::int,
      deployments = s.deployments + coalesce((p_deploy->>c)::int, 0), updated_at = now();
  end loop;
  for c in select distinct jsonb_array_elements_text(m.p1_deck) loop
    insert into public.character_stats as s (character_id, battles, wins_in_deck, deployments, unique_players)
    values (c, 1, (v_w = 1)::int, case when m.p0_deck ? c then 0 else coalesce((p_deploy->>c)::int, 0) end, 1)
    on conflict (character_id) do update set battles = s.battles + 1, wins_in_deck = s.wins_in_deck + (v_w = 1)::int,
      deployments = s.deployments + case when m.p0_deck ? c then 0 else coalesce((p_deploy->>c)::int, 0) end, updated_at = now();
  end loop;
  update public.character_stats s set unique_players = sub.n from (
    select ch, count(distinct w) n from (
      select jsonb_array_elements_text(p0_deck) ch, p0_wallet w from public.online_matches where ranked
      union all select jsonb_array_elements_text(p1_deck), p1_wallet from public.online_matches where ranked) x group by ch) sub
    where s.character_id = sub.ch and (m.p0_deck ? s.character_id or m.p1_deck ? s.character_id);

  insert into public.match_results (match_id, player_a, player_b, winner, deck_a, deck_b, deployments, balance_version, replay_hash, verified_by)
  values (p_id::text, wa, wb, v_winner, m.p0_deck, m.p1_deck, coalesce(p_deploy, '{}'::jsonb), m.balance_version, p_replay_hash, 'vercel')
  on conflict (match_id) do nothing;
  return jsonb_build_object('status', p_status, 'result', p_result, 'ranked', true, 'delta', d);
end $$;

-- housekeeping: expire stale waiting matches (called opportunistically by the API)
create or replace function public.mm_expire(p_secret text)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform mm_private.check_secret(p_secret);
  update public.online_matches set status = 'expired', finished_at = now()
    where status = 'waiting' and greatest(p0_seen, created_at) < now() - interval '2 minutes';
  get diagnostics n = row_count;
  return n;
end $$;

do $$ declare f text; begin
  foreach f in array array['mm_rate(text,text,int,double precision)', 'mm_create(text,text,text,int,text,text,text,text,jsonb,text)',
    'mm_quick(text,int,text,text,text,text,jsonb,text)', 'mm_join(text,text,text,text,jsonb,text)', 'mm_get(text,uuid,int)',
    'mm_add_inputs(text,uuid,int,jsonb)', 'mm_inputs(text,uuid)', 'mm_report(text,uuid,int,jsonb)', 'mm_cancel(text,uuid)',
    'mm_finalize(text,uuid,text,jsonb,jsonb,text)', 'mm_expire(text)'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, service_role', f);
  end loop;
end $$;
