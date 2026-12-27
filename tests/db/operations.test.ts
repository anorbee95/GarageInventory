import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { env, newItem, open, uid, type TestDb, type User } from './helpers';

let db: TestDb, owner: User, editor: User, viewer: User, g: Awaited<ReturnType<TestDb['garage']>>;
let p1: string, p2: string;
beforeAll(async () => {
  db = await open();
  [owner, editor, viewer] = [
    await db.user('owner@example.test'),
    await db.user('editor@example.test'),
    await db.user('viewer@example.test'),
  ];
  g = await db.garage(owner);
  await db.join(owner, g.id, editor, 'editor');
  await db.join(owner, g.id, viewer, 'viewer');
  p1 = await g.loc('B1-P1');
  p2 = await g.loc('J4-P5');
});
afterAll(() => db.close());
const box = (parent_id: string, o: object = {}) => ({
  type: 'container.create' as const,
  payload: {
    id: uid(),
    parent_id,
    name: 'Doboz',
    code: `T${uid().slice(0, 6)}`,
    auto_code: false,
    container_type: 'plastic' as const,
    color: '#112233',
    icon: 'package',
    note: '',
    ...o,
  },
});
const mk = async (q: number, loc = p1) => {
  const op = newItem('Csavarhúzó', [{ location_id: loc, quantity: q }]);
  expect((await db.one(editor, g.id, op)).status).toBe('applied');
  return op.payload.id;
};

describe('TEST-DB-001/002 alapséma és alapsablon', () => {
  it('7 állvány, 35 polc, 1 ajtó, 15 kategória, 1 virtuális hely', async () => {
    const s = await db.snapshot(owner, g.id);
    const kinds = (k: string) =>
      s.entities.location!.filter((l) => (l as unknown as { kind: string }).kind === k).length;
    expect([kinds('rack'), kinds('shelf'), kinds('virtual')]).toEqual([7, 35, 1]);
    expect(s.entities.category).toHaveLength(15);
    expect(s.entities.layout!.filter((l) => (l as unknown as { kind: string }).kind === 'door')).toHaveLength(
      1,
    );
  });
  it('a tulajdonos nem törölhető és nem fokozható le közvetlenül sem', async () => {
    await expect(
      db.admin.query('delete from public.garage_members where garage_id = $1 and user_id = $2', [
        g.id,
        owner.id,
      ]),
    ).rejects.toThrow('owner_required');
    await expect(
      db.admin.query("insert into public.garage_members values ($1, $2, 'owner')", [
        g.id,
        (await db.user('x@example.test')).id,
      ]),
    ).rejects.toThrow(/one_owner/);
  });
});

