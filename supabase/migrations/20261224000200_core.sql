-- 2. belső segédfüggvények: hibajelzés, jogosultság, változásnapló, dokumentumépítők

-- GI409 = ütközés (felhasználói döntés kell), GI422 = elutasítás.
create function private.fail(p_code text, p_detail jsonb default '{}'::jsonb, p_conflict boolean default false)
returns void language plpgsql set search_path = '' as $$
begin
  raise exception using
    errcode = case when p_conflict then 'GI409' else 'GI422' end,
    message = p_code,
    detail = coalesce(p_detail, '{}'::jsonb)::text;
end $$;

create function private.is_member(p_garage uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.garage_members m
    where m.garage_id = p_garage and m.user_id = (select auth.uid())
  )
$$;

create function private.shares_garage(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.garage_members a
    join public.garage_members b on b.garage_id = a.garage_id
    where a.user_id = (select auth.uid()) and b.user_id = p_user
  )
$$;

create function private.current_role_in(p_garage uuid) returns public.member_role
language sql stable security definer set search_path = '' as $$
  select m.role from public.garage_members m
  where m.garage_id = p_garage and m.user_id = (select auth.uid())
$$;

-- A session létezését a szerveren ellenőrzi (globális kijelentkezés után a még le nem járt JWT sem elég).
create function private.require_session() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_sid uuid := (auth.jwt() ->> 'session_id')::uuid;
begin
  if v_uid is null then perform private.fail('not_authenticated'); end if;
  if v_sid is null or not exists (select 1 from auth.sessions s where s.id = v_sid and s.user_id = v_uid) then
    perform private.fail('session_revoked');
  end if;
  return v_uid;
end $$;

-- Érzékeny művelethez legfeljebb 10 perces újrahitelesítés (OTP) szükséges.
create function private.require_recent_auth() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := private.require_session(); v_at bigint;
begin
  select max((a ->> 'timestamp')::bigint) into v_at
  from jsonb_array_elements(case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end) a
  where a ->> 'method' in ('otp', 'magiclink');
  if v_at is null or to_timestamp(v_at) < now() - interval '10 minutes' then
    perform private.fail('reauth_required');
  end if;
  return v_uid;
end $$;

create function private.require_role(p_garage uuid, p_min public.member_role) returns public.member_role
language plpgsql stable security definer set search_path = '' as $$
declare v_role public.member_role := private.current_role_in(p_garage);
begin
  if v_role is null then perform private.fail('not_member'); end if;
  if v_role > p_min then perform private.fail('forbidden'); end if; -- enum sorrend: owner < editor < viewer
  return v_role;
end $$;

create function private.rate_limit(p_key text, p_max integer, p_window interval) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_key, 0));
  delete from private.rate_limits where key = p_key and at < now() - p_window;
  if (select count(*) from private.rate_limits where key = p_key) >= p_max then perform private.fail('rate_limited'); end if;
  insert into private.rate_limits (key) values (p_key);
end $$;

-- „Legalább egy tulajdonos”: commitkor ellenőrzött invariáns.
create function private.check_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_garage uuid := coalesce(old.garage_id, new.garage_id);
begin
  if exists (select 1 from public.garages where id = v_garage)
     and (select count(*) from public.garage_members where garage_id = v_garage and role = 'owner') <> 1 then
    perform private.fail('owner_required');
  end if;
  return null;
end $$;
create constraint trigger garage_members_owner_required
  after insert or update or delete on public.garage_members
  deferrable initially deferred for each row execute function private.check_owner();

-- Változás bejegyzése. Az UPDATE sorzárolja a számlálót a tranzakció végéig.
create function private.touch(p_garage uuid, p_entity text, p_id text, p_deleted boolean default false, p_user uuid default null)
returns void language plpgsql set search_path = '' as $$
declare v_seq bigint;
begin
  update public.garage_sync_state set seq = seq + 1, updated_at = now()
  where garage_id = p_garage returning seq into v_seq;
  insert into public.change_log as c (garage_id, entity, entity_id, user_id, seq, deleted, at)
  values (p_garage, p_entity, p_id, p_user, v_seq, p_deleted, now())
  on conflict (garage_id, entity, entity_id)
  do update set seq = excluded.seq, deleted = excluded.deleted, user_id = excluded.user_id, at = excluded.at;
end $$;

