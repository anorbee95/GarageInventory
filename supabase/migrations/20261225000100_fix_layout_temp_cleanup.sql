create or replace function private.save_layout(g uuid, u uuid, p jsonb) returns void language plpgsql set search_path = '' as $$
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

  for r in select id, kind from public.locations l where garage_id = g and kind = 'shelf' and not exists (select 1 from pg_temp.gip_keep k where k.id = l.id) loop
    perform private.remove_location(g, u, r.id);
  end loop;
  for r in select id, kind, location_id from public.layout_objects l where garage_id = g and not exists (select 1 from pg_temp.gip_keep k where k.id = l.id) loop
    if r.location_id is not null then perform private.remove_location(g, u, r.id); end if;
    delete from public.layout_objects where id = r.id;
    perform private.touch(g, 'layout', r.id::text, true);
  end loop;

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
      if exists (
        select 1 from (
          select level, height_mm, row_number() over (order by level) as n, lag(height_mm) over (order by level) as below
          from public.shelves where rack_id = v_id) q
        where q.level <> q.n or q.height_mm <= coalesce(q.below, -1) or q.height_mm > (o ->> 'height_mm')::integer) then
        perform private.fail('invalid_shelves', jsonb_build_object('rack', o ->> 'code'));
      end if;
    end if;
  end loop;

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
