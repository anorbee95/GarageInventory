-- 3. műveletek: minden közös adat kizárólag ezen az úton módosul

create function private.uid_of(p jsonb, k text) returns uuid language sql immutable set search_path = '' as $$ select nullif(p ->> k, '')::uuid $$;

-- Mezőszintű összefésülés: ütközés csak akkor, ha ugyanazt a mezőt más értékre már módosították.
create function private.merge_check(p_current jsonb, p_base jsonb, p_patch jsonb, p_allowed text[]) returns void
language plpgsql set search_path = '' as $$
declare k text; v_bad jsonb := '{}'::jsonb;
begin
  for k in select jsonb_object_keys(p_patch) loop
    if not k = any (p_allowed) then perform private.fail('invalid_field', jsonb_build_object('field', k)); end if;
    if (p_current -> k) is distinct from coalesce(p_base -> k, 'null'::jsonb) and (p_current -> k) is distinct from (p_patch -> k) then
      v_bad := v_bad || jsonb_build_object(k, jsonb_build_object('server', p_current -> k, 'mine', p_patch -> k));
    end if;
  end loop;
  if v_bad <> '{}'::jsonb then perform private.fail('field_conflict', jsonb_build_object('fields', v_bad), true); end if;
end $$;

create function private.require_item(g uuid, p_item uuid) returns public.items language plpgsql stable set search_path = '' as $$
declare r public.items;
begin
  select * into r from public.items where garage_id = g and id = p_item;
  if r.id is null then perform private.fail('item_deleted', jsonb_build_object('item_id', p_item), true); end if;
  return r;
end $$;

create function private.require_storage(g uuid, p_location uuid) returns public.locations language plpgsql stable set search_path = '' as $$
declare r public.locations;
begin
  select * into r from public.locations where garage_id = g and id = p_location;
  if r.id is null then perform private.fail('location_deleted', jsonb_build_object('location_id', p_location), true); end if;
  if r.kind = 'rack' then perform private.fail('rack_not_storage'); end if;
  return r;
end $$;

-- Készletváltoztatás egy helyen; visszaadja az új mennyiséget. Negatív soha nem lehet.
create function private.stock_add(g uuid, u uuid, p_item uuid, p_location uuid, p_delta integer) returns integer
language plpgsql set search_path = '' as $$
declare v_cur integer; v_new integer;
begin
  perform private.require_storage(g, p_location);
  select quantity into v_cur from public.inventory_stock where item_id = p_item and location_id = p_location for update;
  if coalesce(v_cur, 0)::bigint + p_delta < 0 then
    perform private.fail('insufficient_stock', jsonb_build_object('item_id', p_item, 'location_id', p_location,
      'available', coalesce(v_cur, 0), 'requested', -p_delta), true);
  end if;
  v_new := coalesce(v_cur, 0) + p_delta;
  insert into public.inventory_stock as s (garage_id, item_id, location_id, quantity, updated_by)
  values (g, p_item, p_location, v_new, u)
  on conflict (item_id, location_id) do update
    set quantity = excluded.quantity, version = s.version + 1, updated_by = u, updated_at = now();
  perform private.touch(g, 'stock', p_item || ':' || p_location);
  return v_new;
end $$;

-- Kiürült forrássor eltávolítása, ha a tárgynak máshol is van sora.
create function private.stock_prune(g uuid, p_item uuid, p_location uuid) returns void
language plpgsql set search_path = '' as $$
begin
  delete from public.inventory_stock s
  where s.item_id = p_item and s.location_id = p_location and s.quantity = 0
    and exists (select 1 from public.inventory_stock o where o.item_id = p_item and o.location_id <> p_location);
  if found then perform private.touch(g, 'stock', p_item || ':' || p_location, true); end if;
end $$;

create function private.next_code(g uuid, p_prefix text) returns text language plpgsql stable set search_path = '' as $$
declare n integer := 1; c text;
begin
  select coalesce(max(substring(upper(code) from '^' || p_prefix || '([0-9]{1,6})$')::integer), 0) + 1 into n
  from public.locations where garage_id = g and upper(code) ~ ('^' || p_prefix || '[0-9]{1,6}$');
  c := p_prefix || lpad(n::text, greatest(3, length(n::text)), '0');
  return c;
end $$;

-- Dobozszülő szabályai: létezik, tárolóhely, nincs ciklus, legfeljebb két egymásba ágyazott dobozszint.
create function private.check_container_parent(g uuid, p_id uuid, p_parent uuid) returns void
language plpgsql stable set search_path = '' as $$
declare v_above integer; v_below integer;
begin
  perform private.require_storage(g, p_parent);
  with recursive up as (
    select id, parent_id, kind, 1 as n from public.locations where id = p_parent
    union all
    select l.id, l.parent_id, l.kind, up.n + 1 from public.locations l join up on l.id = up.parent_id where up.n < 50
  )
  select count(*) filter (where kind = 'container') into v_above from up where not exists (select 1 from up x where x.id = p_id);
  if exists (
    with recursive up as (
      select id, parent_id, 1 as n from public.locations where id = p_parent
      union all select l.id, l.parent_id, up.n + 1 from public.locations l join up on l.id = up.parent_id where up.n < 50)
    select 1 from up where id = p_id) then
    perform private.fail('location_cycle');
  end if;
  with recursive down as (
    select id, 1 as n from public.locations where id = p_id
    union all select l.id, down.n + 1 from public.locations l join down on l.parent_id = down.id where down.n < 50)
  select coalesce(max(n), 1) into v_below from down;
  if v_above + v_below > 2 then perform private.fail('container_depth'); end if;
