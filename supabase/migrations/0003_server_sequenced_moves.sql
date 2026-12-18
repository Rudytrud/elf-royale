-- Merry Mayhem — server-sequenced moves (security review C1/H1/H4/H5).
-- Moves are timed by the server: each takes effect LEAD ticks after the server received it, so nobody can
-- back-date or pre-schedule moves, and players learn moves only from the database's own change stream
-- (cannot be spoofed). Results come purely from re-simulating this log.

create or replace function public.mm_add_input(p_secret text, p_id uuid, p_seat int, p_seq int, p_h int, p_x double precision, p_y double precision, p_lead int, p_max_tick int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare m public.online_matches; v_elapsed int; v_last int; v_tick int; v_n int;
begin
  perform mm_private.check_secret(p_secret);
  select * into m from public.online_matches where id = p_id for update;
  if m.id is null or m.status <> 'active' then return jsonb_build_object('error', 'not_active'); end if;
  select count(*), max(tick) into v_n, v_last from public.online_inputs where match_id = p_id and seat = p_seat;
  if v_n >= 400 then return jsonb_build_object('error', 'too_many'); end if;
  if exists (select 1 from public.online_inputs where match_id = p_id and seat = p_seat and seq = p_seq) then
    return jsonb_build_object('tick', (select tick from public.online_inputs where match_id = p_id and seat = p_seat and seq = p_seq), 'dup', true);
  end if;
  v_elapsed := floor(extract(epoch from (now() - m.started_at)) * 20)::int;
  v_tick := greatest(greatest(v_elapsed, 0) + p_lead, coalesce(v_last, -1) + 1);
  if v_tick > p_max_tick then return jsonb_build_object('error', 'too_late'); end if;
  insert into public.online_inputs (match_id, seat, seq, tick, hand_index, x, y) values (p_id, p_seat, p_seq, v_tick, p_h, p_x, p_y);
  if p_seat = 0 then update public.online_matches set p0_seen = now() where id = p_id;
  else update public.online_matches set p1_seen = now() where id = p_id; end if;
  return jsonb_build_object('tick', v_tick);
end $$;
revoke all on function public.mm_add_input(text,uuid,int,int,int,double precision,double precision,int,int) from public;
grant execute on function public.mm_add_input(text,uuid,int,int,int,double precision,double precision,int,int) to anon, service_role;

revoke execute on function public.mm_add_inputs(text,uuid,int,jsonb) from anon;

grant select on public.online_inputs to anon, authenticated;
drop policy if exists "read moves" on public.online_inputs;
create policy "read moves" on public.online_inputs for select to anon, authenticated using (true);
do $$ begin
  alter publication supabase_realtime add table public.online_inputs;
exception when duplicate_object then null; end $$;

create table if not exists public.character_players (
  character_id text not null,
  wallet       text not null,
  primary key (character_id, wallet)
);
alter table public.character_players enable row level security;
revoke all on public.character_players from anon, authenticated;

create or replace function public.mm_finalize(p_secret text, p_id uuid, p_status text, p_result jsonb, p_deploy jsonb, p_replay_hash text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare m public.online_matches; v_ranked boolean; v_w int; ra int; rb int; ea double precision; sa double precision; d int;
  wa text; wb text; v_winner text; c text; side int; v_deck jsonb; v_wallet text;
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
    wins = wins + (v_w = 0)::int, losses = losses + (v_w = 1)::int, ranking_points = ranking_points + d,
    current_streak = case when v_w = 0 then current_streak + 1 else 0 end,
    best_streak = greatest(best_streak, case when v_w = 0 then current_streak + 1 else 0 end), updated_at = now()
    where wallet = wa;
  update public.player_stats set competitive_matches = competitive_matches + 1,
    wins = wins + (v_w = 1)::int, losses = losses + (v_w = 0)::int, ranking_points = ranking_points - d,
    current_streak = case when v_w = 1 then current_streak + 1 else 0 end,
    best_streak = greatest(best_streak, case when v_w = 1 then current_streak + 1 else 0 end), updated_at = now()
    where wallet = wb;

  -- character stats: each distinct character in a deck = one battle for it; wins for the winner's deck
  for side in 0..1 loop
    v_deck := case side when 0 then m.p0_deck else m.p1_deck end;
    v_wallet := case side when 0 then wa else wb end;
    for c in select distinct jsonb_array_elements_text(v_deck) loop
      insert into public.character_players (character_id, wallet) values (c, v_wallet) on conflict do nothing;
      insert into public.character_stats as s (character_id, battles, wins_in_deck, deployments, unique_players)
      values (c, 1, (v_w = side)::int, case when side = 1 and m.p0_deck ? c then 0 else coalesce((p_deploy->>c)::int, 0) end,
              (select count(*) from public.character_players where character_id = c))
      on conflict (character_id) do update set battles = s.battles + 1, wins_in_deck = s.wins_in_deck + (v_w = side)::int,
        deployments = s.deployments + case when side = 1 and m.p0_deck ? c then 0 else coalesce((p_deploy->>c)::int, 0) end,
        unique_players = (select count(*) from public.character_players where character_id = c), updated_at = now();
    end loop;
  end loop;

  insert into public.match_results (match_id, player_a, player_b, winner, deck_a, deck_b, deployments, balance_version, replay_hash, verified_by)
  values (p_id::text, wa, wb, v_winner, m.p0_deck, m.p1_deck, coalesce(p_deploy, '{}'::jsonb), m.balance_version, p_replay_hash, 'vercel')
  on conflict (match_id) do nothing;
  return jsonb_build_object('status', p_status, 'result', p_result, 'ranked', true, 'delta', d);
end $$;