describe('TEST-DB-003/007 helyhierarchia', () => {
  it('két dobozszint megy, a harmadik és a ciklus nem', async () => {
    const [a, b, c] = [box(p1), box(p1), box(p1)];
    for (const x of [a, b, c]) expect((await db.one(editor, g.id, x)).status).toBe('applied');
    expect(
      (
        await db.one(editor, g.id, {
          type: 'container.move',
          payload: { id: b.payload.id, base_parent: p1, to: a.payload.id },
        })
      ).status,
    ).toBe('applied');
    expect(
      (
        await db.one(editor, g.id, {
          type: 'container.move',
          payload: { id: c.payload.id, base_parent: p1, to: b.payload.id },
        })
      ).code,
    ).toBe('container_depth');
    expect(
      (
        await db.one(editor, g.id, {
          type: 'container.move',
          payload: { id: a.payload.id, base_parent: p1, to: c.payload.id },
        })
      ).code,
    ).toBe('container_depth');
    expect(
      (
        await db.one(editor, g.id, {
          type: 'container.move',
          payload: { id: a.payload.id, base_parent: p1, to: b.payload.id },
        })
      ).code,
    ).toBe('location_cycle');
    expect(
      (
        await db.one(editor, g.id, {
          type: 'container.move',
          payload: { id: a.payload.id, base_parent: p1, to: a.payload.id },
        })
      ).code,
    ).toBe('location_cycle');
    expect(
      (
        await db.one(editor, g.id, {
          type: 'container.move',
          payload: { id: a.payload.id, base_parent: p1, to: await g.loc('B1') },
        })
      ).code,
    ).toBe('rack_not_storage');
  });
  it('foglalt doboz nem törölhető, a tartalom vele mozog, üres törölhető', async () => {
    const a = box(p1);
    await db.one(editor, g.id, a);
    const item = await mk(3, a.payload.id);
    expect(
      (await db.one(editor, g.id, { type: 'container.delete', payload: { id: a.payload.id } })).code,
    ).toBe('location_not_empty');
    expect(
      (
        await db.one(editor, g.id, {
          type: 'container.move',
          payload: { id: a.payload.id, base_parent: p1, to: p2 },
        })
      ).status,
    ).toBe('applied');
    expect(await db.qty(item, a.payload.id)).toBe(3);
    await db.one(editor, g.id, {
      type: 'stock.adjust',
      payload: { item_id: item, location_id: a.payload.id, delta: -3 },
    });
    expect(
      (await db.one(editor, g.id, { type: 'container.delete', payload: { id: a.payload.id } })).status,
    ).toBe('applied');
    expect(await db.qty(item, await g.loc('VAR'))).toBe(0); // a nullás tárgy nem veszik el
  });
  it('azonos automatikus kód: a szerver új kódot ad; kézi kód: ütközés', async () => {
    const a = box(p1, { code: 'D001', auto_code: true });
    const b = box(p1, { code: 'D001', auto_code: true });
    await db.one(editor, g.id, a);
    expect((await db.one(owner, g.id, b)).status).toBe('applied');
    expect(
      (await db.admin.query('select code from public.locations where id = $1', [b.payload.id])).rows[0].code,
    ).toBe('D002');
    expect((await db.one(owner, g.id, box(p1, { code: 'd001' }))).code).toBe('code_taken');
  });
});

describe('TEST-DB-004/006 készlet', () => {
  it('delta, tiltott negatív, megőrzött nulla', async () => {
    const i = await mk(10);
    const adj = (delta: number) =>
      db.one(editor, g.id, { type: 'stock.adjust', payload: { item_id: i, location_id: p1, delta } });
    expect((await adj(-7)).status).toBe('applied');
    const bad = await adj(-5);
    expect(bad).toMatchObject({
      status: 'conflict',
      code: 'insufficient_stock',
      detail: { available: 3, requested: 5 },
    });
    expect(await db.qty(i, p1)).toBe(3);
    await adj(-3);
    expect(await db.qty(i, p1)).toBe(0);
  });
  it('részleges és teljes mozgatás, összevonás a célhelyen', async () => {
    const i = await mk(10);
    const mv = (quantity: number, from = p1, to = p2) =>
      db.one(editor, g.id, { type: 'stock.move', payload: { item_id: i, from, to, quantity } });
    await mv(4);
    expect([await db.qty(i, p1), await db.qty(i, p2)]).toEqual([6, 4]);
    expect((await mv(7)).code).toBe('insufficient_stock');
    await mv(6);
    expect([await db.qty(i, p1), await db.qty(i, p2)]).toEqual([undefined, 10]);
    expect((await mv(1, p2, p2)).code).toBe('same_location');
  });
  it('korrekció csak a látott mennyiségre épülhet', async () => {
    const i = await mk(5);
    const c = (expected: number, quantity: number) =>
      db.one(editor, g.id, {
        type: 'stock.correct',
        payload: { item_id: i, location_id: p1, expected, quantity, reason: null },
      });
    expect((await c(4, 9)).code).toBe('quantity_conflict');
    expect((await c(5, 9)).status).toBe('applied');
    expect(await db.qty(i, p1)).toBe(9);
  });
  it('tömeges művelet atomi: egy hiba mindent visszavon', async () => {
    const [a, b] = [await mk(5), await mk(1)];
    const r = await db.one(editor, g.id, {
      type: 'batch',
      payload: {
        label: 'x',
        ops: [a, b].map((item_id) => ({
          type: 'stock.move',
          payload: { item_id, from: p1, to: p2, quantity: 2 },
        })),
      },
    });
    expect(r.code).toBe('insufficient_stock');
    expect([await db.qty(a, p1), await db.qty(a, p2)]).toEqual([5, undefined]);
  });
  it('érvénytelen adatot elutasít, állapot nem változik', async () => {
    const i = await mk(5);
    for (const payload of [
      { item_id: i, location_id: p1, delta: 'abc' },
      { item_id: i, location_id: p1, delta: 1.5 },
      { item_id: i, location_id: p1, delta: 0 },
      { item_id: i, location_id: p1 },
    ])
      expect(
        (await db.push(editor, g.id, [{ id: uid(), type: 'stock.adjust', payload, base_seq: 1e9 }]))[0]!
          .status,
      ).toBe('rejected');
    expect(await db.qty(i, p1)).toBe(5);
  });
});

