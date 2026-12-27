import { describe, expect, it } from 'vitest';
import { dependsOn, parseOperation, type Operation } from '@/domain/operations';
import { cascadeDelete, locationPath, nextCode } from '@/domain/reducer';
import { boxOp, id, itemOp, world } from '../helpers/world';

type W = Awaited<ReturnType<typeof world>>;
const bad = async (w: W, op: Operation, code: string) => expect(w.run(op)).rejects.toMatchObject({ code });

describe('reducer: készlet', () => {
  it('létrehozás, delta, korrekció, mozgatás, nulla megőrzése', async () => {
    const w = await world();
    const i = itemOp(' Csavar ', w.loc('B1-P1'), 5, { custom: { [id()]: '  ' } });
    await w.run(i);
    const it = i.payload.id;
    expect(await w.s.get('item', it)).toMatchObject({ name: 'Csavar', custom: {}, version: 1 });
    await bad(w, i, 'invalid_data');
    await bad(w, itemOp('X', w.loc('B1-P1'), 1, { category_id: id() }), 'invalid_data');
    await bad(w, itemOp('X', w.loc('B1')), 'rack_not_storage');
    await bad(w, itemOp('X', id()), 'location_deleted');
    const at = { item_id: it, location_id: w.loc('B1-P1') };
    await w.run({ type: 'stock.adjust', payload: { ...at, delta: -5 } });
    expect(await w.qty(it, 'B1-P1')).toBe(0);
    await bad(w, { type: 'stock.adjust', payload: { ...at, delta: -1 } }, 'insufficient_stock');
    await bad(w, { type: 'stock.adjust', payload: { ...at, delta: 1_000_000 + 1 } }, 'invalid_data');
    await bad(
      w,
      { type: 'stock.adjust', payload: { item_id: id(), location_id: at.location_id, delta: 1 } },
      'item_deleted',
    );
    await bad(
      w,
      { type: 'stock.correct', payload: { ...at, expected: 3, quantity: 4, reason: null } },
      'quantity_conflict',
    );
    await w.run({ type: 'stock.correct', payload: { ...at, expected: 0, quantity: 4, reason: 'számolás' } });
    await bad(
      w,
      { type: 'stock.move', payload: { item_id: it, from: at.location_id, to: at.location_id, quantity: 1 } },
      'same_location',
    );
    await w.run({
      type: 'stock.move',
      payload: { item_id: it, from: at.location_id, to: w.loc('J1-P1'), quantity: 4 },
    });
    expect([await w.qty(it, 'B1-P1'), await w.qty(it, 'J1-P1')]).toEqual([undefined, 4]);
    expect((await w.s.where('history', 'item_id', it)).map((h) => h.kind)).toEqual([
      'created',
      'adjusted',
      'corrected',
      'moved',
    ]);
    await w.run({ type: 'history.clear', payload: { item_id: it } });
    expect(await w.s.where('history', 'item_id', it)).toEqual([]);
  });
  it('mezőütközés és azonos végeredmény', async () => {
    const w = await world();
    const i = itemOp('A', w.loc('B1-P1'));
    await w.run(i);
    const up = (base: object, patch: object): Operation => ({
      type: 'item.update',
      payload: { id: i.payload.id, base, patch },
    });
    await w.run(up({ name: 'A' }, { name: 'B' }));
    await bad(w, up({ name: 'A' }, { name: 'C' }), 'field_conflict');
    await w.run(up({ name: 'A' }, { name: 'B' }));
    await bad(w, up({ category_id: null }, { category_id: id() }), 'invalid_data');
    await w.run({ type: 'item.archive', payload: { id: i.payload.id, archived: true } });
    await w.run({ type: 'item.archive', payload: { id: i.payload.id, archived: true } });
    await w.run({ type: 'item.archive', payload: { id: i.payload.id, archived: false } });
    expect((await w.s.where('history', 'item_id', i.payload.id)).map((h) => h.kind)).toEqual([
      'created',
      'archived',
      'restored',
    ]);
  });
});
describe('reducer: kiadás', () => {
  it('levonás, módosítás, visszavétel, törlésblokkolás', async () => {
    const w = await world();
    const i = itemOp('Létra', w.loc('B1-P1'), 3);
    await w.run(i);
    const a = {
      id: id(),
      item_id: i.payload.id,
      location_id: w.loc('B1-P1'),
      kind: 'loan' as const,
      quantity: 2,
      person: 'Béla',
      note: '',
      start_date: '2026-01-10',
      due_date: null,
    };
    await bad(w, { type: 'allocation.create', payload: { ...a, person: ' ' } }, 'invalid_data');
    await bad(w, { type: 'allocation.create', payload: { ...a, due_date: '2026-01-01' } }, 'invalid_data');
    await w.run({ type: 'allocation.create', payload: a });
    expect(await w.qty(i.payload.id, 'B1-P1')).toBe(1);
    await bad(w, { type: 'item.delete', payload: { id: i.payload.id } }, 'active_loan');
    await bad(
      w,
      { type: 'allocation.update', payload: { id: a.id, base: { person: 'Béla' }, patch: { person: '' } } },
      'invalid_data',
    );
    await bad(
      w,
      { type: 'allocation.update', payload: { id: a.id, base: { person: 'Más' }, patch: { person: 'X' } } },
      'field_conflict',
    );
    await w
      .run({
        type: 'allocation.update',
        payload: { id: a.id, base: { kind: 'loan' }, patch: { kind: 'missing', person: '' } },
      })
      .catch(() => {});
    await bad(
      w,
      { type: 'allocation.return', payload: { id: a.id, quantity: 3, to: a.location_id } },
      'return_too_many',
    );
    await w.run({ type: 'allocation.return', payload: { id: a.id, quantity: 1, to: w.loc('J1-P1') } });
    await w.run({ type: 'allocation.return', payload: { id: a.id, quantity: 1, to: w.loc('J1-P1') } });
    await bad(
      w,
      { type: 'allocation.return', payload: { id: a.id, quantity: 1, to: a.location_id } },
      'allocation_closed',
    );
    await bad(
      w,
      { type: 'allocation.update', payload: { id: a.id, base: {}, patch: { note: 'x' } } },
      'allocation_closed',
    );
    await w.run({ type: 'favorite.set', payload: { item_id: i.payload.id, on: true } });
    await w.run({ type: 'item.delete', payload: { id: i.payload.id } });
    await w.run({ type: 'item.delete', payload: { id: i.payload.id } });
    for (const e of ['item', 'stock', 'allocation', 'history', 'favorite'] as const)
      expect(await w.s.all(e)).toEqual([]);
  });
});
describe('reducer: dobozok és alaprajz', () => {
  it('mélység, ciklus, kód, foglalt törlés, nullás sor átmentése', async () => {
    const w = await world();
    const p = w.loc('B1-P1');
    const [a, b, c] = [boxOp(p, 'D001'), boxOp(p, 'D002'), boxOp(p, 'D003')];
    for (const x of [a, b, c]) await w.run(x);
    const mv = (x: typeof a, to: string, base_parent = p): Operation => ({
      type: 'container.move',
      payload: { id: x.payload.id, base_parent, to },
    });
    await w.run(mv(b, a.payload.id));
    await bad(w, mv(c, b.payload.id), 'container_depth');
    await bad(w, mv(a, b.payload.id), 'location_cycle');
    await bad(w, mv(b, w.loc('J1-P1')), 'container_moved');
    await bad(
      w,
      { type: 'container.move', payload: { id: p, base_parent: p, to: a.payload.id } },
      'not_container',
    );
    await bad(w, mv({ ...c, payload: { ...c.payload, id: id() } }, p), 'location_deleted');
    await bad(w, boxOp(p, 'd001'), 'code_taken');
    await bad(w, a, 'invalid_data');
    await w.run(boxOp(p, 'D001', { auto_code: true }));
    expect((await w.s.all('location')).some((l) => l.code === 'D004')).toBe(true);
    await bad(
      w,
      {
        type: 'container.update',
        payload: { id: c.payload.id, base: { code: 'D003' }, patch: { code: 'D001' } },
      },
      'code_taken',
    );
    await w.run({
      type: 'container.update',
      payload: { id: c.payload.id, base: { name: 'Doboz D003' }, patch: { name: ' Új ' } },
    });
    const i = itemOp('Benne', c.payload.id, 1);
    await w.run(i);
    expect(await locationPath(w.s, c.payload.id)).toBe('Bal 1 › 1. polc › Új (D003)');
    await bad(w, { type: 'container.delete', payload: { id: c.payload.id } }, 'location_not_empty');
    const al = id();
    await w.run({
      type: 'allocation.create',
      payload: {
        id: al,
        item_id: i.payload.id,
        location_id: c.payload.id,
        kind: 'in_use',
        quantity: 1,
        person: '',
        note: '',
        start_date: '2026-01-01',
        due_date: null,
      },
    });
    await bad(w, { type: 'container.delete', payload: { id: c.payload.id } }, 'location_not_empty');
    await w.run({ type: 'allocation.return', payload: { id: al, quantity: 1, to: p } });
    await w.run({ type: 'stock.adjust', payload: { item_id: i.payload.id, location_id: p, delta: -1 } });
    await w.run({ type: 'container.delete', payload: { id: c.payload.id } });
    await w.run({ type: 'container.delete', payload: { id: c.payload.id } });
    expect(await w.s.get('allocation', al)).toMatchObject({ location_id: null });
    const only = boxOp(p, 'D9');
    await w.run(only);
    const z = itemOp('Nullás', only.payload.id, 0);
    await w.run(z);
    await w.run({ type: 'container.delete', payload: { id: only.payload.id } });
    expect(await w.qty(z.payload.id, 'VAR')).toBe(0);
  });
  it('alaprajz mentése: verzió, hibák, törlés, kódütközés dobozzal', async () => {
    const w = await world();
    const t = w.template;
    const save = (l: object, v = 2): Operation => ({
      type: 'layout.save',
      payload: { ...t, ...l, base_layout_version: v },
    });
    await bad(w, save({}, 1), 'layout_conflict');
    await bad(
      w,
      save({ objects: t.objects.map((o, i) => (i === 1 ? { ...o, y_mm: 1500 } : o)) }),
      'layout_overlap',
    );
    await w.run(boxOp(w.loc('J4-P1'), 'X1'));
    await bad(w, save({ objects: t.objects.slice(0, 7) }), 'location_not_empty');
    await bad(
      w,
      save({ objects: t.objects.map((o, i) => (i === 1 ? { ...o, code: 'x1' } : o)) }),
      'invalid_data',
    );
    await w.run(
      save({
        objects: t.objects
          .slice(1)
          .map((o) => (o.code === 'B1' ? { ...o, shelves: o.shelves.slice(0, 3) } : o)),
      }),
    );
    expect((await w.s.all('garage'))[0]).toMatchObject({ layout_version: 3 });
    expect((await w.s.all('layout')).some((o) => o.kind === 'door')).toBe(false);
    expect((await w.s.where('location', 'parent_id', w.loc('B1'))).length).toBe(3);
    await w.s.delete('garage', (await w.s.all('garage'))[0]!.id);
    await bad(w, save({}, 3), 'not_found');
  });
});
describe('reducer: besorolás, leltár, személyes', () => {
  it('kategória, címke, mező', async () => {
    const w = await world();
    const [a, b] = w.cats as [(typeof w.cats)[number], (typeof w.cats)[number]];
    const cat = (p: object): Operation => ({
      type: 'category.save',
      payload: {
        id: id(),
        base_version: 0,
        parent_id: null,
        name: 'Új',
        icon: 'tag',
        color: '#111111',
        position: 9,
        ...p,
      },
    });
    const sub = id();
    await w.run(cat({ id: sub, parent_id: a.id }));
    await bad(w, cat({ parent_id: sub }), 'category_depth');
    await bad(w, cat({ parent_id: id() }), 'invalid_data');
    await bad(w, cat({ id: a.id, base_version: 1, parent_id: b.id, name: a.name }), 'category_depth');
    await bad(w, cat({ name: 'kábelek' }), 'name_taken');
    await bad(w, cat({ id: a.id, name: 'Más', base_version: 5 }), 'version_conflict');
    await bad(w, cat({ name: 'Más', base_version: 5 }), 'deleted_on_server');
    const [f, t] = [id(), id()];
    await w.run({
      type: 'field.save',
      payload: { id: f, base_version: 0, category_id: a.id, name: 'Méret', position: 1 },
    });
    await w.run({ type: 'tag.save', payload: { id: t, base_version: 0, name: 'kék', color: '#0000FF' } });
    const i = itemOp('K', w.loc('B1-P1'), 1, { category_id: a.id, custom: { [f]: '10' } });
    await w.run(i);
    await w.run({ type: 'item.tags', payload: { id: i.payload.id, add: [t], remove: [] } });
    await bad(
      w,
      { type: 'item.tags', payload: { id: i.payload.id, add: [id()], remove: [] } },
      'invalid_data',
    );
    await w.run({ type: 'category.reorder', payload: { ids: [b.id, a.id, id()] } });
    expect((await w.s.get('category', b.id))!.position).toBe(1);
    await bad(w, { type: 'category.delete', payload: { id: a.id, reassign_to: a.id } }, 'invalid_reassign');
    await w.run({ type: 'category.delete', payload: { id: a.id, reassign_to: b.id } });
    await w.run({ type: 'category.delete', payload: { id: a.id, reassign_to: null } });
    await w.run({ type: 'tag.delete', payload: { id: t } });
    expect(await w.s.get('item', i.payload.id)).toMatchObject({ category_id: b.id, custom: {}, tag_ids: [] });
    expect(await w.s.get('category', sub)).toMatchObject({ parent_id: null });
  });
  it('leltár ütközés, felülbírálás, megszakítás', async () => {
    const w = await world();
    const i = itemOp('L', w.loc('B1-P1'), 5);
    await w.run(i);
    const [take, line, extra] = [id(), id(), id()];
    const l = { item_id: i.payload.id, location_id: w.loc('B1-P1'), expected: 5 };
    await w.run({
      type: 'stocktake.start',
      payload: { id: take, name: 'T', scope_location_ids: [l.location_id], lines: [{ ...l, id: line }] },
    });
    await w.run({
      type: 'stocktake.line',
      payload: { ...l, id: extra, stocktake_id: take, location_id: w.loc('J1-P1'), expected: 0, counted: 2 },
    });
    await w.run({ type: 'stocktake.count', payload: { id: line, counted: 5 } });
    await w.run({
      type: 'stock.adjust',
      payload: { item_id: i.payload.id, location_id: l.location_id, delta: 1 },
    });
    await bad(w, { type: 'stocktake.finish', payload: { id: take } }, 'stocktake_conflict');
    await w.run({ type: 'stocktake.finish', payload: { id: take, overrides: { [line]: 6 } } });
    expect((await w.s.get('stocktake', take))!.summary).toEqual({
      matching: 0,
      corrected: 2,
      surplus: 2,
      shortage: 1,
      uncounted: 0,
    });
    await bad(w, { type: 'stocktake.count', payload: { id: line, counted: 1 } }, 'stocktake_closed');
    await bad(w, { type: 'stocktake.count', payload: { id: id(), counted: 1 } }, 'stocktake_closed');
    const second = id();
    await w.run({
      type: 'stocktake.start',
      payload: {
        id: second,
        name: 'M',
        scope_location_ids: [l.location_id],
        lines: [{ ...l, id: id(), counted: null }],
      },
    });
    await w.run({ type: 'stocktake.cancel', payload: { id: second } });
    await bad(w, { type: 'stocktake.cancel', payload: { id: second } }, 'stocktake_closed');
    await w.run({ type: 'prefs.set', payload: { patch: { theme: 'dark', palette: 'steel' } } });
    await w.run({ type: 'prefs.set', payload: { patch: { theme: null } } });
    expect(await w.s.get('prefs', 'me')).toEqual({ id: 'me', palette: 'steel' });
    await w.run({ type: 'favorite.set', payload: { item_id: i.payload.id, on: false } });
    await bad(w, { type: 'favorite.set', payload: { item_id: id(), on: true } }, 'item_deleted');
  });
  it('batch atomi, kódgenerálás, kaszkád', async () => {
    const w = await world();
    const i = itemOp('A', w.loc('B1-P1'), 1);
    await bad(
      w,
      {
        type: 'batch',
        payload: {
          label: '',
          ops: [
            i,
            {
              type: 'stock.adjust',
              payload: { item_id: i.payload.id, location_id: w.loc('B1-P1'), delta: -9 },
            },
          ],
        },
      },
      'insufficient_stock',
    );
    expect(await w.s.all('item')).toEqual([]);
    expect(nextCode(['D001', 'd012', 'B1', 'D1234567'])).toBe('D013');
    await cascadeDelete(w.s, 'tag', 'nincs');
  });
});
describe('műveletséma és függőségek', () => {
  it('érvénytelen bemenetet nem enged át', () => {
    const u = id();
    expect(() =>
      parseOperation({ type: 'stock.adjust', payload: { item_id: u, location_id: u, delta: 0 } }),
    ).toThrow();
    expect(() =>
      parseOperation({ type: 'stock.adjust', payload: { item_id: u, location_id: u, delta: 1.5 } }),
    ).toThrow();
    expect(() =>
      parseOperation({
        type: 'stock.correct',
        payload: { item_id: 'x', location_id: u, expected: 0, quantity: 1, reason: null },
      }),
    ).toThrow();
    expect(() =>
      parseOperation({ type: 'item.create', payload: { ...itemOp('A', u).payload, stock: [] } }),
    ).toThrow();
    expect(() => parseOperation({ type: 'batch', payload: { label: '', ops: [] } })).toThrow('batch_size');
    expect(parseOperation({ type: 'batch', payload: { label: 'x', ops: [itemOp(' A ', u)] } })).toMatchObject(
      { payload: { ops: [{ payload: { name: 'A' } }] } },
    );
  });
  it('csak az érintett műveletek függnek egymástól', () => {
    const [i, a, b, c, tag, al, take, line, f] = Array.from({ length: 9 }, id) as string[];
    const create = itemOp('A', a!, 1, { id: i, category_id: c, tag_ids: [tag] });
    const adj: Operation = { type: 'stock.adjust', payload: { item_id: i!, location_id: a!, delta: 1 } };
    const rename: Operation = { type: 'item.update', payload: { id: i!, base: {}, patch: { name: 'B' } } };
    const yes: [Operation, Operation][] = [
      [adj, create],
      [rename, create],
      [adj, adj],
      [create, boxOp(b!, 'D1', { id: a })],
      [
        create,
        {
          type: 'category.save',
          payload: {
            id: c!,
            base_version: 0,
            parent_id: b!,
            name: 'x',
            icon: 'x',
            color: '#000000',
            position: 1,
          },
        },
      ],
      [create, { type: 'tag.save', payload: { id: tag!, base_version: 0, name: 'x', color: '#000000' } }],
      [{ type: 'item.tags', payload: { id: i!, add: [tag!], remove: [] } }, create],
      [{ type: 'stock.move', payload: { item_id: i!, from: a!, to: b!, quantity: 1 } }, adj],
      [{ type: 'item.delete', payload: { id: i! } }, create],
      [{ type: 'item.archive', payload: { id: i!, archived: true } }, create],
      [
        { type: 'allocation.return', payload: { id: al!, quantity: 1, to: a! } },
        {
          type: 'allocation.create',
          payload: {
            id: al!,
            item_id: i!,
            location_id: a!,
            kind: 'loan',
            quantity: 1,
            person: 'x',
            note: '',
            start_date: '2026-01-01',
            due_date: null,
          },
        },
      ],
      [
        { type: 'allocation.update', payload: { id: al!, base: {}, patch: {} } },
        { type: 'allocation.return', payload: { id: al!, quantity: 1, to: a! } },
      ],
      [{ type: 'container.move', payload: { id: a!, base_parent: b!, to: c! } }, boxOp(b!, 'D1', { id: a })],
      [
        { type: 'container.update', payload: { id: a!, base: {}, patch: { name: 'x' } } },
        boxOp(b!, 'D1', { id: a }),
      ],
      [{ type: 'container.delete', payload: { id: a! } }, boxOp(b!, 'D1', { id: a })],
      [
        { type: 'stocktake.count', payload: { id: line!, counted: 1 } },
        {
          type: 'stocktake.start',
          payload: {
            id: take!,
            name: 'x',
            scope_location_ids: [a!],
            lines: [{ id: line!, item_id: i!, location_id: a!, expected: 1 }],
          },
        },
      ],
      [
        { type: 'stocktake.finish', payload: { id: take! } },
        { type: 'stocktake.start', payload: { id: take!, name: 'x', scope_location_ids: [a!], lines: [] } },
      ],
      [
        {
          type: 'stocktake.line',
          payload: { id: line!, stocktake_id: take!, item_id: i!, location_id: a!, expected: 0 },
        },
        create,
      ],
      [
        { type: 'field.delete', payload: { id: f! } },
        {
          type: 'field.save',
          payload: { id: f!, base_version: 0, category_id: null, name: 'x', position: 1 },
        },
      ],
      [
        { type: 'category.delete', payload: { id: b!, reassign_to: c! } },
        { type: 'category.delete', payload: { id: c!, reassign_to: null } },
      ],
      [
        { type: 'category.reorder', payload: { ids: [c!] } },
        { type: 'category.delete', payload: { id: c!, reassign_to: null } },
      ],
      [{ type: 'favorite.set', payload: { item_id: i!, on: true } }, create],
      [{ type: 'history.clear', payload: { item_id: i! } }, create],
      [{ type: 'batch', payload: { label: '', ops: [{ ...rename }] } }, create],
      [
        { type: 'item.update', payload: { id: i!, base: {}, patch: { category_id: c! } } },
        {
          type: 'category.save',
          payload: {
            id: c!,
            base_version: 0,
            parent_id: null,
            name: 'x',
            icon: 'x',
            color: '#000000',
            position: 1,
          },
        },
      ],
      [
        {
          type: 'layout.save',
          payload: {
            base_layout_version: 1,
            room: {
              name: 'x',
              width_mm: 1000,
              length_mm: 1000,
              height_mm: 2000,
              wall_color: '#000000',
              floor_material: 'wood',
            },
            objects: [],
          },
        },
        {
          type: 'layout.save',
          payload: {
            base_layout_version: 1,
            room: {
              name: 'x',
              width_mm: 1000,
              length_mm: 1000,
              height_mm: 2000,
              wall_color: '#000000',
              floor_material: 'wood',
            },
            objects: [],
          },
        },
      ],
    ];
    for (const [later, earlier] of yes)
      expect(dependsOn(later, earlier), `${later.type} ← ${earlier.type}`).toBe(true);
    const no: [Operation, Operation][] = [
      [adj, rename],
      [rename, adj],
      [adj, itemOp('Más', a!)],
      [{ type: 'prefs.set', payload: { patch: {} } }, create],
      [{ type: 'item.update', payload: { id: i!, base: {}, patch: { note: 'x' } } }, rename],
    ];
    for (const [later, earlier] of no)
      expect(dependsOn(later, earlier), `${later.type} ⊥ ${earlier.type}`).toBe(false);
  });
});
