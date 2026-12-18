-- Merry Mayhem — review round 2 hardening.
-- Drops the retired client-timed insert, removes default grants to `authenticated` on mm_* functions,
-- and stops same-pair rating farming: a ranked result only counts if that wallet pair has had fewer
-- than 3 ranked battles in the last 24 hours (later ones still finish, unranked).
drop function if exists public.mm_add_inputs(text, uuid, int, jsonb);

create or replace function public.mm_pair_ok(p_a text, p_b text) returns boolean
language sql stable security definer set search_path = public as $$
  select count(*) < 3 from public.match_results
  where played_at > now() - interval '24 hours'
    and ((player_a = p_a and player_b = p_b) or (player_a = p_b and player_b = p_a));
$$;
revoke all on function public.mm_pair_ok(text, text) from public, anon, authenticated;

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
  v_ranked := p_status = 'finished' and m.p0_wallet is not null and m.p1_wallet is not null and m.p0_wallet <> m.p1_wallet
    and public.mm_pair_ok(m.p0_wallet, m.p1_wallet);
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


do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'mm\_%' and p.proname <> 'mm_pair_ok' loop
    execute format('revoke all on function %s from public, authenticated', f.sig);
    execute format('grant execute on function %s to anon, service_role', f.sig);
  end loop;
end $$;
