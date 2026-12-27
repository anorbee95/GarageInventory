import { afterAll, beforeAll, expect, it } from 'vitest';
import { DomainError } from '@/domain/errors';
import type { Operation, SimpleOp } from '@/domain/operations';
import { applyOperation } from '@/domain/reducer';
import { MemoryStore, OverlayStore } from '@/domain/store';
import type { EntityName } from '@/domain/types';
import { env, newItem, open, uid, type TestDb, type User } from './helpers';

// A kliens optimista reducere és a szerver ugyanazt a végállapotot kell adja ugyanarra a műveletsorra.
let db: TestDb, u: User, g: Awaited<ReturnType<TestDb['garage']>>;
beforeAll(async () => {
  db = await open('gip_parity');
  u = await db.user('p@example.test');
  g = await db.garage(u);
});
afterAll(() => db.close());

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}
// Időbélyeg, verzió és szerveroldali azonosító természetszerűen eltér.
const strip = (e: string, d: Record<string, unknown>) => {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(d))
    if (!['version', 'updated_at', 'updated_by', 'created_at', 'started_at', 'at'].includes(k)) out[k] = v;
  for (const k of ['archived_at', 'closed_at', 'finished_at']) if (k in out) out[k] = out[k] !== null;
  if (e === 'history') delete out.id;
  // jsonb nem őriz kulcssorrendet, ezért minden szinten rendezünk.
  return JSON.stringify(out, (_k, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v,
  );
};

