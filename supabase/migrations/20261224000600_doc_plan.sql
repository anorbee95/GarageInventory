-- Teljesítményjavítás: private.doc mindig az elsődleges kulcson keres.
-- A sima „garage_id = …” feltétel miatt elavult statisztikánál a tervező a (garage_id, item_id, at) indexet
-- választhatta, és dokumentumonként a garázs teljes előzményét végigolvasta (10 000 tárgynál 19 s pillanatkép).
-- Az „(…) is true” alak eredménye ugyanaz, de indexfeltételként nem használható.
create or replace function private.doc(p_garage uuid, p_entity text, p_id text) returns jsonb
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
      where (l.garage_id = p_garage) is true and l.id = p_id::uuid)
    when 'layout' then (select to_jsonb(o) - 'garage_id' from public.layout_objects o where (o.garage_id = p_garage) is true and o.id = p_id::uuid)
    when 'category' then (select to_jsonb(c) - 'garage_id' from public.categories c where (c.garage_id = p_garage) is true and c.id = p_id::uuid)
    when 'tag' then (select to_jsonb(t) - 'garage_id' from public.tags t where (t.garage_id = p_garage) is true and t.id = p_id::uuid)
    when 'field' then (select to_jsonb(f) - 'garage_id' from public.custom_field_definitions f where (f.garage_id = p_garage) is true and f.id = p_id::uuid)
    when 'item' then (
      select to_jsonb(i) - 'garage_id' || jsonb_build_object(
        'tag_ids', coalesce((select jsonb_agg(t.tag_id order by t.tag_id) from public.item_tags t where t.item_id = i.id), '[]'::jsonb),
        'custom', coalesce((select jsonb_object_agg(v.field_id, v.value) from public.custom_field_values v where v.item_id = i.id), '{}'::jsonb))
      from public.items i where (i.garage_id = p_garage) is true and i.id = p_id::uuid)
    when 'stock' then (
      select to_jsonb(s) - 'garage_id' || jsonb_build_object('id', p_id) from public.inventory_stock s
      where (s.garage_id = p_garage) is true and s.item_id = split_part(p_id, ':', 1)::uuid and s.location_id = split_part(p_id, ':', 2)::uuid)
    when 'allocation' then (select to_jsonb(a) - 'garage_id' from public.allocations a where (a.garage_id = p_garage) is true and a.id = p_id::uuid)
    when 'stocktake' then (select to_jsonb(s) - 'garage_id' from public.stocktakes s where (s.garage_id = p_garage) is true and s.id = p_id::uuid)
    when 'stocktake_line' then (select to_jsonb(s) - 'garage_id' from public.stocktake_lines s where (s.garage_id = p_garage) is true and s.id = p_id::uuid)
    when 'history' then (select to_jsonb(h) - 'garage_id' from public.item_history h where (h.garage_id = p_garage) is true and h.id = p_id::uuid)
    when 'favorite' then (
      select jsonb_build_object('id', f.item_id) from public.favorites f
      where (f.garage_id = p_garage) is true and f.user_id = split_part(p_id, ':', 1)::uuid and f.item_id = split_part(p_id, ':', 2)::uuid)
    when 'prefs' then (
      select p.data || jsonb_build_object('id', 'me') from public.user_preferences p where p.garage_id = p_garage and p.user_id = p_id::uuid)
  end
$$;
