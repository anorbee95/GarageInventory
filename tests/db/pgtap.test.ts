import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { open } from './helpers';

it('TEST-DB-014 pgTAP készlet', async () => {
  const db = await open('gip_tap');
  const available = await db.admin.query("select 1 from pg_available_extensions where name = 'pgtap'");
  expect(available.rowCount, 'a pgtap kiterjesztés szükséges (postgresql-XX-pgtap)').toBe(1);
  for (const f of readdirSync('supabase/tests')) {
    const res = (await db.admin.query(readFileSync(`supabase/tests/${f}`, 'utf8'))) as unknown as {
      rows: Record<string, string>[];
    }[];
    const lines = res
      .flatMap((r) => r.rows ?? [])
      .flatMap((r) => Object.values(r))
      .filter((x) => typeof x === 'string');
    expect(lines.filter((l) => /^(not ok|# Looks)/.test(l))).toEqual([]);
    expect(lines.filter((l) => /^ok /.test(l)).length).toBe(
      Number(/plan\((\d+)\)/.exec(readFileSync(`supabase/tests/${f}`, 'utf8'))![1]),
    );
  }
  await db.close();
});