it.each([1, 2, 3, 4, 5])('véletlen műveletsor azonos eredménye (seed %i)', async (seed) => {
  const rnd = rng(seed);
  const pick = <T>(a: T[]): T => a[Math.floor(rnd() * a.length)]!;
  const mem = new MemoryStore();
  const load = async (into: MemoryStore) => {
    const s = await db.snapshot(u, g.id);
    for (const [e, docs] of Object.entries(s.entities))
      for (const d of docs) await into.put(e as EntityName, d as never);
  };
  await load(mem);
  const counts: Record<string, number> = {};
  for (let n = 0; n < 250; n++) {
    const items = await mem.all('item');
    const locs = await mem.all('location');
    const boxes = locs.filter((l) => l.kind === 'container');
    const cats = await mem.all('category');
    const tags = await mem.all('tag');
    const takes = await mem.all('stocktake');
    const lines = await mem.all('stocktake_line');
    const allocs = await mem.all('allocation');
    const stock = await mem.all('stock');
    const item = pick(items);
    const row = pick(stock);
    const some = () => pick(rnd() < 0.5 && boxes.length ? boxes : locs).id;
    const q = 1 + Math.floor(rnd() * 6);
    const make: (() => SimpleOp | undefined)[] = [
      () =>
        newItem(`Tárgy ${n}`, [{ location_id: some(), quantity: q }], {
          category_id: rnd() < 0.5 ? pick(cats).id : null,
          tag_ids: tags.length ? [pick(tags).id] : [],
        }) as SimpleOp,
      () =>
        row && {
          type: 'stock.adjust',
          payload: { item_id: row.item_id, location_id: row.location_id, delta: rnd() < 0.5 ? q : -q },
        },
      () =>
        row && {
          type: 'stock.move',
          payload: { item_id: row.item_id, from: row.location_id, to: some(), quantity: q },
        },
      () =>
        row && {
          type: 'stock.correct',
          payload: {
            item_id: row.item_id,
            location_id: row.location_id,
            expected: rnd() < 0.8 ? row.quantity : q,
            quantity: q,
            reason: null,
          },
        },
      () => ({
        type: 'container.create',
        payload: {
          id: uid(),
          parent_id: some(),
          name: `Doboz ${n}`,
          code: 'D001',
          auto_code: rnd() < 0.8,
          container_type: 'plastic',
          color: '#123456',
          icon: 'package',
          note: '',
        },
      }),
      () =>
        boxes.length
          ? {
              type: 'container.move',
              payload: { id: pick(boxes).id, base_parent: pick(boxes).parent_id!, to: some() },
            }
          : undefined,
      () => (boxes.length ? { type: 'container.delete', payload: { id: pick(boxes).id } } : undefined),
      () =>
        boxes.length
          ? ((b) => ({
              type: 'container.update' as const,
              payload: { id: b.id, base: { name: b.name }, patch: { name: `Átnevezett ${n}` } },
            }))(pick(boxes))
          : undefined,
      () =>
        item && {
          type: 'item.update',
          payload: {
            id: item.id,
            base: { name: rnd() < 0.8 ? item.name : 'régi' },
            patch: { name: `Új név ${n}`, ...(rnd() < 0.3 ? { note: item.note } : {}) },
          },
        },
      () => item && { type: 'item.archive', payload: { id: item.id, archived: rnd() < 0.5 } },
      () => (item && rnd() < 0.3 ? { type: 'item.delete', payload: { id: item.id } } : undefined),
      () => ({
        type: 'tag.save',
        payload: { id: uid(), base_version: 0, name: `címke ${Math.floor(rnd() * 8)}`, color: '#00FF00' },
      }),
      () => (tags.length && rnd() < 0.3 ? { type: 'tag.delete', payload: { id: pick(tags).id } } : undefined),
      () =>
        cats.length > 4 && rnd() < 0.3
          ? {
              type: 'category.delete',
              payload: { id: pick(cats).id, reassign_to: rnd() < 0.5 ? pick(cats).id : null },
            }
          : undefined,
      () => ({
        type: 'category.save',
        payload: {
          id: uid(),
          base_version: 0,
          parent_id: pick(cats).id,
          name: `Kat ${n}`,
          icon: 'tag',
          color: '#222222',
          position: n,
        },
      }),
      () =>
        row && {
          type: 'allocation.create',
          payload: {
            id: uid(),
            item_id: row.item_id,
            location_id: row.location_id,
            kind: pick(['loan', 'in_use', 'missing']),
            quantity: q,
            person: rnd() < 0.8 ? 'Szomszéd' : '',
            note: '',
            start_date: '2026-12-01',
            due_date: null,
          },
        },
      () =>
        allocs.length
          ? { type: 'allocation.return', payload: { id: pick(allocs).id, quantity: q, to: some() } }
          : undefined,
      () =>
        row && {
          type: 'stocktake.start',
          payload: {
            id: uid(),
            name: `Leltár ${n}`,
            scope_location_ids: [row.location_id],
            lines: [
              { id: uid(), item_id: row.item_id, location_id: row.location_id, expected: row.quantity },
            ],
          },
        },
      () =>
        lines.length ? { type: 'stocktake.count', payload: { id: pick(lines).id, counted: q } } : undefined,
      () => (takes.length ? { type: 'stocktake.finish', payload: { id: pick(takes).id } } : undefined),
      () => item && { type: 'favorite.set', payload: { item_id: item.id, on: rnd() < 0.6 } },
      () => ({ type: 'prefs.set', payload: { patch: { theme: pick(['dark', 'light', null]) } } }),
    ];
    const first = pick(make)();
    if (!first) continue;
    const second = rnd() < 0.15 ? pick(make)() : undefined;
    const op: Operation = second ? { type: 'batch', payload: { label: 't', ops: [first, second] } } : first;
    const e = env(op);
    const server = await db.push(u, g.id, [e]).then((r) => r[0]!);
    const overlay = new OverlayStore(mem);
    let local = 'applied';
    try {
      await applyOperation(overlay, JSON.parse(JSON.stringify(op)), {
        userId: u.id,
        now: new Date().toISOString(),
        opId: e.id,
      });
      await overlay.flush();
    } catch (x) {
      if (!(x instanceof DomainError)) throw x;
      local = x.code;
    }
    expect({ n, type: op.type, ok: local === 'applied', local }, JSON.stringify([op, server])).toMatchObject({
      ok: server.status === 'applied',
    });
    counts[server.status] = (counts[server.status] ?? 0) + 1;
  }
  expect(counts.applied).toBeGreaterThan(60);
  expect((counts.conflict ?? 0) + (counts.rejected ?? 0)).toBeGreaterThan(10);
  const fresh = new MemoryStore();
  await load(fresh);
  for (const e of new Set([...mem.data.keys(), ...fresh.data.keys()])) {
    const [l, r] = [await mem.all(e), await fresh.all(e)].map((docs) =>
      docs.map((d) => strip(e, d as never)).sort(),
    );
    expect(l, e).toEqual(r);
  }
});