describe('TEST-DB-005 kategória, címke, mező', () => {
  it('két szint, átsorolás törléskor, mező és címke kaszkád', async () => {
    const cat = (parent_id: string | null, name: string, id = uid()) => ({
      type: 'category.save' as const,
      payload: { id, base_version: 0, parent_id, name, icon: 'tag', color: '#111111', position: 1 },
    });
    const [a, b] = [cat(null, 'Fő'), cat(null, 'Cél')];
    const sub = cat(a.payload.id, 'Al');
    for (const o of [a, b, sub]) expect((await db.one(editor, g.id, o)).status).toBe('applied');
    expect((await db.one(editor, g.id, cat(sub.payload.id, 'Harmadik'))).code).toBe('category_depth');
    expect((await db.one(editor, g.id, cat(null, 'fŐ'))).code).toBe('name_taken');
    const f = uid(),
      tag = uid();
    await db.one(editor, g.id, {
      type: 'field.save',
      payload: { id: f, base_version: 0, category_id: a.payload.id, name: 'Méret', position: 1 },
    });
    await db.one(editor, g.id, {
      type: 'tag.save',
      payload: { id: tag, base_version: 0, name: 'kék', color: '#0000FF' },
    });
    const it = newItem('Kulcs', [{ location_id: p1, quantity: 1 }], {
      category_id: a.payload.id,
      tag_ids: [tag],
      custom: { [f]: ' 10 mm ' },
    });
    expect((await db.one(editor, g.id, it)).status).toBe('applied');
    expect(
      (
        await db.one(editor, g.id, {
          type: 'category.delete',
          payload: { id: a.payload.id, reassign_to: a.payload.id },
        })
      ).code,
    ).toBe('invalid_reassign');
    expect(
      (
        await db.one(editor, g.id, {
          type: 'category.delete',
          payload: { id: a.payload.id, reassign_to: b.payload.id },
        })
      ).status,
    ).toBe('applied');
    await db.one(editor, g.id, { type: 'tag.delete', payload: { id: tag } });
    const s = await db.snapshot(editor, g.id);
    expect(s.entities.item!.find((x) => x.id === it.payload.id)).toMatchObject({
      category_id: b.payload.id,
      tag_ids: [],
      custom: {},
    });
    expect(s.entities.category!.find((x) => x.id === sub.payload.id)).toMatchObject({ parent_id: null });
  });
});

describe('TEST-DB-008 kölcsön és állapotok', () => {
  it('levonás, részleges visszavétel, aktív kölcsön tiltja a törlést', async () => {
    const i = await mk(10);
    const id = uid();
    const alloc = (kind: 'loan' | 'in_use', quantity: number, person: string, a = id) =>
      db.one(editor, g.id, {
        type: 'allocation.create',
        payload: {
          id: a,
          item_id: i,
          location_id: p1,
          kind,
          quantity,
          person,
          note: '',
          start_date: '2026-12-24',
          due_date: null,
        },
      });
    expect((await alloc('loan', 2, '')).status).toBe('rejected');
    expect((await alloc('loan', 11, 'Szomszéd')).code).toBe('insufficient_stock');
    expect((await alloc('loan', 3, 'Szomszéd')).status).toBe('applied');
    expect((await alloc('in_use', 2, '', uid())).status).toBe('applied');
    expect(await db.qty(i, p1)).toBe(5);
    expect((await db.one(editor, g.id, { type: 'item.delete', payload: { id: i } })).code).toBe(
      'active_loan',
    );
    const ret = (quantity: number) =>
      db.one(editor, g.id, { type: 'allocation.return', payload: { id, quantity, to: p2 } });
    expect((await ret(4)).code).toBe('return_too_many');
    expect((await ret(1)).status).toBe('applied');
    expect((await ret(2)).status).toBe('applied');
    expect((await ret(1)).code).toBe('allocation_closed');
    expect(await db.qty(i, p2)).toBe(3);
    expect((await db.one(editor, g.id, { type: 'item.delete', payload: { id: i } })).status).toBe('applied');
  });
});

