-- Merry Mayhem — launch storage without the service-role key.
-- The Vercel API calls these mml_* functions with the publishable key plus the server-only
-- MM_DB_SECRET; each checks the secret first (same pattern as the online-battle mm_* functions).
-- Portraits and metadata JSON live in mm_private.launch_assets and are served by /api/asset/<id>.
-- Idempotent.

create extension if not exists pgcrypto with schema extensions;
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

create table if not exists mm_private.launch_assets (
  id           text primary key check (id ~ '^[A-Za-z0-9_-]{8,40}\.(png|json)$'),
  content_type text not null check (content_type in ('image/png', 'application/json')),
  body         bytea not null check (octet_length(body) <= 900000),
  created_at   timestamptz not null default now()
);

-- launch tables: no direct client access at all
revoke all on public.launch_intents from anon, authenticated;
revoke insert, update, delete on public.characters from anon, authenticated;

-- ---------------------------------------------------------------- rate limit
create or replace function public.mml_rate(p_secret text, p_key text, p_capacity int, p_refill double precision)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  perform mm_private.check_secret(p_secret);
  return public.rate_limit_take(p_key, p_capacity, p_refill);
end $$;

-- ---------------------------------------------------------------- assets
create or replace function public.mml_asset_put(p_secret text, p_id text, p_type text, p_b64 text)
returns void language plpgsql security definer set search_path = public, mm_private as $$
begin
  perform mm_private.check_secret(p_secret);
  insert into mm_private.launch_assets (id, content_type, body) values (p_id, p_type, decode(p_b64, 'base64'));
end $$;

create or replace function public.mml_asset_get(p_secret text, p_id text)
returns jsonb language plpgsql security definer set search_path = public, mm_private as $$
declare r mm_private.launch_assets;
begin
  perform mm_private.check_secret(p_secret);
  select * into r from mm_private.launch_assets where id = p_id;
  if not found then return null; end if;
  return jsonb_build_object('type', r.content_type, 'b64', encode(r.body, 'base64'));
end $$;

-- ---------------------------------------------------------------- intents
create or replace function public.mml_intent_insert(p_secret text, p_row jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform mm_private.check_secret(p_secret);
  insert into public.launch_intents (nonce, wallet, config, token, metadata_uri, portrait_url, mint, signature, status, fail_reason, expires_at)
  select nonce, wallet, config, token, metadata_uri, portrait_url, mint, signature, coalesce(status, 'prepared'), fail_reason, expires_at
  from jsonb_populate_record(null::public.launch_intents, p_row);
end $$;

create or replace function public.mml_intent_get(p_secret text, p_nonce text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform mm_private.check_secret(p_secret);
  return (select to_jsonb(i) from public.launch_intents i where nonce = p_nonce);
end $$;

-- only these fields may change after insert
create or replace function public.mml_intent_update(p_secret text, p_nonce text, p_patch jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform mm_private.check_secret(p_secret);
  update public.launch_intents set
    mint         = case when p_patch ? 'mint' then p_patch->>'mint' else mint end,
    signature    = case when p_patch ? 'signature' then p_patch->>'signature' else signature end,
    status       = case when p_patch ? 'status' then (p_patch->>'status')::intent_status else status end,
    fail_reason  = case when p_patch ? 'fail_reason' then p_patch->>'fail_reason' else fail_reason end,
    submitted_at = case when p_patch ? 'submitted_at' then (p_patch->>'submitted_at')::timestamptz else submitted_at end
  where nonce = p_nonce;
end $$;

-- ---------------------------------------------------------------- characters
create or replace function public.mml_char_get(p_secret text, p_by text, p_val text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform mm_private.check_secret(p_secret);
  if p_by = 'mint' then return (select to_jsonb(c) from public.characters c where mint = p_val); end if;
  if p_by = 'signature' then return (select to_jsonb(c) from public.characters c where signature = p_val); end if;
  raise exception 'bad key';
end $$;

-- insert unless the signature exists; a different signature for an existing mint -> {"duplicate":true}
create or replace function public.mml_char_insert(p_secret text, p_row jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare out public.characters;
begin
  perform mm_private.check_secret(p_secret);
  select * into out from public.characters where signature = p_row->>'signature';
  if found then return jsonb_build_object('row', to_jsonb(out), 'inserted', false); end if;
  begin
    insert into public.characters (mint, creator_wallet, name, ticker, description, website, x, telegram, combat_class, config, portrait_url, metadata_uri, signature, status)
    select mint, creator_wallet, name, ticker, description, website, x, telegram, combat_class, config, portrait_url, metadata_uri, signature, coalesce(status, 'pending')
    from jsonb_populate_record(null::public.characters, p_row)
    returning * into out;
  exception when unique_violation then
    return jsonb_build_object('duplicate', true);
  end;
  return jsonb_build_object('row', to_jsonb(out), 'inserted', true);
end $$;

create or replace function public.mml_char_verify(p_secret text, p_signature text, p_at timestamptz)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform mm_private.check_secret(p_secret);
  update public.characters set status = 'verified', verified_at = p_at where signature = p_signature and status <> 'verified';
end $$;

create or replace function public.mml_char_list(p_secret text, p_limit int)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform mm_private.check_secret(p_secret);
  return coalesce((select jsonb_agg(to_jsonb(c) order by c.verified_at desc)
    from (select * from public.characters where status = 'verified' order by verified_at desc limit least(greatest(p_limit, 1), 500)) c), '[]'::jsonb);
end $$;

create or replace function public.mml_leaderboard(p_secret text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform mm_private.check_secret(p_secret);
  return jsonb_build_object(
    'players', coalesce((select jsonb_agg(to_jsonb(p)) from (select * from public.player_stats where competitive_matches >= 1 order by ranking_points desc limit 100) p), '[]'::jsonb),
    'characters', coalesce((select jsonb_agg(to_jsonb(s)) from (select * from public.character_stats where battles >= 1 order by battles desc limit 100) s), '[]'::jsonb));
end $$;

do $$ declare f text; begin
  foreach f in array array['mml_rate(text,text,int,double precision)','mml_asset_put(text,text,text,text)','mml_asset_get(text,text)',
    'mml_intent_insert(text,jsonb)','mml_intent_get(text,text)','mml_intent_update(text,text,jsonb)','mml_char_get(text,text,text)',
    'mml_char_insert(text,jsonb)','mml_char_verify(text,text,timestamptz)','mml_char_list(text,int)','mml_leaderboard(text)'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon', f);
  end loop;
end $$;
