import { afterAll, beforeAll, expect, it } from 'vitest';
import { newItem, open, type TestDb } from './helpers';

// Regresszió: elavult statisztikánál a pillanatkép dokumentumonként végigolvasta a garázs teljes előzményét.
let db: TestDb;
beforeAll(async () => {
  db = await open('gip_plan');
});
afterAll(() => db.close());
it('TEST-DB-015 a dokumentumolvasás elavult statisztikánál is az elsődleges kulcsot használja', async () => {
  // Garázsonként egyetlen előzménysor: a statisztika szerint a garage_id önmagában is egyedi.
  for (let i = 0; i < 40; i++) {
    const u = await db.user(`u${i}@example.test`);
    const g = await db.garage(u);
    await db.one(u, g.id, newItem('Kalapács', [{ location_id: await g.loc('B1-P1'), quantity: 1 }]));
  }
  await db.admin.query('analyze');
  const u = await db.user('nagy@example.test');
  const g = await db.garage(u);
  const place = await g.loc('B1-P1');
  await db.admin.query(
    `do $$ begin for i in 1..1000 loop perform private.apply_op('${g.id}', '${u.id}', 'item.create', jsonb_build_object(
       'id', gen_random_uuid(), 'name', 'Tárgy ' || i, 'stock', jsonb_build_array(jsonb_build_object('location_id', '${place}', 'quantity', 1)))); end loop; end $$`,
  );
  await db.admin.query('begin');
  const docs = await db.admin.query(
    'select count(private.doc(garage_id, entity, entity_id))::int as n from public.change_log where garage_id = $1 and not deleted',
    [g.id],
  );
  const read = await db.admin.query(
    `select sum(pg_stat_get_xact_tuples_returned(indexrelid))::int as n from pg_index
     where indrelid in ('public.items'::regclass, 'public.inventory_stock'::regclass, 'public.item_history'::regclass)`,
  );
  await db.admin.query('rollback');
  expect(docs.rows[0].n).toBeGreaterThan(3000);
  expect(read.rows[0].n).toBeLessThan(10_000); // 3000 dokumentum, a hibás tervvel milliós nagyságrend
});