end $$;

-- Csak ténylegesen üres hely törölhető. A nullás készletsorok nem vesznek el: az Elhelyezésre vár helyre kerülnek.
create function private.remove_location(g uuid, u uuid, p_id uuid) returns void language plpgsql set search_path = '' as $$
declare r record; v_virtual uuid;
begin
  if exists (select 1 from public.inventory_stock where location_id = p_id and quantity > 0)
     or exists (select 1 from public.locations where parent_id = p_id)
     or exists (select 1 from public.allocations where location_id = p_id and closed_at is null) then
    perform private.fail('location_not_empty', jsonb_build_object('location_id', p_id, 'name', private.location_path(p_id)), true);
  end if;
  select id into v_virtual from public.locations where garage_id = g and kind = 'virtual';
  for r in select item_id from public.inventory_stock where location_id = p_id loop
    if not exists (select 1 from public.inventory_stock where item_id = r.item_id and location_id <> p_id) then
      perform private.stock_add(g, u, r.item_id, v_virtual, 0);
    end if;
    perform private.stock_prune(g, r.item_id, p_id);
  end loop;
  for r in update public.allocations set location_id = null where location_id = p_id returning id loop
    perform private.touch(g, 'allocation', r.id::text);
  end loop;
  delete from public.locations where garage_id = g and id = p_id;
  perform private.touch(g, 'location', p_id::text, true);
end $$;

create function private.set_custom(g uuid, p_item uuid, p_custom jsonb) returns void language plpgsql set search_path = '' as $$
begin
  delete from public.custom_field_values where item_id = p_item;
  insert into public.custom_field_values (garage_id, item_id, field_id, value)
  select g, p_item, key::uuid, btrim(value) from jsonb_each_text(coalesce(p_custom, '{}'::jsonb)) where btrim(coalesce(value, '')) <> '';
end $$;

create function private.save_layout(g uuid, u uuid, p jsonb) returns void language plpgsql set search_path = '' as $$
declare v_ver integer; o jsonb; s jsonb; r record; v_room jsonb := p -> 'room'; v_kind text; v_id uuid; v_known boolean;
begin
  select layout_version into v_ver from public.garages where id = g for update;
  if v_ver <> (p ->> 'base_layout_version')::integer then
    perform private.fail('layout_conflict', jsonb_build_object('server_version', v_ver), true);
  end if;
  if jsonb_array_length(p -> 'objects') > 100 then perform private.fail('too_many_objects'); end if;
  update public.garages set layout_version = v_ver + 1,
    room_width_mm = (v_room ->> 'width_mm')::integer, room_length_mm = (v_room ->> 'length_mm')::integer,
    room_height_mm = (v_room ->> 'height_mm')::integer,
    wall_color = v_room ->> 'wall_color', floor_material = v_room ->> 'floor_material',
    name = coalesce(nullif(btrim(v_room ->> 'name'), ''), name)
  where id = g;

  create temporary table if not exists pg_temp.gip_keep (id uuid primary key) on commit drop;
  truncate table pg_temp.gip_keep;
  insert into pg_temp.gip_keep select (x ->> 'id')::uuid from jsonb_array_elements(p -> 'objects') x;
  insert into pg_temp.gip_keep select (y ->> 'id')::uuid from jsonb_array_elements(p -> 'objects') x, jsonb_array_elements(coalesce(x -> 'shelves', '[]')) y;

  -- Eltávolított polcok, majd állványok és egyéb objektumok.
  for r in select id, kind from public.locations l where garage_id = g and kind = 'shelf' and not exists (select 1 from pg_temp.gip_keep k where k.id = l.id) loop
    perform private.remove_location(g, u, r.id);
  end loop;
  for r in select id, kind, location_id from public.layout_objects l where garage_id = g and not exists (select 1 from pg_temp.gip_keep k where k.id = l.id) loop
    if r.location_id is not null then perform private.remove_location(g, u, r.id); end if;
    delete from public.layout_objects where id = r.id;
    perform private.touch(g, 'layout', r.id::text, true);
  end loop;

  -- Kódcserék (B1 <-> B2) miatt előbb ideiglenes kód.
  update public.locations l set code = '~' || left(replace(id::text, '-', ''), 20)
  where garage_id = g and kind in ('rack', 'shelf', 'floor', 'cabinet', 'workbench');

  for o in select * from jsonb_array_elements(p -> 'objects') loop
    v_id := (o ->> 'id')::uuid; v_kind := o ->> 'kind';
    select true into v_known from public.layout_objects where id = v_id and garage_id = g and kind = v_kind;
    if v_known is null and exists (select 1 from public.layout_objects where id = v_id) then perform private.fail('invalid_layout'); end if;
    if v_kind <> 'door' then
      insert into public.locations as l (id, garage_id, kind, code, name)
      values (v_id, g, v_kind::public.location_kind, btrim(o ->> 'code'), btrim(o ->> 'name'))
      on conflict (id) do update set code = excluded.code, name = excluded.name, version = l.version + 1, updated_at = now()
      where l.garage_id = g and l.kind = excluded.kind;
      if not found then perform private.fail('invalid_layout'); end if;
      perform private.touch(g, 'location', v_id::text);
    end if;
    insert into public.layout_objects (id, garage_id, kind, location_id, name, wall, x_mm, y_mm, width_mm, depth_mm, height_mm, rotation)
    values (v_id, g, v_kind, case when v_kind = 'door' then null else v_id end, btrim(o ->> 'name'), o ->> 'wall',
      (o ->> 'x_mm')::integer, (o ->> 'y_mm')::integer, (o ->> 'width_mm')::integer, (o ->> 'depth_mm')::integer,
      (o ->> 'height_mm')::integer, coalesce((o ->> 'rotation')::integer, 0))
    on conflict (id) do update set name = excluded.name, wall = excluded.wall, x_mm = excluded.x_mm, y_mm = excluded.y_mm,
      width_mm = excluded.width_mm, depth_mm = excluded.depth_mm, height_mm = excluded.height_mm, rotation = excluded.rotation;
    perform private.touch(g, 'layout', v_id::text);

    if v_kind = 'rack' then
      if jsonb_array_length(coalesce(o -> 'shelves', '[]')) not between 1 and 20 then perform private.fail('invalid_shelves'); end if;
      for s in select * from jsonb_array_elements(o -> 'shelves') loop
        insert into public.locations as l (id, garage_id, parent_id, kind, code, name)
        values ((s ->> 'id')::uuid, g, v_id, 'shelf', btrim(s ->> 'code'), btrim(s ->> 'name'))
        on conflict (id) do update set code = excluded.code, name = excluded.name, version = l.version + 1, updated_at = now()
        where l.garage_id = g and l.kind = 'shelf' and l.parent_id = v_id;
        if not found then perform private.fail('invalid_layout'); end if;
        insert into public.shelves (location_id, garage_id, rack_id, level, height_mm)
        values ((s ->> 'id')::uuid, g, v_id, (s ->> 'level')::integer, (s ->> 'height_mm')::integer)
        on conflict (location_id) do update set level = excluded.level, height_mm = excluded.height_mm;
        perform private.touch(g, 'location', s ->> 'id');
      end loop;
      -- Szintek alulról 1..n, szigorúan növekvő magasság, az állványon belül.
      if exists (
        select 1 from (
          select level, height_mm, row_number() over (order by level) as n, lag(height_mm) over (order by level) as below
          from public.shelves where rack_id = v_id) q
        where q.level <> q.n or q.height_mm <= coalesce(q.below, -1) or q.height_mm > (o ->> 'height_mm')::integer) then
        perform private.fail('invalid_shelves', jsonb_build_object('rack', o ->> 'code'));
      end if;
    end if;
  end loop;

  -- Szobahatár és átfedés egész mm-es téglalapokon.
  if exists (
    select 1 from public.layout_objects x join public.garages q on q.id = g
    where x.garage_id = g and case
      when x.kind = 'door' and x.wall in ('left', 'right') then x.y_mm + x.width_mm > q.room_length_mm
      when x.kind = 'door' then x.x_mm + x.width_mm > q.room_width_mm
      else x.x_mm + case when x.rotation in (90, 270) then x.depth_mm else x.width_mm end > q.room_width_mm
        or x.y_mm + case when x.rotation in (90, 270) then x.width_mm else x.depth_mm end > q.room_length_mm
        or x.height_mm > q.room_height_mm end) then
    perform private.fail('out_of_room');
  end if;
  if exists (
    with b as (
      select id, x_mm as x1, y_mm as y1,
        x_mm + case when rotation in (90, 270) then depth_mm else width_mm end as x2,
        y_mm + case when rotation in (90, 270) then width_mm else depth_mm end as y2
      from public.layout_objects where garage_id = g and kind <> 'door')
    select 1 from b a join b c on a.id < c.id and a.x1 < c.x2 and c.x1 < a.x2 and a.y1 < c.y2 and c.y1 < a.y2) then
    perform private.fail('layout_overlap');
  end if;
  perform private.touch(g, 'garage', g::text);
