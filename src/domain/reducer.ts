import { DomainError } from './errors';
import { validateLayout } from './geometry';
import type { Operation, OpPayload, SimpleOp } from './operations';
import type { Store } from './store';
import type { Allocation, EntityMap, HistoryKind, Item, Location, Stock } from './types';
import { stockId } from './types';

export interface ApplyContext {
  userId: string;
  now: string;
  opId: string;
}

const same = (a: unknown, b: unknown) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
function canonical(v: unknown): unknown {
  if (v === undefined) return null;
  if (v && typeof v === 'object' && !Array.isArray(v))
    return Object.fromEntries(
      Object.entries(v)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([k, x]) => [k, canonical(x)]),
    );
  return v;
}
function mergeCheck(current: object, base: object, patch: object) {
  const c = current as Record<string, unknown>;
  const b = base as Record<string, unknown>;
  const fields: Record<string, unknown> = {};
  for (const [k, mine] of Object.entries(patch))
    if (!same(c[k], b[k]) && !same(c[k], mine)) fields[k] = { server: c[k], mine };
  if (Object.keys(fields).length) throw new DomainError('field_conflict', { fields });
}

export function pathName(l: Pick<Location, 'kind' | 'name' | 'code'>): string {
  return l.kind === 'container' ? `${l.name} (${l.code})` : l.name;
}
export async function locationPath(s: Store, id: string): Promise<string> {
  const parts: string[] = [];
  for (
    let l = await s.get('location', id), n = 0;
    l && n < 10;
    l = l.parent_id ? await s.get('location', l.parent_id) : undefined, n++
  )
    parts.unshift(pathName(l));
  return parts.join(' › ');
}

/**
 * Egy művelet helyi alkalmazása a szerver private.apply_op függvényével azonos szabályokkal.
 * Ezt futtatja az optimista felület és a függő műveletek újrajátszása is.
 */