describe('TEST-DB-009 audit', () => {
  it('szereplővel naplóz, törlés után csak minimális bejegyzés marad', async () => {
    const i = await mk(2);
    await db.one(owner, g.id, { type: 'stock.adjust', payload: { item_id: i, location_id: p1, delta: 1 } });
    const h = () =>
      db.admin
        .query(
          'select kind, actor_id, location_name, delta from public.item_history where item_id = $1 order by at',
          [i],
        )
        .then((r) => r.rows);
    expect(await h()).toEqual([
      { kind: 'created', actor_id: editor.id, location_name: 'Bal 1 › 1. polc', delta: 2 },
      { kind: 'adjusted', actor_id: owner.id, location_name: 'Bal 1 › 1. polc', delta: 1 },
    ]);
    await db.one(editor, g.id, { type: 'item.delete', payload: { id: i } });
    expect(await h()).toEqual([{ kind: 'deleted', actor_id: editor.id, location_name: null, delta: null }]);
    expect((await db.one(editor, g.id, { type: 'item.delete', payload: { id: i } })).status).toBe('applied'); // idempotens
  });
});

describe('TEST-DB-010 idempotencia, függőség, lejárat', () => {
  it('azonos ID nem dupláz, eltérő tartalommal elutasít', async () => {
    const i = await mk(1);
    const e = env({ type: 'stock.adjust', payload: { item_id: i, location_id: p1, delta: 5 } });
    expect((await db.push(editor, g.id, [e, e]))[1]).toMatchObject({ status: 'applied', duplicate: true });
    await db.push(editor, g.id, [e]);
    expect(await db.qty(i, p1)).toBe(6);
    expect(
      (await db.push(editor, g.id, [{ ...e, payload: { item_id: i, location_id: p1, delta: 50 } }]))[0]!.code,
    ).toBe('op_id_reused');
    expect((await db.push(owner, g.id, [e]))[0]!.code).toBe('op_id_reused');
  });
  it('ütközött művelettől függő blokkolt, a független lefut', async () => {
    const [i, j] = [await mk(1), await mk(1)];
    const bad = env({ type: 'stock.adjust', payload: { item_id: i, location_id: p1, delta: -5 } });
    const dep = env(
      { type: 'stock.adjust', payload: { item_id: i, location_id: p1, delta: 1 } },
      { depends_on: [bad.id] },
    );
    const free = env({ type: 'stock.adjust', payload: { item_id: j, location_id: p1, delta: 1 } });
    expect((await db.push(editor, g.id, [bad, dep, free])).map((r) => r.status)).toEqual([
      'conflict',
      'blocked',
      'applied',
    ]);
    expect([await db.qty(i, p1), await db.qty(j, p1)]).toEqual([1, 2]);
  });
});

describe('TEST-SYNC-011 mezőszintű összefésülés', () => {
  it('eltérő mező összeolvad, azonos mező ütközik, törlés nyer', async () => {
    const i = await mk(1);
    const up = (u: User, base: object, patch: object) =>
      db.one(u, g.id, { type: 'item.update', payload: { id: i, base, patch } });
    expect((await up(editor, { name: 'Csavarhúzó' }, { name: 'PH2 csavarhúzó' })).status).toBe('applied');
    expect((await up(owner, { note: '' }, { note: 'felső fiók' })).status).toBe('applied');
    expect(await up(owner, { name: 'Csavarhúzó' }, { name: 'Másik' })).toMatchObject({
      status: 'conflict',
      code: 'field_conflict',
      detail: { fields: { name: { server: 'PH2 csavarhúzó', mine: 'Másik' } } },
    });
    expect((await up(owner, { name: 'x' }, { name: 'PH2 csavarhúzó' })).status).toBe('applied'); // azonos végeredmény nem ütközés
    expect((await up(owner, {}, { garage_id: uid() })).code).toBe('invalid_field');
    await db.one(editor, g.id, { type: 'item.delete', payload: { id: i } });
    expect((await up(owner, { note: 'felső fiók' }, { note: 'z' })).code).toBe('item_deleted');
  });
});