end $$;

create function private.finish_stocktake(g uuid, u uuid, p jsonb) returns void language plpgsql set search_path = '' as $$
declare st public.stocktakes; r record; v_cur integer; v_bad jsonb := '[]'; v_over jsonb := coalesce(p -> 'overrides', '{}');
  v_expected integer; n_ok integer := 0; n_fix integer := 0; n_plus integer := 0; n_minus integer := 0; n_open integer := 0;
begin
  select * into st from public.stocktakes where garage_id = g and id = (p ->> 'id')::uuid for update;
  if st.id is null then perform private.fail('not_found'); end if;
  if st.status <> 'open' then perform private.fail('stocktake_closed'); end if;
  for r in select l.*, i.id as live_item, k.id as live_loc, s.quantity as cur
    from public.stocktake_lines l
    left join public.items i on i.id = l.item_id and i.garage_id = g
    left join public.locations k on k.id = l.location_id and k.garage_id = g
    left join public.inventory_stock s on s.item_id = l.item_id and s.location_id = l.location_id
    where l.stocktake_id = st.id
  loop
    if r.counted is null then n_open := n_open + 1; continue; end if;
    v_cur := coalesce(r.cur, 0);
    v_expected := coalesce((v_over ->> r.id::text)::integer, r.expected);
    if r.live_item is null or r.live_loc is null or v_cur <> v_expected then
      v_bad := v_bad || jsonb_build_object('line_id', r.id, 'item_name', r.item_name, 'location_name', r.location_name,
        'expected', r.expected, 'counted', r.counted, 'server', case when r.live_item is null or r.live_loc is null then null else v_cur end);
    end if;
  end loop;
  -- Vagy minden korrekció megtörténik, vagy egyik sem.
  if jsonb_array_length(v_bad) > 0 then perform private.fail('stocktake_conflict', jsonb_build_object('lines', v_bad), true); end if;
  for r in select l.*, coalesce(s.quantity, 0) as cur from public.stocktake_lines l
    left join public.inventory_stock s on s.item_id = l.item_id and s.location_id = l.location_id
    where l.stocktake_id = st.id and l.counted is not null
  loop
    if r.counted = r.cur then n_ok := n_ok + 1; continue; end if;
    n_fix := n_fix + 1;
    if r.counted > r.cur then n_plus := n_plus + r.counted - r.cur; else n_minus := n_minus + r.cur - r.counted; end if;
    perform private.stock_add(g, u, r.item_id, r.location_id, r.counted - r.cur);
    perform private.history(g, u, r.item_id, 'stocktake', st.name, r.counted - r.cur, r.counted, r.location_id);
  end loop;
  update public.stocktakes set status = 'finished', finished_at = now(), version = version + 1,
    summary = jsonb_build_object('matching', n_ok, 'corrected', n_fix, 'surplus', n_plus, 'shortage', n_minus, 'uncounted', n_open)
  where id = st.id;
  perform private.touch(g, 'stocktake', st.id::text);