export async function applyOperation(s: Store, op: Operation, ctx: ApplyContext): Promise<void> {
  let n = 0;
  const history = async (
    item: Item,
    kind: HistoryKind,
    detail: string | null,
    delta: number | null,
    after: number | null,
    loc?: string,
    to?: string,
  ) => {
    await s.put('history', {
      id: `local:${ctx.opId}:${n++}`,
      item_id: item.id,
      item_name: item.name,
      kind,
      detail,
      delta,
      quantity_after: after,
      location_name: loc ? await locationPath(s, loc) : null,
      to_location_name: to ? await locationPath(s, to) : null,
      actor_id: ctx.userId,
      at: ctx.now,
    });
  };
  const requireItem = async (id: string): Promise<Item> => {
    const i = await s.get('item', id);
    if (!i) throw new DomainError('item_deleted', { item_id: id });
    return i;
  };
  const requireStorage = async (id: string): Promise<Location> => {
    const l = await s.get('location', id);
    if (!l) throw new DomainError('location_deleted', { location_id: id });
    if (l.kind === 'rack') throw new DomainError('rack_not_storage');
    return l;
  };
  const requireContainer = async (id: string): Promise<Location> => {
    const l = await s.get('location', id);
    if (!l) throw new DomainError('location_deleted', { location_id: id });
    if (l.kind !== 'container') throw new DomainError('not_container');
    return l;
  };
  const stockAdd = async (item: string, loc: string, delta: number): Promise<number> => {
    await requireStorage(loc);
    const cur = await s.get('stock', stockId(item, loc));
    const next = (cur?.quantity ?? 0) + delta;
    if (next < 0)
      throw new DomainError('insufficient_stock', {
        item_id: item,
        location_id: loc,
        available: cur?.quantity ?? 0,
        requested: -delta,
      });
    if (next > 1_000_000) throw new DomainError('invalid_data');
    const row: Stock = {
      id: stockId(item, loc),
      item_id: item,
      location_id: loc,
      quantity: next,
      version: (cur?.version ?? 0) + 1,
      updated_by: ctx.userId,
      updated_at: ctx.now,
    };
    await s.put('stock', row);
    return next;
  };
  const stockPrune = async (item: string, loc: string) => {
    const rows = await s.where('stock', 'item_id', item);
    if (
      rows.some((r) => r.location_id === loc && r.quantity === 0) &&
      rows.some((r) => r.location_id !== loc)
    )
      await s.delete('stock', stockId(item, loc));
  };
  const codeTaken = async (code: string, except: string) =>
    (await s.all('location')).some(
      (l) => l.id !== except && l.code.toLowerCase() === code.trim().toLowerCase(),
    );
  const checkParent = async (id: string, parent: string) => {
    await requireStorage(parent);
    let above = 0;
    for (
      let l = await s.get('location', parent), k = 0;
      l && k < 50;
      l = l.parent_id ? await s.get('location', l.parent_id) : undefined, k++
    ) {
      if (l.id === id) throw new DomainError('location_cycle');
      if (l.kind === 'container') above++;
    }
    const depth = async (x: string): Promise<number> =>
      1 +
      Math.max(
        0,
        ...(await Promise.all((await s.where('location', 'parent_id', x)).map((c) => depth(c.id)))),
      );
    if (above + (await depth(id)) > 2) throw new DomainError('container_depth');
  };
  const removeLocation = async (id: string) => {
    const rows = await s.where('stock', 'location_id', id);
    const allocs = await s.where('allocation', 'location_id', id);
    if (
      rows.some((r) => r.quantity > 0) ||
      (await s.where('location', 'parent_id', id)).length ||
      allocs.some((a) => !a.closed_at)
    )
      throw new DomainError('location_not_empty', { location_id: id, name: await locationPath(s, id) });
    const virtual = (await s.where('location', 'kind', 'virtual'))[0];
    for (const r of rows) {
      const others = (await s.where('stock', 'item_id', r.item_id)).filter((o) => o.location_id !== id);
      if (!others.length && virtual) await stockAdd(r.item_id, virtual.id, 0);
      await s.delete('stock', r.id);
    }
    for (const a of allocs) await s.put('allocation', { ...a, location_id: null });
    await s.delete('location', id);
  };
  const saveVersioned = async <E extends 'category' | 'tag' | 'field'>(
    e: E,
    base: number,
    doc: EntityMap[E],
  ) => {
    const cur = await s.get(e, doc.id);
    if (cur && cur.version !== base)
      throw new DomainError('version_conflict', { server: cur, server_version: cur.version });
    if (!cur && base) throw new DomainError('deleted_on_server');
    if (e !== 'field') {
      const parent = (d: EntityMap[E]) => ('parent_id' in d ? d.parent_id : null);
      if (
        (await s.all(e)).some(
          (d) =>
            d.id !== doc.id &&
            d.name.toLowerCase() === doc.name.trim().toLowerCase() &&
            parent(d) === parent(doc),
        )
      )
        throw new DomainError('name_taken');
    }
    await s.put(e, { ...doc, name: doc.name.trim(), version: (cur?.version ?? 0) + 1 });
  };

  const saveLayout = async (p: OpPayload<'layout.save'>) => {
    const g = (await s.all('garage'))[0];
    if (!g) throw new DomainError('not_found');
    if (g.layout_version !== p.base_layout_version)
      throw new DomainError('layout_conflict', { server_version: g.layout_version });
    const problem = validateLayout(p)[0];
    if (problem) throw new DomainError(problem.code, { ids: problem.ids });
    const keep = new Set(p.objects.flatMap((o) => [o.id, ...o.shelves.map((x) => x.id)]));
    const locations = await s.all('location');
    for (const l of locations) if (l.kind === 'shelf' && !keep.has(l.id)) await removeLocation(l.id);
    for (const o of await s.all('layout'))
      if (!keep.has(o.id)) {
        if (o.kind !== 'door') await removeLocation(o.id);
        await s.delete('layout', o.id);
      }
    const codes = new Set(
      locations
        .filter((l) => l.kind === 'container' || l.kind === 'virtual')
        .map((l) => l.code.toLowerCase()),
    );
    const blank = { is_demo: false, container_type: null, color: null, icon: null, note: null };
    for (const o of p.objects) {
      for (const c of [o, ...o.shelves])
        if (o.kind !== 'door' && codes.has(c.code.toLowerCase())) throw new DomainError('invalid_data');
      const { shelves, code, ...rest } = o;
      if (o.kind !== 'door') {
        const old = await s.get('location', o.id);
        await s.put('location', {
          ...blank,
          id: o.id,
          parent_id: null,
          kind: o.kind,
          code: code.trim(),
          name: o.name.trim(),
          level: null,
          height_mm: null,
          version: (old?.version ?? 0) + 1,
        });
      }
      await s.put('layout', { ...rest, name: o.name.trim(), location_id: o.kind === 'door' ? null : o.id });
      for (const x of o.kind === 'rack' ? shelves : []) {
        const old = await s.get('location', x.id);
        await s.put('location', {
          ...blank,
          id: x.id,
          parent_id: o.id,
          kind: 'shelf',
          code: x.code.trim(),
          name: x.name.trim(),
          level: x.level,
          height_mm: x.height_mm,
          version: (old?.version ?? 0) + 1,
        });
      }
    }
    await s.put('garage', {
      ...g,
      name: p.room.name.trim() || g.name,
      layout_version: g.layout_version + 1,
      room_width_mm: p.room.width_mm,
      room_length_mm: p.room.length_mm,
      room_height_mm: p.room.height_mm,
      wall_color: p.room.wall_color,
      floor_material: p.room.floor_material,
    });
  };
  const openTake = async (id: string) => {
    const t = await s.get('stocktake', id);
    if (!t || t.status !== 'open') throw new DomainError('stocktake_closed');
    return t;
  };
  const addLine = async (l: Omit<OpPayload<'stocktake.line'>, 'stocktake_id'>, take: string) => {
    const item = await requireItem(l.item_id);
    await requireStorage(l.location_id);
    await s.put('stocktake_line', {
      id: l.id,
      stocktake_id: take,
      item_id: l.item_id,
      item_name: item.name,
      location_id: l.location_id,
      location_name: await locationPath(s, l.location_id),
      expected: l.expected,
      counted: l.counted ?? null,
      version: 1,
    });
  };
  const finishTake = async (p: OpPayload<'stocktake.finish'>) => {
    const take = await openTake(p.id);
    const lines = await s.where('stocktake_line', 'stocktake_id', p.id);
    const bad: unknown[] = [];
    const todo: { line: (typeof lines)[number]; cur: number }[] = [];
    for (const l of lines) {
      if (l.counted === null) continue;
      const alive = (await s.get('item', l.item_id)) && (await s.get('location', l.location_id));
      const cur = (await s.get('stock', stockId(l.item_id, l.location_id)))?.quantity ?? 0;
      if (!alive || cur !== (p.overrides?.[l.id] ?? l.expected))
        bad.push({
          line_id: l.id,
          item_name: l.item_name,
          location_name: l.location_name,
          expected: l.expected,
          counted: l.counted,
          server: alive ? cur : null,
        });
      else todo.push({ line: l, cur });
    }
    if (bad.length) throw new DomainError('stocktake_conflict', { lines: bad });
    const sum = { matching: 0, corrected: 0, surplus: 0, shortage: 0, uncounted: lines.length - todo.length };
    for (const { line, cur } of todo) {
      const diff = line.counted! - cur;
      if (!diff) {
        sum.matching++;
        continue;
      }
      sum.corrected++;
      if (diff > 0) sum.surplus += diff;
      else sum.shortage -= diff;
      await stockAdd(line.item_id, line.location_id, diff);
      await history(
        await requireItem(line.item_id),
        'stocktake',
        take.name,
        diff,
        line.counted,
        line.location_id,
      );
    }
    await s.put('stocktake', {
      ...take,
      status: 'finished',
      finished_at: ctx.now,
      summary: sum,
      version: take.version + 1,
    });
  };

  const run = async (o: SimpleOp): Promise<void> => {
    switch (o.type) {
      case 'item.create': {
        const { stock, tag_ids, ...p } = o.payload;
        if (await s.get('item', p.id)) throw new DomainError('invalid_data');
        if (p.category_id && !(await s.get('category', p.category_id))) throw new DomainError('invalid_data');
        const item: Item = {
          ...p,
          name: p.name.trim(),
          is_demo: p.is_demo ?? false,
          custom: cleanCustom(p.custom),
          tag_ids: [...tag_ids].sort(),
          archived_at: null,
          created_by: ctx.userId,
          created_at: ctx.now,
          updated_at: ctx.now,
          version: 1,
        };
        await s.put('item', item);
        for (const x of stock)
          await history(
            item,
            'created',
            null,
            x.quantity,
            await stockAdd(p.id, x.location_id, x.quantity),
            x.location_id,
          );
        return;
      }
      case 'item.update': {
        const i = await requireItem(o.payload.id);
        mergeCheck(i, o.payload.base, o.payload.patch);
        const next = { ...i, ...o.payload.patch, version: i.version + 1, updated_at: ctx.now };
        if (next.category_id && !(await s.get('category', next.category_id)))
          throw new DomainError('invalid_data');
        await s.put('item', { ...next, name: next.name.trim(), custom: cleanCustom(next.custom) });
        return;
      }
      case 'item.tags': {
        const i = await requireItem(o.payload.id);
        const tags = new Set(i.tag_ids.filter((x) => !o.payload.remove.includes(x)));
        for (const x of o.payload.add) {
          if (!(await s.get('tag', x))) throw new DomainError('invalid_data');
          tags.add(x);
        }
        await s.put('item', { ...i, tag_ids: [...tags].sort(), version: i.version + 1, updated_at: ctx.now });
        return;
      }
      case 'item.archive': {
        const i = await requireItem(o.payload.id);
        if ((i.archived_at !== null) === o.payload.archived) return;
        await s.put('item', {
          ...i,
          archived_at: o.payload.archived ? ctx.now : null,
          version: i.version + 1,
          updated_at: ctx.now,
        });
        await history(i, o.payload.archived ? 'archived' : 'restored', null, null, null);
        return;
      }
      case 'item.delete': {
        if (!(await s.get('item', o.payload.id))) return;
        const allocs = await s.where('allocation', 'item_id', o.payload.id);
        if (allocs.some((a) => a.kind === 'loan' && !a.closed_at)) throw new DomainError('active_loan');
        await cascadeDelete(s, 'item', o.payload.id);
        return;
      }
      case 'history.clear':
        await requireItem(o.payload.item_id);
        for (const h of await s.where('history', 'item_id', o.payload.item_id))
          await s.delete('history', h.id);
        return;
      case 'stock.adjust': {
        const p = o.payload;
        const i = await requireItem(p.item_id);
        await history(
          i,
          'adjusted',
          null,
          p.delta,
          await stockAdd(p.item_id, p.location_id, p.delta),
          p.location_id,
        );
        return;
      }
      case 'stock.correct': {
        const p = o.payload;
        const i = await requireItem(p.item_id);
        await requireStorage(p.location_id);
        const cur = (await s.get('stock', stockId(p.item_id, p.location_id)))?.quantity ?? 0;
        if (cur !== p.expected)
          throw new DomainError('quantity_conflict', {
            server: cur,
            mine: p.quantity,
            item_id: p.item_id,
            location_id: p.location_id,
          });
        await stockAdd(p.item_id, p.location_id, p.quantity - cur);
        await history(i, 'corrected', p.reason, p.quantity - cur, p.quantity, p.location_id);
        return;
      }
      case 'stock.move': {
        const p = o.payload;
        const i = await requireItem(p.item_id);
        if (p.from === p.to) throw new DomainError('same_location');
        await stockAdd(p.item_id, p.from, -p.quantity);
        const after = await stockAdd(p.item_id, p.to, p.quantity);
        await stockPrune(p.item_id, p.from);
        await history(i, 'moved', null, p.quantity, after, p.from, p.to);
        return;
      }
      case 'allocation.create': {
        const p = o.payload;
        const i = await requireItem(p.item_id);
        if ((p.kind === 'loan' && !p.person.trim()) || (p.due_date && p.due_date < p.start_date))
          throw new DomainError('invalid_data');
        const after = await stockAdd(p.item_id, p.location_id, -p.quantity);
        const a: Allocation = {
          ...p,
          person: p.person.trim(),
          location_name: await locationPath(s, p.location_id),
          original_quantity: p.quantity,
          closed_at: null,
          created_by: ctx.userId,
          version: 1,
        };
        await s.put('allocation', a);
        await history(i, 'allocated', p.kind, -p.quantity, after, p.location_id);
        return;
      }
      case 'allocation.update': {
        const a = await s.get('allocation', o.payload.id);
        if (!a || a.closed_at) throw new DomainError('allocation_closed');
        mergeCheck(a, o.payload.base, o.payload.patch);
        const next = { ...a, ...o.payload.patch, version: a.version + 1 };
        if (
          (next.kind === 'loan' && !next.person.trim()) ||
          (next.due_date && next.due_date < next.start_date)
        )
          throw new DomainError('invalid_data');
        await s.put('allocation', { ...next, person: next.person.trim() });
        return;
      }
      case 'allocation.return': {
        const p = o.payload;
        const a = await s.get('allocation', p.id);
        if (!a || a.closed_at) throw new DomainError('allocation_closed');
        if (p.quantity > a.quantity)
          throw new DomainError('return_too_many', { available: a.quantity, requested: p.quantity });
        const left = a.quantity - p.quantity;
        await s.put('allocation', {
          ...a,
          quantity: left,
          closed_at: left ? null : ctx.now,
          version: a.version + 1,
        });
        await history(
          await requireItem(a.item_id),
          'returned',
          a.kind,
          p.quantity,
          await stockAdd(a.item_id, p.to, p.quantity),
          p.to,
        );
        return;
      }
      case 'container.create': {
        const p = o.payload;
        if (await s.get('location', p.id)) throw new DomainError('invalid_data');
        await checkParent(p.id, p.parent_id);
        let code = p.code.trim();
        if (await codeTaken(code, p.id)) {
          if (!p.auto_code) throw new DomainError('code_taken', { code });
          code = nextCode((await s.all('location')).map((l) => l.code));
        }
        const { auto_code: _auto, ...rest } = p;
        await s.put('location', {
          ...rest,
          code,
          name: p.name.trim(),
          kind: 'container',
          is_demo: p.is_demo ?? false,
          level: null,
          height_mm: null,
          version: 1,
        });
        return;
      }
      case 'container.update': {
        const l = await requireContainer(o.payload.id);
        mergeCheck(l, o.payload.base, o.payload.patch);
        const next = { ...l, ...o.payload.patch, version: l.version + 1 };
        if (await codeTaken(next.code, l.id)) throw new DomainError('code_taken', { code: next.code });
        await s.put('location', { ...next, name: next.name.trim(), code: next.code.trim() });
        return;
      }
      case 'container.move': {
        const p = o.payload;
        const l = await requireContainer(p.id);
        if (l.parent_id !== p.base_parent && l.parent_id !== p.to)
          throw new DomainError('container_moved', {
            server: await locationPath(s, l.parent_id!),
            server_parent: l.parent_id,
            mine: await locationPath(s, p.to),
          });
        await checkParent(p.id, p.to);
        await s.put('location', { ...l, parent_id: p.to, version: l.version + 1 });
        return;
      }
      case 'container.delete':
        if (!(await s.get('location', o.payload.id))) return;
        await requireContainer(o.payload.id);
        return removeLocation(o.payload.id);
      case 'layout.save':
        return saveLayout(o.payload);
      case 'category.save': {
        const { base_version, ...p } = o.payload;
        if (p.parent_id) {
          const parent = await s.get('category', p.parent_id);
          if (!parent) throw new DomainError('invalid_data');
          if (
            parent.parent_id ||
            p.parent_id === p.id ||
            (await s.where('category', 'parent_id', p.id)).length
          )
            throw new DomainError('category_depth');
        }
        return saveVersioned('category', base_version, { ...p, version: 0 });
      }
      case 'category.reorder':
        for (const [i, id] of o.payload.ids.entries()) {
          const c = await s.get('category', id);
          if (c && c.position !== i + 1)
            await s.put('category', { ...c, position: i + 1, version: c.version + 1 });
        }
        return;
      case 'category.delete': {
        const { id, reassign_to } = o.payload;
        if (!(await s.get('category', id))) return;
        if (reassign_to === id || (reassign_to && !(await s.get('category', reassign_to))))
          throw new DomainError('invalid_reassign');
        for (const i of await s.where('item', 'category_id', id))
          await s.put('item', { ...i, category_id: reassign_to, version: i.version + 1 });
        for (const c of await s.where('category', 'parent_id', id))
          await s.put('category', { ...c, parent_id: null, version: c.version + 1 });
        for (const f of await s.where('field', 'category_id', id))
          await run({ type: 'field.delete', payload: { id: f.id } });
        await s.delete('category', id);
        return;
      }
      case 'tag.save': {
        const { base_version, ...p } = o.payload;
        return saveVersioned('tag', base_version, { ...p, version: 0 });
      }
      case 'tag.delete':
        for (const i of await s.where('item', 'tag_ids', o.payload.id))
          await s.put('item', { ...i, tag_ids: i.tag_ids.filter((x) => x !== o.payload.id) });
        await s.delete('tag', o.payload.id);
        return;
      case 'field.save': {
        const { base_version, ...p } = o.payload;
        return saveVersioned('field', base_version, { ...p, version: 0 });
      }
      case 'field.delete':
        for (const i of await s.all('item'))
          if (o.payload.id in i.custom)
            await s.put('item', {
              ...i,
              custom: Object.fromEntries(Object.entries(i.custom).filter(([k]) => k !== o.payload.id)),
            });
        await s.delete('field', o.payload.id);
        return;
      case 'stocktake.start': {
        const { lines, ...p } = o.payload;
        await s.put('stocktake', {
          ...p,
          status: 'open',
          started_by: ctx.userId,
          started_at: ctx.now,
          finished_at: null,
          summary: null,
          version: 1,
        });
        for (const l of lines) await addLine(l, p.id);
        return;
      }
      case 'stocktake.line':
        await openTake(o.payload.stocktake_id);
        return addLine(o.payload, o.payload.stocktake_id);
      case 'stocktake.count': {
        const l = await s.get('stocktake_line', o.payload.id);
        if (!l) throw new DomainError('stocktake_closed');
        await openTake(l.stocktake_id);
        await s.put('stocktake_line', { ...l, counted: o.payload.counted, version: l.version + 1 });
        return;
      }
      case 'stocktake.finish':
        return finishTake(o.payload);
      case 'stocktake.cancel': {
        const t = await openTake(o.payload.id);
        await s.put('stocktake', { ...t, status: 'cancelled', finished_at: ctx.now, version: t.version + 1 });
        return;
      }
      case 'favorite.set':
        if (!o.payload.on) return s.delete('favorite', o.payload.item_id);
        await requireItem(o.payload.item_id);
        return s.put('favorite', { id: o.payload.item_id });
      case 'prefs.set': {
        const merged = { ...((await s.get('prefs', 'me')) ?? {}), ...o.payload.patch, id: 'me' as const };
        await s.put(
          'prefs',
          Object.fromEntries(
            Object.entries(merged).filter(([, v]) => v !== null && v !== undefined),
          ) as unknown as EntityMap['prefs'],
        );
        return;
      }
    }
  };
  if (op.type === 'batch') for (const o of op.payload.ops) await run(o);
  else await run(op);
}

function cleanCustom(c: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(c)
      .map(([k, v]) => [k, v.trim()] as const)
      .filter(([, v]) => v),
  );
}
export function nextCode(codes: Iterable<string>, prefix = 'D'): string {
  let max = 0;
  for (const c of codes) {
    const m = new RegExp(`^${prefix}(\\d{1,6})$`, 'i').exec(c);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}${String(max + 1).padStart(3, '0')}`;
}
/** Törlésnél a függő helyi sorok is eltűnnek (a szerver csak a fő rekord törlési jelzőjét küldi). */
export async function cascadeDelete(s: Store, e: keyof EntityMap, id: string): Promise<void> {
  if (e === 'item') {
    for (const x of ['stock', 'allocation', 'history'] as const)
      for (const r of await s.where(x, 'item_id', id)) await s.delete(x, r.id);
    await s.delete('favorite', id);
  }
  await s.delete(e, id);
}
