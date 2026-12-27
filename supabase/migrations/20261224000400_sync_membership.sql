-- 4. szinkron olvasás, tagság, fiók

-- STABLE: a teljes snapshot és a kurzor ugyanabból az MVCC pillanatképből származik.
create function private.get_snapshot(p_garage uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := private.require_session(); v_role public.member_role := private.require_role(p_garage, 'viewer');
begin
  return (
    select jsonb_build_object('seq', st.seq, 'role', v_role, 'server_time', now(), 'entities', coalesce((
      select jsonb_object_agg(q.entity, q.docs) from (
        select c.entity, jsonb_agg(private.doc(p_garage, c.entity, c.entity_id)) as docs
        from public.change_log c
        where c.garage_id = p_garage and not c.deleted and (c.user_id is null or c.user_id = v_uid)
          and (c.entity <> 'history' or c.seq > coalesce((
            select h.seq from public.change_log h where h.garage_id = p_garage and h.entity = 'history' and not h.deleted
            order by h.seq desc offset 5000 limit 1), 0))
        group by c.entity) q), '{}'::jsonb))
    from public.garage_sync_state st where st.garage_id = p_garage);
end $$;

create function private.pull_changes(p_garage uuid, p_since bigint, p_limit integer default 500) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := private.require_session(); v_role public.member_role := private.require_role(p_garage, 'viewer');
  st public.garage_sync_state; v_limit integer := least(greatest(p_limit, 1), 1000); v_rows jsonb; v_n integer; v_last bigint;
begin
  select * into st from public.garage_sync_state where garage_id = p_garage;
  if p_since < st.tombstone_floor or p_since > st.seq then
    return jsonb_build_object('reset', true, 'seq', st.seq, 'role', v_role);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('entity', q.entity,
      'id', case when q.entity = 'favorite' then split_part(q.entity_id, ':', 2) when q.entity = 'prefs' then 'me' else q.entity_id end,
      'seq', q.seq, 'deleted', q.deleted, 'doc', case when q.deleted then null else private.doc(p_garage, q.entity, q.entity_id) end) order by q.seq), '[]'),
    count(*), max(q.seq)
  into v_rows, v_n, v_last
  from (select * from public.change_log c where c.garage_id = p_garage and c.seq > p_since and (c.user_id is null or c.user_id = v_uid)
        order by c.seq limit v_limit) q;
  return jsonb_build_object('reset', false, 'head', st.seq, 'changes', v_rows, 'has_more', v_n = v_limit,
    'seq', case when v_n = v_limit then v_last else st.seq end, 'role', v_role, 'server_time', now());
end $$;

create function private.get_my_context() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := private.require_session();
begin
  return jsonb_build_object(
    'user_id', v_uid, 'server_time', now(),
    'profile', (select jsonb_build_object('display_name', display_name, 'monogram_color', monogram_color) from public.profiles where user_id = v_uid),
    'garages', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'role', m.role) order by m.joined_at)
      from public.garage_members m join public.garages g on g.id = m.garage_id where m.user_id = v_uid), '[]'),
    'can_create_garage', exists (select 1 from private.owner_allowlist o join auth.users a on lower(a.email) = o.email where a.id = v_uid));
end $$;