end $$;

create function private.apply_op(g uuid, u uuid, t text, p jsonb, p_depth integer default 0) returns void
language plpgsql set search_path = '' as $$
declare
  v_id uuid := case when t in ('batch', 'prefs.set', 'layout.save', 'category.reorder') then null else private.uid_of(p, 'id') end;
  v_item uuid := private.uid_of(p, 'item_id');
  v_loc uuid := private.uid_of(p, 'location_id');
  v_to uuid; v_qty integer; v_after integer; v_cur jsonb; v_patch jsonb; v_code text;
  r record; i public.items; l public.locations; a public.allocations; x jsonb;
begin
  case t
  when 'batch' then
    if p_depth > 0 then perform private.fail('nested_batch'); end if;
    if jsonb_array_length(p -> 'ops') not between 1 and 1000 then perform private.fail('batch_size'); end if;
    for x in select * from jsonb_array_elements(p -> 'ops') loop
      perform private.apply_op(g, u, x ->> 'type', x -> 'payload', 1);
    end loop;

  -- ── Tárgyak ─────────────────────────────────────────────
  when 'item.create' then
    if jsonb_array_length(coalesce(p -> 'stock', '[]')) = 0 then perform private.fail('location_required'); end if;
    insert into public.items (id, garage_id, name, category_id, note, purchase_date, condition, icon_override, color_override,
      model_override, size_hint, is_demo, created_by)
    values (v_id, g, btrim(p ->> 'name'), private.uid_of(p, 'category_id'), coalesce(p ->> 'note', ''), (p ->> 'purchase_date')::date,
      (p ->> 'condition')::public.item_condition, p ->> 'icon_override', p ->> 'color_override', p ->> 'model_override',
      coalesce(p ->> 'size_hint', 'M'), coalesce((p ->> 'is_demo')::boolean, false), u);
    insert into public.item_tags (garage_id, item_id, tag_id) select g, v_id, e::uuid from jsonb_array_elements_text(coalesce(p -> 'tag_ids', '[]')) e;
    perform private.set_custom(g, v_id, p -> 'custom');
    perform private.touch(g, 'item', v_id::text);
    for x in select * from jsonb_array_elements(p -> 'stock') loop
      v_qty := (x ->> 'quantity')::integer;
      if v_qty < 0 then perform private.fail('invalid_quantity'); end if;
      v_loc := (x ->> 'location_id')::uuid;
      v_after := private.stock_add(g, u, v_id, v_loc, v_qty);
      perform private.history(g, u, v_id, 'created', null, v_qty, v_after, v_loc);
    end loop;

  when 'item.update' then
    perform private.require_item(g, v_id);
    v_cur := private.doc(g, 'item', v_id::text); v_patch := p -> 'patch';
    perform private.merge_check(v_cur, p -> 'base', v_patch, array['name', 'category_id', 'note', 'purchase_date', 'condition',
      'icon_override', 'color_override', 'model_override', 'size_hint', 'custom']);
    v_cur := v_cur || v_patch;
    update public.items set name = btrim(v_cur ->> 'name'), category_id = private.uid_of(v_cur, 'category_id'), note = coalesce(v_cur ->> 'note', ''),
      purchase_date = (v_cur ->> 'purchase_date')::date, condition = (v_cur ->> 'condition')::public.item_condition,
      icon_override = v_cur ->> 'icon_override', color_override = v_cur ->> 'color_override', model_override = v_cur ->> 'model_override',
      size_hint = v_cur ->> 'size_hint', version = version + 1, updated_at = now()
    where id = v_id;
    if v_patch ? 'custom' then perform private.set_custom(g, v_id, v_patch -> 'custom'); end if;
    perform private.touch(g, 'item', v_id::text);

  when 'item.tags' then
    perform private.require_item(g, v_id);
    delete from public.item_tags where item_id = v_id and tag_id in (select e::uuid from jsonb_array_elements_text(coalesce(p -> 'remove', '[]')) e);
    insert into public.item_tags (garage_id, item_id, tag_id)
      select g, v_id, e::uuid from jsonb_array_elements_text(coalesce(p -> 'add', '[]')) e on conflict do nothing;
    update public.items set version = version + 1, updated_at = now() where id = v_id;
    perform private.touch(g, 'item', v_id::text);

  when 'item.archive' then
    i := private.require_item(g, v_id);
    if (i.archived_at is not null) <> (p ->> 'archived')::boolean then
      update public.items set archived_at = case when (p ->> 'archived')::boolean then now() end, version = version + 1, updated_at = now() where id = v_id;
      perform private.touch(g, 'item', v_id::text);
      perform private.history(g, u, v_id, case when (p ->> 'archived')::boolean then 'archived' else 'restored' end::public.history_kind, null, null, null);
    end if;

  when 'item.delete' then
    select * into i from public.items where garage_id = g and id = v_id;
    if i.id is not null then -- a már törölt tárgy ismételt törlése nem hiba: a törlés nyer
      if exists (select 1 from public.allocations where item_id = v_id and kind = 'loan' and closed_at is null) then
        perform private.fail('active_loan', jsonb_build_object('item_id', v_id, 'name', i.name), true);
      end if;
      delete from public.change_log c where c.garage_id = g and c.entity = 'history'
        and c.entity_id in (select h.id::text from public.item_history h where h.garage_id = g and h.item_id = v_id);
      delete from public.item_history where garage_id = g and item_id = v_id;
      delete from public.change_log c where c.garage_id = g and (
        (c.entity = 'stock' and c.entity_id like v_id || ':%') or (c.entity = 'favorite' and c.entity_id like '%:' || v_id)
        or (c.entity = 'allocation' and c.entity_id in (select id::text from public.allocations where item_id = v_id)));
      -- Minimális bejegyzés (név, idő, személy); csak a szerveren marad, a kliensekhez nem szinkronizálódik.
      insert into public.item_history (garage_id, item_id, item_name, kind, actor_id) values (g, v_id, i.name, 'deleted', u);
      delete from public.items where id = v_id;
      perform private.touch(g, 'item', v_id::text, true); -- a kliens a hozzá tartozó helyi sorokat is törli
    end if;

  when 'history.clear' then
    perform private.require_item(g, v_item);
    for r in delete from public.item_history where garage_id = g and item_id = v_item returning id loop
      perform private.touch(g, 'history', r.id::text, true);
    end loop;

  -- ── Készlet ─────────────────────────────────────────────
  when 'stock.adjust' then
    perform private.require_item(g, v_item);
    v_qty := (p ->> 'delta')::integer;
    if v_qty = 0 then perform private.fail('invalid_quantity'); end if;
    v_after := private.stock_add(g, u, v_item, v_loc, v_qty);
    perform private.history(g, u, v_item, 'adjusted', null, v_qty, v_after, v_loc);

  when 'stock.correct' then
    perform private.require_item(g, v_item); perform private.require_storage(g, v_loc);
    select coalesce((select quantity from public.inventory_stock where item_id = v_item and location_id = v_loc), 0) into v_after;
    v_qty := (p ->> 'quantity')::integer;
    if v_qty < 0 then perform private.fail('invalid_quantity'); end if;
    if v_after <> (p ->> 'expected')::integer then
      perform private.fail('quantity_conflict', jsonb_build_object('server', v_after, 'mine', v_qty, 'item_id', v_item, 'location_id', v_loc), true);
    end if;
    perform private.stock_add(g, u, v_item, v_loc, v_qty - v_after);
    perform private.history(g, u, v_item, 'corrected', p ->> 'reason', v_qty - v_after, v_qty, v_loc);

  when 'stock.move' then
    perform private.require_item(g, v_item);
    v_loc := private.uid_of(p, 'from'); v_to := private.uid_of(p, 'to'); v_qty := (p ->> 'quantity')::integer;
    if v_qty <= 0 then perform private.fail('invalid_quantity'); end if;
    if v_loc = v_to then perform private.fail('same_location'); end if;
    perform private.stock_add(g, u, v_item, v_loc, -v_qty);
    v_after := private.stock_add(g, u, v_item, v_to, v_qty);
    perform private.stock_prune(g, v_item, v_loc);
    perform private.history(g, u, v_item, 'moved', null, v_qty, v_after, v_loc, v_to);

  -- ── Kölcsön / használatban / hiányzik ───────────────────
  when 'allocation.create' then
    perform private.require_item(g, v_item);
    v_qty := (p ->> 'quantity')::integer;
    if v_qty <= 0 then perform private.fail('invalid_quantity'); end if;
    v_after := private.stock_add(g, u, v_item, v_loc, -v_qty);
    insert into public.allocations (id, garage_id, item_id, location_id, location_name, kind, quantity, original_quantity, person, note, start_date, due_date, created_by)
    values (v_id, g, v_item, v_loc, private.location_path(v_loc), (p ->> 'kind')::public.allocation_kind, v_qty, v_qty,
      btrim(coalesce(p ->> 'person', '')), coalesce(p ->> 'note', ''), (p ->> 'start_date')::date, (p ->> 'due_date')::date, u);
    perform private.touch(g, 'allocation', v_id::text);
    perform private.history(g, u, v_item, 'allocated', p ->> 'kind', -v_qty, v_after, v_loc);

  when 'allocation.update' then
    if not exists (select 1 from public.allocations where garage_id = g and id = v_id and closed_at is null) then perform private.fail('allocation_closed', '{}', true); end if;
    v_cur := private.doc(g, 'allocation', v_id::text);
    perform private.merge_check(v_cur, p -> 'base', p -> 'patch', array['kind', 'person', 'note', 'due_date']);
    v_cur := v_cur || (p -> 'patch');
    update public.allocations set kind = (v_cur ->> 'kind')::public.allocation_kind, person = btrim(v_cur ->> 'person'),
      note = v_cur ->> 'note', due_date = (v_cur ->> 'due_date')::date, version = version + 1 where id = v_id;
    perform private.touch(g, 'allocation', v_id::text);

  when 'allocation.return' then
    select * into a from public.allocations where garage_id = g and id = v_id for update;
    if a.id is null or a.closed_at is not null then perform private.fail('allocation_closed', '{}', true); end if;
    v_qty := (p ->> 'quantity')::integer; v_to := private.uid_of(p, 'to');
    if v_qty <= 0 then perform private.fail('invalid_quantity'); end if;
    if v_qty > a.quantity then
      perform private.fail('return_too_many', jsonb_build_object('available', a.quantity, 'requested', v_qty), true);
    end if;
    update public.allocations set quantity = quantity - v_qty, closed_at = case when quantity = v_qty then now() end, version = version + 1 where id = v_id;
    v_after := private.stock_add(g, u, a.item_id, v_to, v_qty);
    perform private.touch(g, 'allocation', v_id::text);
    perform private.history(g, u, a.item_id, 'returned', a.kind::text, v_qty, v_after, v_to);

  -- ── Dobozok ─────────────────────────────────────────────
  when 'container.create' then
    v_to := private.uid_of(p, 'parent_id');
    perform private.check_container_parent(g, v_id, v_to);
    v_code := btrim(p ->> 'code');
    if exists (select 1 from public.locations where garage_id = g and lower(code) = lower(v_code)) then
      -- Két offline eszköz azonos automatikus kódja nem ütközés: a szerver a következő szabadot adja.
      if coalesce((p ->> 'auto_code')::boolean, false) then v_code := private.next_code(g, 'D');
      else perform private.fail('code_taken', jsonb_build_object('code', v_code), true); end if;
    end if;
    insert into public.locations (id, garage_id, parent_id, kind, code, name, is_demo)
    values (v_id, g, v_to, 'container', v_code, btrim(p ->> 'name'), coalesce((p ->> 'is_demo')::boolean, false));
    insert into public.containers (location_id, garage_id, type, color, icon, note)
    values (v_id, g, coalesce(p ->> 'container_type', 'plastic')::public.container_type, coalesce(p ->> 'color', '#F59E0B'),
      coalesce(p ->> 'icon', 'package'), coalesce(p ->> 'note', ''));
    perform private.touch(g, 'location', v_id::text);

  when 'container.update' then
    select * into l from public.locations where garage_id = g and id = v_id and kind = 'container';
    if l.id is null then perform private.fail('location_deleted', jsonb_build_object('location_id', v_id), true); end if;
    v_cur := private.doc(g, 'location', v_id::text);
    perform private.merge_check(v_cur, p -> 'base', p -> 'patch', array['name', 'code', 'container_type', 'color', 'icon', 'note']);
    v_cur := v_cur || (p -> 'patch');
    if exists (select 1 from public.locations where garage_id = g and id <> v_id and lower(code) = lower(btrim(v_cur ->> 'code'))) then
      perform private.fail('code_taken', jsonb_build_object('code', v_cur ->> 'code'), true);
    end if;
    update public.locations set name = btrim(v_cur ->> 'name'), code = btrim(v_cur ->> 'code'), version = version + 1, updated_at = now() where id = v_id;
    update public.containers set type = (v_cur ->> 'container_type')::public.container_type, color = v_cur ->> 'color', icon = v_cur ->> 'icon',
      note = v_cur ->> 'note' where location_id = v_id;
    perform private.touch(g, 'location', v_id::text);

  when 'container.move' then
    select * into l from public.locations where garage_id = g and id = v_id and kind = 'container';
    if l.id is null then perform private.fail('location_deleted', jsonb_build_object('location_id', v_id), true); end if;
    v_to := private.uid_of(p, 'to');
    if l.parent_id is distinct from private.uid_of(p, 'base_parent') and l.parent_id <> v_to then
      perform private.fail('container_moved', jsonb_build_object('server', private.location_path(l.parent_id), 'server_parent', l.parent_id,
        'mine', private.location_path(v_to)), true);
    end if;
    perform private.check_container_parent(g, v_id, v_to);
    update public.locations set parent_id = v_to, version = version + 1, updated_at = now() where id = v_id;
    perform private.touch(g, 'location', v_id::text);

  when 'container.delete' then
    if exists (select 1 from public.locations where garage_id = g and id = v_id) then
      if not exists (select 1 from public.locations where id = v_id and kind = 'container') then perform private.fail('not_container'); end if;
      perform private.remove_location(g, u, v_id);
    end if;

  when 'layout.save' then perform private.save_layout(g, u, p);

  -- ── Kategória, címke, egyedi mező ───────────────────────
  when 'category.save', 'tag.save', 'field.save' then
    declare v_entity text := split_part(t, '.', 1); v_parent uuid := private.uid_of(p, 'parent_id'); v_ver integer;
    begin
      v_cur := private.doc(g, v_entity, v_id::text);
      v_ver := (v_cur ->> 'version')::integer;
      if v_ver is not null and v_ver <> coalesce((p ->> 'base_version')::integer, 0) then
        perform private.fail('version_conflict', jsonb_build_object('server', v_cur, 'server_version', v_ver), true);
      end if;
      if v_ver is null and coalesce((p ->> 'base_version')::integer, 0) <> 0 then perform private.fail('deleted_on_server', '{}', true); end if;
      if v_entity = 'category' then
        if v_parent is not null and (exists (select 1 from public.categories where id = v_parent and parent_id is not null)
            or exists (select 1 from public.categories where parent_id = v_id)) then perform private.fail('category_depth'); end if;
        if exists (select 1 from public.categories where garage_id = g and id <> v_id and lower(name) = lower(btrim(p ->> 'name'))
            and parent_id is not distinct from v_parent) then perform private.fail('name_taken', '{}', true); end if;
        insert into public.categories as c (id, garage_id, parent_id, name, icon, color, position)
        values (v_id, g, v_parent, btrim(p ->> 'name'), p ->> 'icon', p ->> 'color', coalesce((p ->> 'position')::integer, 0))
        on conflict (id) do update set parent_id = excluded.parent_id, name = excluded.name, icon = excluded.icon, color = excluded.color,
          position = excluded.position, version = c.version + 1 where c.garage_id = g;
      elsif v_entity = 'tag' then
        if exists (select 1 from public.tags where garage_id = g and id <> v_id and lower(name) = lower(btrim(p ->> 'name'))) then perform private.fail('name_taken', '{}', true); end if;
        insert into public.tags as c (id, garage_id, name, color) values (v_id, g, btrim(p ->> 'name'), p ->> 'color')
        on conflict (id) do update set name = excluded.name, color = excluded.color, version = c.version + 1 where c.garage_id = g;
      else
        insert into public.custom_field_definitions as c (id, garage_id, category_id, name, position)
        values (v_id, g, private.uid_of(p, 'category_id'), btrim(p ->> 'name'), coalesce((p ->> 'position')::integer, 0))
        on conflict (id) do update set category_id = excluded.category_id, name = excluded.name, position = excluded.position, version = c.version + 1 where c.garage_id = g;
      end if;
      if not found then perform private.fail('not_found'); end if;
      perform private.touch(g, v_entity, v_id::text);
    end;

  when 'category.reorder' then
    for r in update public.categories c set position = o.n::integer, version = c.version + 1
      from jsonb_array_elements_text(p -> 'ids') with ordinality o(cid, n)
      where c.garage_id = g and c.id = o.cid::uuid and c.position <> o.n returning c.id loop
      perform private.touch(g, 'category', r.id::text);
    end loop;

  when 'category.delete' then
    if exists (select 1 from public.categories where garage_id = g and id = v_id) then
      v_to := private.uid_of(p, 'reassign_to');
      if v_to = v_id or (v_to is not null and not exists (select 1 from public.categories where garage_id = g and id = v_to)) then perform private.fail('invalid_reassign'); end if;
      for r in update public.items set category_id = v_to, version = version + 1 where garage_id = g and category_id = v_id returning id loop
        perform private.touch(g, 'item', r.id::text);
      end loop;
      for r in update public.categories set parent_id = null, version = version + 1 where garage_id = g and parent_id = v_id returning id loop
        perform private.touch(g, 'category', r.id::text);
      end loop;
      for r in select id from public.custom_field_definitions where category_id = v_id loop
        perform private.apply_op(g, u, 'field.delete', jsonb_build_object('id', r.id), 1);
      end loop;
      delete from public.categories where id = v_id;
      perform private.touch(g, 'category', v_id::text, true);
    end if;

  when 'tag.delete' then
    for r in delete from public.item_tags where garage_id = g and tag_id = v_id returning item_id loop perform private.touch(g, 'item', r.item_id::text); end loop;
    delete from public.tags where garage_id = g and id = v_id;
    if found then perform private.touch(g, 'tag', v_id::text, true); end if;

  when 'field.delete' then
    for r in delete from public.custom_field_values where garage_id = g and field_id = v_id returning item_id loop perform private.touch(g, 'item', r.item_id::text); end loop;
    delete from public.custom_field_definitions where garage_id = g and id = v_id;
    if found then perform private.touch(g, 'field', v_id::text, true); end if;

  -- ── Leltár ──────────────────────────────────────────────
  when 'stocktake.start' then
    insert into public.stocktakes (id, garage_id, name, scope_location_ids, started_by)
    values (v_id, g, btrim(p ->> 'name'), array(select e::uuid from jsonb_array_elements_text(p -> 'scope_location_ids') e), u);
    perform private.touch(g, 'stocktake', v_id::text);
    for x in select * from jsonb_array_elements(coalesce(p -> 'lines', '[]')) loop
      perform private.apply_op(g, u, 'stocktake.line', x || jsonb_build_object('stocktake_id', v_id), 1);
    end loop;

  when 'stocktake.line' then
    if not exists (select 1 from public.stocktakes where garage_id = g and id = private.uid_of(p, 'stocktake_id') and status = 'open') then perform private.fail('stocktake_closed', '{}', true); end if;
    i := private.require_item(g, v_item); perform private.require_storage(g, v_loc);
    insert into public.stocktake_lines as s (id, garage_id, stocktake_id, item_id, item_name, location_id, location_name, expected, counted)
    values (v_id, g, private.uid_of(p, 'stocktake_id'), v_item, i.name, v_loc, private.location_path(v_loc), (p ->> 'expected')::integer, (p ->> 'counted')::integer);
    perform private.touch(g, 'stocktake_line', v_id::text);

  when 'stocktake.count' then
    update public.stocktake_lines s set counted = (p ->> 'counted')::integer, version = s.version + 1
    from public.stocktakes st where s.garage_id = g and s.id = v_id and st.id = s.stocktake_id and st.status = 'open';
    if not found then perform private.fail('stocktake_closed', '{}', true); end if;
    perform private.touch(g, 'stocktake_line', v_id::text);

  when 'stocktake.finish' then perform private.finish_stocktake(g, u, p);

  when 'stocktake.cancel' then
    update public.stocktakes set status = 'cancelled', finished_at = now(), version = version + 1 where garage_id = g and id = v_id and status = 'open';
    if not found then perform private.fail('stocktake_closed', '{}', true); end if;
    perform private.touch(g, 'stocktake', v_id::text);

  -- ── Személyes ───────────────────────────────────────────
  when 'favorite.set' then
    if (p ->> 'on')::boolean then
      perform private.require_item(g, v_item);
      insert into public.favorites (garage_id, user_id, item_id) values (g, u, v_item) on conflict do nothing;
      perform private.touch(g, 'favorite', u || ':' || v_item, false, u);
    else
      delete from public.favorites where user_id = u and item_id = v_item;
      if found then perform private.touch(g, 'favorite', u || ':' || v_item, true, u); end if;
    end if;

  when 'prefs.set' then
    insert into public.user_preferences as d (garage_id, user_id, data) values (g, u, jsonb_strip_nulls(p -> 'patch'))
    on conflict (garage_id, user_id) do update set data = jsonb_strip_nulls(d.data || (p -> 'patch')), version = d.version + 1;
    perform private.touch(g, 'prefs', u::text, false, u);

  else perform private.fail('unknown_operation', jsonb_build_object('type', t));
  end case;
