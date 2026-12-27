import { afterAll, beforeAll, expect, it } from 'vitest';
import { env, newItem, open, uid, type TestDb, type User } from './helpers';

let db: TestDb, a: User, b: User, g: Awaited<ReturnType<TestDb['garage']>>, p1: string, p2: string;
beforeAll(async () => {
  db = await open('gip_conc');
  a = await db.user('a@example.test');
  b = await db.user('b@example.test');
  g = await db.garage(a);
  await db.join(a, g.id, b, 'editor');
  [p1, p2] = [await g.loc('B1-P1'), await g.loc('B2-P1')];
});
afterAll(() => db.close());

/** Két külön kapcsolat; az első tranzakció nyitva marad, amíg a második ténylegesen várakozik. */
async function race(first: (o: object) => Promise<unknown>, second: (o: object) => Promise<unknown>) {
  const [c1, c2] = [await db.client(), await db.client()];
  let release!: () => void;
  const hold = new Promise<void>((r) => (release = r));
  const r1 = first({ client: c1, hold });
  await new Promise((r) => setTimeout(r, 80));
  const r2 = second({ client: c2 });
  await expect
    .poll(
      async () =>
        (
          await db.admin.query(
            "select count(*)::int as n from pg_stat_activity where wait_event_type = 'Lock' and datname = 'gip_conc'",
          )
        ).rows[0].n,
      { timeout: 5000 },
    )
    .toBeGreaterThan(0);
  release();
  const out = await Promise.all([r1, r2]);
  await Promise.all([c1.end(), c2.end()]);
  return out;
}
const item = async (q: number) => {
  const op = newItem('Csavar', [{ location_id: p1, quantity: q }]);
  await db.one(a, g.id, op);
  return op.payload.id;
};
const adj = (item_id: string, delta: number) => ({
  type: 'stock.adjust' as const,
  payload: { item_id, location_id: p1, delta },
});

it('TEST-QA-005 10 darabból egyidejű -7 és -5: az egyik ütközik, a készlet nem negatív', async () => {
  const i = await item(10);
  const [x, y] = await race(
    (o) => db.one(a, g.id, adj(i, -7), {}, o),
    (o) => db.one(b, g.id, adj(i, -5), {}, o),
  );
  expect([(x as { status: string }).status, (y as { status: string }).status]).toEqual([
    'applied',
    'conflict',
  ]);
  expect(await db.qty(i, p1)).toBe(3);
});
it('TEST-SYNC-010 egyidejű növelések összeadódnak', async () => {
  const i = await item(0);
  await race(
    (o) => db.one(a, g.id, adj(i, 4), {}, o),
    (o) => db.one(b, g.id, adj(i, 6), {}, o),
  );
  expect(await db.qty(i, p1)).toBe(10);
});
it('TEST-DB-010 ugyanaz a művelet két kapcsolaton egyszerre: pontosan egyszer hat', async () => {
  const i = await item(0);
  const e = env(adj(i, 5));
  const [x, y] = await race(
    (o) => db.push(a, g.id, [e], o),
    (o) => db.push(a, g.id, [e], o),
  );
  expect((x as unknown[])[0]).toMatchObject({ status: 'applied' });
  expect((y as unknown[])[0]).toMatchObject({ status: 'applied', duplicate: true });
  expect(await db.qty(i, p1)).toBe(5);
});
it('TEST-QA-007 egymásba mozgatott dobozok nem alkothatnak kört', async () => {
  const mk = async () => {
    const id = uid();
    await db.one(a, g.id, {
      type: 'container.create',
      payload: {
        id,
        parent_id: p1,
        name: 'D',
        code: id.slice(0, 8),
        auto_code: false,
        container_type: 'other',
        color: '#000000',
        icon: 'package',
        note: '',
      },
    });
    return id;
  };
  const [x, y] = [await mk(), await mk()];
  const [r1, r2] = await race(
    (o) => db.one(a, g.id, { type: 'container.move', payload: { id: x, base_parent: p1, to: y } }, {}, o),
    (o) => db.one(b, g.id, { type: 'container.move', payload: { id: y, base_parent: p1, to: x } }, {}, o),
  );
  expect(r1).toMatchObject({ status: 'applied' });
  expect(r2).toMatchObject({ status: 'rejected', code: 'location_cycle' });
});
it('TEST-DB-011 a kurzor nem ugorhat át később commitoló változást', async () => {
  const i = await item(1);
  const start = (await db.snapshot(b, g.id)).seq;
  const [c1, c2] = [await db.client(), await db.client()];
  let release!: () => void;
  const hold = new Promise<void>((r) => (release = r));
  const slow = db.one(a, g.id, adj(i, 1), {}, { client: c1, hold });
  await new Promise((r) => setTimeout(r, 80));
  const pull = async (since: number) =>
    (
      await db.as<{ r: { seq: number; changes: { entity: string }[] } }>(
        b,
        'select public.pull_changes($1, $2) as r',
        [g.id, since],
        { client: c2 },
      )
    )[0]!.r;
  const during = await pull(start);
  expect(during.seq).toBe(start); // a nyitott tranzakció sorszáma még nem látszik
  release();
  await slow;
  expect((await pull(during.seq)).changes.map((c) => c.entity).sort()).toEqual(['history', 'stock']);
  await Promise.all([c1.end(), c2.end()]);
});
it('20 kliens 200 növelése és vegyes mozgatása után a teljes darabszám pontos', async () => {
  const i = await item(100);
  const clients = await Promise.all(Array.from({ length: 10 }, () => db.client()));
  await Promise.all(
    clients.map(async (client, n) => {
      for (let k = 0; k < 20; k++) {
        const op =
          k % 2
            ? adj(i, 1)
            : ({
                type: 'stock.move',
                payload: { item_id: i, from: n % 2 ? p1 : p2, to: n % 2 ? p2 : p1, quantity: 1 },
              } as const);
        await db.one(n % 3 ? a : b, g.id, op, {}, { client });
      }
    }),
  );
  await Promise.all(clients.map((c) => c.end()));
  expect(((await db.qty(i, p1)) ?? 0) + ((await db.qty(i, p2)) ?? 0)).toBe(200);
});
