import { readdirSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { env, newItem, open, uid, type TestDb, type User } from './helpers';

// TEST-QA-008: adatokkal teli adatbázis additív frissítése, miközben régi kliens és függő műveletei még élnek.
let db: TestDb, u: User, g: Awaited<ReturnType<TestDb['garage']>>;
beforeAll(async () => {
  db = await open('gip_upgrade');
  u = await db.user('u@example.test');
  g = await db.garage(u);
});
afterAll(() => db.close());
it('a migrációk sorrendje egyértelmű és tiszta adatbázison lefutnak', () => {
  const files = readdirSync('supabase/migrations').sort();
  expect(files.every((f) => /^\d{14}_[a-z_]+\.sql$/.test(f))).toBe(true);
  expect(new Set(files.map((f) => f.slice(0, 14))).size).toBe(files.length);
});
it('additív séma- és entitásbővítés után a régi kliens műveletei és ismétlései helyesek', async () => {
  const p1 = await g.loc('B1-P1');
  const item = newItem('Régi', [{ location_id: p1, quantity: 5 }]);
  await db.one(u, g.id, item);
  const sent = env({
    type: 'stock.adjust',
    payload: { item_id: item.payload.id, location_id: p1, delta: 1 },
  });
  await db.push(u, g.id, [sent]);
  const cursor = (await db.snapshot(u, g.id)).seq;
  await db.admin.query('begin');
  await db.admin.query(
    "alter table public.items add column shelf_life_days integer; alter type public.item_condition add value if not exists 'refurbished'",
  );
  await db.admin.query('commit');
  await db.admin.query("select private.touch($1, 'jovobeli_entitas', $2)", [g.id, uid()]);
  expect((await db.push(u, g.id, [sent]))[0]).toMatchObject({ status: 'applied', duplicate: true });
  expect(
    (
      await db.one(u, g.id, {
        type: 'item.update',
        payload: { id: item.payload.id, base: { name: 'Régi' }, patch: { name: 'Új' } },
      })
    ).status,
  ).toBe('applied');
  expect(await db.qty(item.payload.id, p1)).toBe(6);
  const [r] = await db.as<{ r: { changes: { entity: string; doc: Record<string, unknown> | null }[] } }>(
    u,
    'select public.pull_changes($1, $2) as r',
    [g.id, cursor],
  );
  expect(r!.r.changes.find((c) => c.entity === 'item')!.doc).toMatchObject({
    name: 'Új',
    shelf_life_days: null,
  });
  expect(r!.r.changes.find((c) => c.entity === 'jovobeli_entitas')!.doc).toBeNull();
});
it('régi szerver az újabb kliens ismeretlen műveletét érthetően elutasítja, adatot nem módosít', async () => {
  const before = (await db.snapshot(u, g.id)).seq;
  expect(
    (
      await db.push(u, g.id, [{ id: uid(), type: 'item.teleport', payload: { id: uid() }, base_seq: 1e9 }])
    )[0],
  ).toMatchObject({ status: 'rejected', code: 'unknown_operation' });
  expect((await db.snapshot(u, g.id)).seq).toBe(before);
});