describe('TEST-DB-011 kurzor', () => {
  it('lapozott pull ugyanazt adja, mint a snapshot; törlésjelzővel', async () => {
    const before = await db.snapshot(editor, g.id);
    const i = await mk(2);
    await db.one(editor, g.id, { type: 'item.delete', payload: { id: i } });
    const pull = async (since: number, limit: number) =>
      (
        await db.as<{
          r: {
            changes: { id: string; entity: string; deleted: boolean; doc: unknown }[];
            has_more: boolean;
            seq: number;
            reset: boolean;
          };
        }>(editor, 'select public.pull_changes($1, $2, $3) as r', [g.id, since, limit])
      )[0]!.r;
    const d = await pull(before.seq, 500);
    expect(d.changes.find((c) => c.entity === 'item' && c.id === i)).toMatchObject({
      deleted: true,
      doc: null,
    });
    const all = new Map<string, unknown>();
    let cur = 0,
      more = true,
      pages = 0;
    while (more) {
      const r = await pull(cur, 40);
      for (const c of r.changes)
        if (c.deleted) all.delete(`${c.entity}/${c.id}`);
        else all.set(`${c.entity}/${c.id}`, c.doc);
      cur = r.seq;
      more = r.has_more;
      pages++;
    }
    const snap = await db.snapshot(editor, g.id);
    const flat = Object.entries(snap.entities).flatMap(([e, docs]) =>
      docs.map((x) => [`${e}/${x.id}`, x] as const),
    );
    expect(pages).toBeGreaterThan(3);
    expect(cur).toBe(snap.seq);
    expect(new Map(flat)).toEqual(all);
    expect((await pull(snap.seq + 100, 10)).reset).toBe(true);
  });
  it('TEST-DB-013 karbantartás: 90 napnál régebbi receipt után a régi művelet nem fut vakon', async () => {
    const i = await mk(1);
    const base = (await db.snapshot(editor, g.id)).seq;
    const e = env(
      { type: 'stock.adjust', payload: { item_id: i, location_id: p1, delta: 1 } },
      { base_seq: base },
    );
    await db.push(editor, g.id, [e]);
    await db.admin.query("update private.operation_receipts set at = now() - interval '91 days'");
    await db.admin.query("update public.change_log set at = now() - interval '91 days' where deleted");
    await expect(db.admin.query("select private.run_maintenance('10 days')")).rejects.toThrow(
      'retention_too_short',
    );
    await db.admin.query('select private.run_maintenance()');
    expect((await db.push(editor, g.id, [e]))[0]!.code).toBe('operation_expired');
    expect(await db.qty(i, p1)).toBe(2);
    const fresh = (await db.snapshot(editor, g.id)).seq;
    expect((await db.push(editor, g.id, [{ ...e, id: uid(), base_seq: fresh }]))[0]!.status).toBe('applied');
    expect(
      (await db.as<{ r: { reset: boolean } }>(editor, 'select public.pull_changes($1, 1) as r', [g.id]))[0]!.r
        .reset,
    ).toBe(true);
  });
});