end $$;

create function private.op_min_role(t text, p jsonb) returns public.member_role language sql immutable set search_path = '' as $$
  select case when t in ('favorite.set', 'prefs.set') then 'viewer' else 'editor' end::public.member_role
$$;

-- Kötegelt feldolgozás. Műveletenként altranzakció + receipt; a teljes hívás egy tranzakció.
create function private.apply_operations(p_garage uuid, p_ops jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_session(); v_role public.member_role; o jsonb; v_op uuid; v_hash bytea; v_out jsonb := '[]'; v_res jsonb;
  v_state public.garage_sync_state; v_rec private.operation_receipts; v_msg text; v_detail text; v_sqlstate text; v_blocked uuid;
begin
  -- Garázsonként sorosítjuk az írásokat: így nincs versenyhelyzet és a seq sorrend = commit sorrend.
  select * into v_state from public.garage_sync_state where garage_id = p_garage for update;
  v_role := private.require_role(p_garage, 'viewer');
  if jsonb_typeof(p_ops) <> 'array' or jsonb_array_length(p_ops) > 50 or pg_column_size(p_ops) > 8000000 then perform private.fail('batch_size'); end if;
  for o in select * from jsonb_array_elements(p_ops) loop
    v_op := (o ->> 'id')::uuid; v_res := null;
    v_hash := sha256(convert_to((o ->> 'type') || (o -> 'payload')::text, 'UTF8'));
    select * into v_rec from private.operation_receipts where op_id = v_op;
    if v_rec.op_id is not null then
      if v_rec.garage_id <> p_garage or v_rec.user_id is distinct from v_uid or v_rec.request_hash <> v_hash then
        v_res := jsonb_build_object('status', 'rejected', 'code', 'op_id_reused', 'detail', '{}'::jsonb);
      else
        v_res := v_rec.result || jsonb_build_object('duplicate', true, 'seq', v_rec.seq);
      end if;
      v_out := v_out || jsonb_build_array(jsonb_build_object('id', v_op) || v_res);
      continue;
    end if;
    -- A receipt megőrzési ablakon túli művelet nem futhat vakon.
    if coalesce((o ->> 'base_seq')::bigint, 0) < v_state.receipt_floor then
      v_out := v_out || jsonb_build_array(jsonb_build_object('id', v_op, 'status', 'rejected', 'code', 'operation_expired', 'detail', '{}'::jsonb));
      continue;
    end if;
    select r.op_id into v_blocked from private.operation_receipts r
      where r.op_id in (select e::uuid from jsonb_array_elements_text(coalesce(o -> 'depends_on', '[]')) e)
        and r.result ->> 'status' <> 'applied' limit 1;
    if v_blocked is not null then
      v_out := v_out || jsonb_build_array(jsonb_build_object('id', v_op, 'status', 'blocked', 'code', 'dependency_failed', 'detail', jsonb_build_object('blocked_by', v_blocked)));
      continue;
    end if;
    begin
      if v_role > private.op_min_role(o ->> 'type', o -> 'payload') then perform private.fail('forbidden'); end if;
      perform private.apply_op(p_garage, v_uid, o ->> 'type', o -> 'payload');
      set constraints all immediate;
      set constraints all deferred;
      v_res := jsonb_build_object('status', 'applied');
    exception
      when sqlstate 'GI409' or sqlstate 'GI422' then
        get stacked diagnostics v_msg = message_text, v_detail = pg_exception_detail, v_sqlstate = returned_sqlstate;
        v_res := jsonb_build_object('status', case when v_sqlstate = 'GI409' then 'conflict' else 'rejected' end, 'code', v_msg, 'detail', v_detail::jsonb);
      when data_exception or integrity_constraint_violation then
        get stacked diagnostics v_msg = constraint_name;
        v_res := jsonb_build_object('status', 'rejected', 'code', 'invalid_data', 'detail', jsonb_build_object('constraint', v_msg));
    end;
    select seq into v_state.seq from public.garage_sync_state where garage_id = p_garage;
    insert into private.operation_receipts (op_id, garage_id, user_id, request_hash, result, seq) values (v_op, p_garage, v_uid, v_hash, v_res, v_state.seq);
    v_out := v_out || jsonb_build_array(jsonb_build_object('id', v_op, 'seq', v_state.seq) || v_res);
  end loop;
  return jsonb_build_object('results', v_out, 'seq', v_state.seq);
end $$;

create function public.apply_operations(p_garage uuid, p_ops jsonb) returns jsonb
language sql security invoker set search_path = '' as $$ select private.apply_operations(p_garage, p_ops) $$;