-- Aktuális dokumentum egy entitásról, ahogyan a kliens tárolja.
create function private.doc(p_garage uuid, p_entity text, p_id text) returns jsonb
language sql stable set search_path = '' as $$
  select case p_entity
    when 'garage' then (select to_jsonb(g) from public.garages g where g.id = p_garage)
    when 'member' then (
      select jsonb_build_object('id', m.user_id, 'role', m.role, 'display_name', p.display_name,
                                'monogram_color', p.monogram_color, 'joined_at', m.joined_at)
      from public.garage_members m join public.profiles p using (user_id)
      where m.garage_id = p_garage and m.user_id = p_id::uuid)
    when 'location' then (
      select jsonb_build_object('id', l.id, 'parent_id', l.parent_id, 'kind', l.kind, 'code', l.code, 'name', l.name,
               'is_demo', l.is_demo, 'version', l.version, 'level', s.level, 'height_mm', s.height_mm,
               'container_type', c.type, 'color', c.color, 'icon', c.icon, 'note', c.note)
      from public.locations l
      left join public.shelves s on s.location_id = l.id
      left join public.containers c on c.location_id = l.id
      where l.garage_id = p_garage and l.id = p_id::uuid)
    when 'layout' then (select to_jsonb(o) - 'garage_id' from public.layout_objects o where o.garage_id = p_garage and o.id = p_id::uuid)
    when 'category' then (select to_jsonb(c) - 'garage_id' from public.categories c where c.garage_id = p_garage and c.id = p_id::uuid)
    when 'tag' then (select to_jsonb(t) - 'garage_id' from public.tags t where t.garage_id = p_garage and t.id = p_id::uuid)
    when 'field' then (select to_jsonb(f) - 'garage_id' from public.custom_field_definitions f where f.garage_id = p_garage and f.id = p_id::uuid)
    when 'item' then (
      select to_jsonb(i) - 'garage_id' || jsonb_build_object(
        'tag_ids', coalesce((select jsonb_agg(t.tag_id order by t.tag_id) from public.item_tags t where t.item_id = i.id), '[]'::jsonb),
        'custom', coalesce((select jsonb_object_agg(v.field_id, v.value) from public.custom_field_values v where v.item_id = i.id), '{}'::jsonb))
      from public.items i where i.garage_id = p_garage and i.id = p_id::uuid)
    when 'stock' then (
      select to_jsonb(s) - 'garage_id' || jsonb_build_object('id', p_id) from public.inventory_stock s
      where s.garage_id = p_garage and s.item_id = split_part(p_id, ':', 1)::uuid and s.location_id = split_part(p_id, ':', 2)::uuid)
    when 'allocation' then (select to_jsonb(a) - 'garage_id' from public.allocations a where a.garage_id = p_garage and a.id = p_id::uuid)
    when 'stocktake' then (select to_jsonb(s) - 'garage_id' from public.stocktakes s where s.garage_id = p_garage and s.id = p_id::uuid)
    when 'stocktake_line' then (select to_jsonb(s) - 'garage_id' from public.stocktake_lines s where s.garage_id = p_garage and s.id = p_id::uuid)
    when 'history' then (select to_jsonb(h) - 'garage_id' from public.item_history h where h.garage_id = p_garage and h.id = p_id::uuid)
    when 'favorite' then (
      select jsonb_build_object('id', f.item_id) from public.favorites f
      where f.garage_id = p_garage and f.user_id = split_part(p_id, ':', 1)::uuid and f.item_id = split_part(p_id, ':', 2)::uuid)
    when 'prefs' then (
      select p.data || jsonb_build_object('id', 'me') from public.user_preferences p where p.garage_id = p_garage and p.user_id = p_id::uuid)
  end
$$;

create function private.location_path(p_location uuid) returns text
language sql stable set search_path = '' as $$
  with recursive up as (
    select l.id, l.parent_id, l.kind, l.code, l.name, 1 as n from public.locations l where l.id = p_location
    union all
    select l.id, l.parent_id, l.kind, l.code, l.name, up.n + 1 from public.locations l join up on l.id = up.parent_id where up.n < 10
  )
  select string_agg(case when kind = 'container' then name || ' (' || code || ')' else name end, ' › ' order by n desc) from up
$$;

create function private.history(p_garage uuid, p_user uuid, p_item uuid, p_kind public.history_kind, p_detail text,
  p_delta integer, p_after integer, p_location uuid default null, p_to uuid default null)
returns void language plpgsql set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.item_history (garage_id, item_id, item_name, kind, detail, delta, quantity_after, location_name, to_location_name, actor_id)
  select p_garage, i.id, i.name, p_kind, p_detail, p_delta, p_after, private.location_path(p_location), private.location_path(p_to), p_user
  from public.items i where i.id = p_item
  returning id into v_id;
  perform private.touch(p_garage, 'history', v_id::text);
end $$;