describe('TEST-SYNC-012/LAY szerveroldali alaprajz', () => {
  it('verzió, átfedés, szobahatár, foglalt polc, kódcsere', async () => {
    const o2 = await db.user('o2@example.test');
    const h = await db.garage(o2);
    const save = (l: object, v: number) =>
      db.one(o2, h.id, {
        type: 'layout.save',
        payload: { ...(l as typeof h.layout), base_layout_version: v },
      });
    const L = h.layout;
    expect((await save(L, 1)).code).toBe('layout_conflict');
    const mod = (i: number, p: object) => ({
      ...L,
      objects: L.objects.map((x, n) => (n === i ? { ...x, ...p } : x)),
    });
    expect((await save(mod(1, { y_mm: 1500 }), 2)).code).toBe('layout_overlap');
    expect((await save(mod(3, { y_mm: 3200 }), 2)).code).toBe('out_of_room');
    expect((await save({ ...L, objects: L.objects.slice(0, 7) }, 2)).status).toBe('applied'); // üres J4 törlése
    const swapped = {
      ...L,
      objects: L.objects
        .slice(0, 7)
        .map((x) => ({ ...x, code: x.code === 'B1' ? 'B2' : x.code === 'B2' ? 'B1' : x.code })),
    };
    expect((await save(swapped, 3)).status).toBe('applied');
    const item = newItem('X', [{ location_id: await h.loc('J1-P1'), quantity: 1 }]);
    await db.one(o2, h.id, item);
    expect(
      (await save({ ...swapped, objects: swapped.objects.filter((x) => x.code !== 'J1') }, 4)).code,
    ).toBe('location_not_empty');
    const s = await db.snapshot(o2, h.id);
    expect(s.entities.garage![0]).toMatchObject({ layout_version: 4 });
  });
});

describe('TEST-ADV-008 leltár lezárás', () => {
  it('közben változott készletnél atomi ütközés, felülbírálással korrekció', async () => {
    const [a, b] = [await mk(5), await mk(5)];
    const id = uid(),
      la = uid(),
      lb = uid();
    await db.one(editor, g.id, {
      type: 'stocktake.start',
      payload: {
        id,
        name: 'Teszt',
        scope_location_ids: [p1],
        lines: [
          { id: la, item_id: a, location_id: p1, expected: 5 },
          { id: lb, item_id: b, location_id: p1, expected: 5 },
        ],
      },
    });
    await db.one(editor, g.id, { type: 'stocktake.count', payload: { id: la, counted: 3 } });
    await db.one(editor, g.id, { type: 'stocktake.count', payload: { id: lb, counted: 7 } });
    await db.one(owner, g.id, { type: 'stock.adjust', payload: { item_id: b, location_id: p1, delta: 1 } });
    const r = await db.one(editor, g.id, { type: 'stocktake.finish', payload: { id } });
    expect(r).toMatchObject({ code: 'stocktake_conflict', detail: { lines: [{ line_id: lb, server: 6 }] } });
    expect(await db.qty(a, p1)).toBe(5);
    expect(
      (await db.one(editor, g.id, { type: 'stocktake.finish', payload: { id, overrides: { [lb]: 6 } } }))
        .status,
    ).toBe('applied');
    expect([await db.qty(a, p1), await db.qty(b, p1)]).toEqual([3, 7]);
    const st = (await db.admin.query('select summary from public.stocktakes where id = $1', [id])).rows[0]
      .summary;
    expect(st).toEqual({ matching: 0, corrected: 2, surplus: 1, shortage: 2, uncounted: 0 });
    expect(
      (await db.one(editor, g.id, { type: 'stocktake.count', payload: { id: la, counted: 1 } })).code,
    ).toBe('stocktake_closed');
  });
});

describe('szerepkörök a műveleteknél', () => {
  it('megtekintő csak személyes adatot írhat', async () => {
    const i = await mk(1);
    expect(
      (
        await db.one(viewer, g.id, {
          type: 'stock.adjust',
          payload: { item_id: i, location_id: p1, delta: 1 },
        })
      ).code,
    ).toBe('forbidden');
    expect(
      (
        await db.one(viewer, g.id, {
          type: 'batch',
          payload: {
            label: '',
            ops: [{ type: 'stock.adjust', payload: { item_id: i, location_id: p1, delta: 1 } }],
          },
        })
      ).code,
    ).toBe('forbidden');
    expect(
      (await db.one(viewer, g.id, { type: 'favorite.set', payload: { item_id: i, on: true } })).status,
    ).toBe('applied');
    expect(
      (await db.one(viewer, g.id, { type: 'prefs.set', payload: { patch: { theme: 'dark' } } })).status,
    ).toBe('applied');
    expect(await db.qty(i, p1)).toBe(1);
    expect((await db.snapshot(viewer, g.id)).entities.favorite).toEqual([{ id: i }]);
    expect((await db.snapshot(editor, g.id)).entities.favorite).toBeUndefined(); // személyes
  });
});