create function private.save_profile(p_name text, p_color text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_session(); r record;
begin
  insert into public.profiles as p (user_id, display_name, monogram_color) values (v_uid, btrim(p_name), p_color)
  on conflict (user_id) do update set display_name = excluded.display_name, monogram_color = excluded.monogram_color, version = p.version + 1, updated_at = now();
  for r in select garage_id from public.garage_members where user_id = v_uid order by garage_id loop
    perform private.touch(r.garage_id, 'member', v_uid::text);
  end loop;
end $$;

create function private.create_garage(p_id uuid, p_layout jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_session(); v_name text; v_n integer := 0; v_id uuid; v_room jsonb := p_layout -> 'room';
begin
  if not exists (select 1 from private.owner_allowlist o join auth.users a on lower(a.email) = o.email where a.id = v_uid) then perform private.fail('garage_creation_forbidden'); end if;
  if not exists (select 1 from public.profiles where user_id = v_uid) then perform private.fail('profile_required'); end if;
  perform pg_advisory_xact_lock(hashtextextended('garage:' || v_uid, 0));
  if exists (select 1 from public.garage_members where user_id = v_uid and garage_id = p_id) then return p_id; end if; -- ismételt kérés
  if exists (select 1 from public.garage_members where user_id = v_uid) then perform private.fail('already_has_garage'); end if;
  insert into public.garages (id, name, room_width_mm, room_length_mm, room_height_mm)
  values (p_id, btrim(v_room ->> 'name'), (v_room ->> 'width_mm')::integer, (v_room ->> 'length_mm')::integer, (v_room ->> 'height_mm')::integer);
  insert into public.garage_sync_state (garage_id) values (p_id);
  insert into public.garage_members (garage_id, user_id, role) values (p_id, v_uid, 'owner');
  perform private.touch(p_id, 'member', v_uid::text);
  v_id := gen_random_uuid();
  insert into public.locations (id, garage_id, kind, code, name) values (v_id, p_id, 'virtual', 'VAR', 'Elhelyezésre vár');
  perform private.touch(p_id, 'location', v_id::text);
  for v_name in select unnest(array['Szerszámok|wrench|#F59E0B', 'Gépek|drill|#EF4444', 'Csavarok|bolt|#94A3B8', 'Villamosság|zap|#EAB308',
    'Autós|car|#3B82F6', 'Kertészet|sprout|#22C55E', 'Festés|paint-roller|#A855F7', 'Építőanyag|brick-wall|#B45309', 'Sport|dumbbell|#06B6D4',
    'Szezonális|snowflake|#38BDF8', 'Tisztítás|spray-can|#14B8A6', 'Háztartás|house|#F472B6', 'Kábelek|cable|#64748B', 'Gyerekholmik|baby|#FB7185', 'Egyéb|shapes|#8D98A8'])
  loop
    v_n := v_n + 1; v_id := gen_random_uuid();
    insert into public.categories (id, garage_id, name, icon, color, position)
    values (v_id, p_id, split_part(v_name, '|', 1), split_part(v_name, '|', 2), split_part(v_name, '|', 3), v_n);
    perform private.touch(p_id, 'category', v_id::text);
  end loop;
  perform private.save_layout(p_id, v_uid, p_layout || jsonb_build_object('base_layout_version', 1));
  return p_id;
end $$;

-- ── Meghívás ────────────────────────────────────────────────
create function private.create_invitation(p_garage uuid, p_email text, p_role public.member_role) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_session(); v_token text := encode(extensions.gen_random_bytes(32), 'hex'); v_id uuid; v_email text := lower(btrim(p_email));
begin
  perform private.require_role(p_garage, 'owner');
  if p_role = 'owner' then perform private.fail('invalid_role'); end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then perform private.fail('invalid_email'); end if;
  if exists (select 1 from public.garage_members m join auth.users a on a.id = m.user_id where m.garage_id = p_garage and lower(a.email) = v_email) then perform private.fail('already_member'); end if;
  perform private.rate_limit('invite:' || p_garage, 20, interval '1 day');
  update public.invitations set revoked_at = now() where garage_id = p_garage and email = v_email and used_at is null and revoked_at is null;
  insert into public.invitations (garage_id, email, role, token_hash, created_by, expires_at)
  values (p_garage, v_email, p_role, sha256(convert_to(v_token, 'UTF8')), v_uid, now() + interval '7 days') returning id into v_id;
  return jsonb_build_object('id', v_id, 'token', v_token, 'email', v_email, 'garage_name', (select name from public.garages where id = p_garage),
    'inviter', (select display_name from public.profiles where user_id = v_uid));
end $$;

create function private.revoke_invitation(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_garage uuid;
begin
  perform private.require_session();
  select garage_id into v_garage from public.invitations where id = p_id;
  if v_garage is null or private.current_role_in(v_garage) is distinct from 'owner' then perform private.fail('forbidden'); end if;
  update public.invitations set revoked_at = now() where id = p_id and used_at is null and revoked_at is null;
end $$;

-- Hibánál nem kivételt dob, hogy a próbálkozásszámláló commitolódjon.
create function private.accept_invitation(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_session(); v_inv public.invitations; v_email text;
begin
  begin
    perform private.rate_limit('accept:' || v_uid, 10, interval '1 hour');
  exception when sqlstate 'GI422' then return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end;
  if not exists (select 1 from public.profiles where user_id = v_uid) then return jsonb_build_object('ok', false, 'code', 'profile_required'); end if;
  select lower(email) into v_email from auth.users where id = v_uid;
  select * into v_inv from public.invitations where token_hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8')) for update;
  if v_inv.id is null or v_inv.revoked_at is not null or v_inv.used_at is not null or v_inv.expires_at <= now() or v_inv.email <> v_email then
    return jsonb_build_object('ok', false, 'code', 'invitation_invalid');
  end if;
  insert into public.garage_members (garage_id, user_id, role) values (v_inv.garage_id, v_uid, v_inv.role) on conflict do nothing;
  update public.invitations set used_at = now() where id = v_inv.id;
  perform private.touch(v_inv.garage_id, 'member', v_uid::text);
  return jsonb_build_object('ok', true, 'garage_id', v_inv.garage_id);
end $$;

-- ── Tagkezelés ──────────────────────────────────────────────
create function private.set_member_role(p_garage uuid, p_user uuid, p_role public.member_role) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_session();
  perform 1 from public.garage_sync_state where garage_id = p_garage for update;
  perform private.require_role(p_garage, 'owner');
  if p_role = 'owner' then perform private.fail('use_transfer'); end if;
  update public.garage_members set role = p_role where garage_id = p_garage and user_id = p_user and role <> 'owner';
  if not found then perform private.fail('not_found'); end if;
  perform private.touch(p_garage, 'member', p_user::text);
end $$;

create function private.remove_member(p_garage uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_session();
begin
  perform 1 from public.garage_sync_state where garage_id = p_garage for update;
  if p_user <> v_uid then perform private.require_role(p_garage, 'owner'); end if;
  if (select role from public.garage_members where garage_id = p_garage and user_id = p_user) = 'owner' then perform private.fail('owner_must_transfer'); end if;
  delete from public.garage_members where garage_id = p_garage and user_id = p_user;
  if not found then perform private.fail('not_found'); end if;
  delete from public.favorites where garage_id = p_garage and user_id = p_user;
  delete from public.user_preferences where garage_id = p_garage and user_id = p_user;
  delete from public.change_log where garage_id = p_garage and user_id = p_user;
  perform private.touch(p_garage, 'member', p_user::text, true);
end $$;

create function private.transfer_ownership(p_garage uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_recent_auth();
begin
  perform 1 from public.garage_sync_state where garage_id = p_garage for update;
  perform private.require_role(p_garage, 'owner');
  if p_user = v_uid or not exists (select 1 from public.garage_members where garage_id = p_garage and user_id = p_user) then perform private.fail('not_found'); end if;
  update public.garage_members set role = 'editor' where garage_id = p_garage and user_id = v_uid;
  update public.garage_members set role = 'owner' where garage_id = p_garage and user_id = p_user;
  perform private.touch(p_garage, 'member', v_uid::text);
  perform private.touch(p_garage, 'member', p_user::text);
end $$;

create function private.delete_garage(p_garage uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_recent_auth();
  perform 1 from public.garage_sync_state where garage_id = p_garage for update;
  perform private.require_role(p_garage, 'owner');
  if (select name from public.garages where id = p_garage) is distinct from btrim(p_name) then perform private.fail('name_mismatch'); end if;
  -- Kifejezett sorrend a nem kaszkádolt FK-k miatt.
  delete from public.stocktakes where garage_id = p_garage;
  delete from public.items where garage_id = p_garage;
  delete from public.categories where garage_id = p_garage and parent_id is not null;
  delete from public.categories where garage_id = p_garage;
  delete from public.layout_objects where garage_id = p_garage;
  while exists (select 1 from public.locations where garage_id = p_garage) loop
    delete from public.locations l where l.garage_id = p_garage and not exists (select 1 from public.locations c where c.parent_id = l.id);
  end loop;
  delete from public.garages where id = p_garage;
end $$;

-- ── Fiókadatok ──────────────────────────────────────────────
create function private.export_my_data() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := private.require_session();
begin
  return jsonb_build_object('exported_at', now(), 'format', 'garage-inventory-pro/user-data/1',
    'account', (select jsonb_build_object('id', id, 'email', email, 'created_at', created_at) from auth.users where id = v_uid),
    'profile', (select to_jsonb(p) from public.profiles p where p.user_id = v_uid),
    'memberships', (select coalesce(jsonb_agg(jsonb_build_object('garage', g.name, 'role', m.role, 'joined_at', m.joined_at)), '[]') from public.garage_members m join public.garages g on g.id = m.garage_id where m.user_id = v_uid),
    'preferences', (select coalesce(jsonb_agg(data), '[]') from public.user_preferences where user_id = v_uid),
    'favorites', (select coalesce(jsonb_agg(i.name order by i.name), '[]') from public.favorites f join public.items i on i.id = f.item_id where f.user_id = v_uid),
    'activity', (select coalesce(jsonb_agg(jsonb_build_object('at', h.at, 'kind', h.kind, 'item', h.item_name, 'delta', h.delta) order by h.at), '[]') from public.item_history h where h.actor_id = v_uid));
end $$;

-- A közös tárgyak maradnak; a hivatkozások (created_by, actor_id) FK-val NULL-ra váltanak = anonimizálás.
create function private.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_recent_auth(); r record;
begin
  if exists (select 1 from public.garage_members where user_id = v_uid and role = 'owner') then perform private.fail('owner_must_transfer'); end if;
  for r in select garage_id from public.garage_members where user_id = v_uid order by garage_id loop perform private.remove_member(r.garage_id, v_uid); end loop;
  update private.operation_receipts set user_id = null where user_id = v_uid;
  delete from public.invitations i using auth.users a where a.id = v_uid and i.email = lower(a.email);
  delete from private.owner_allowlist o using auth.users a where a.id = v_uid and o.email = lower(a.email);
  delete from auth.users where id = v_uid;
end $$;

-- ── Karbantartás ────────────────────────────────────────────
create function private.run_maintenance(p_keep interval default interval '90 days') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_receipts integer; v_tombs integer; v_inv integer;
begin
  if p_keep < interval '90 days' then perform private.fail('retention_too_short'); end if;
  with d as (delete from private.operation_receipts where at < now() - p_keep returning garage_id, seq),
       m as (select garage_id, max(seq) as s, count(*) as n from d group by garage_id),
       u as (update public.garage_sync_state st set receipt_floor = greatest(st.receipt_floor, m.s) from m where st.garage_id = m.garage_id returning 1)
  select coalesce(sum(n), 0) into v_receipts from m;
  with d as (delete from public.change_log where deleted and at < now() - p_keep returning garage_id, seq),
       m as (select garage_id, max(seq) as s, count(*) as n from d group by garage_id),
       u as (update public.garage_sync_state st set tombstone_floor = greatest(st.tombstone_floor, m.s) from m where st.garage_id = m.garage_id returning 1)
  select coalesce(sum(n), 0) into v_tombs from m;
  delete from public.invitations where expires_at < now() - interval '30 days';
  get diagnostics v_inv = row_count;
  delete from private.rate_limits where at < now() - interval '2 days';
  return jsonb_build_object('receipts', v_receipts, 'tombstones', v_tombs, 'invitations', v_inv);
end $$;

-- Tulajdonos bootstrap: kizárólag SQL szerkesztőből / service role-lal hívható.
create function public.allow_owner(p_email text) returns void
language sql security definer set search_path = '' as $$
  insert into private.owner_allowlist (email) values (lower(btrim(p_email))) on conflict do nothing
$$;
