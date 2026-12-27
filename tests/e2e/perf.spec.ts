import { expect, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { onboard, sql, synced, wipe } from './helpers';

const pct = (a: number[], p: number) =>
  Math.round([...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))]! * 10) / 10;
const out: Record<string, unknown> = {
  kornyezet: `${cpus()[0]?.model.trim()} ×${cpus().length}, headless Chromium, SwiftShader (szoftveres WebGL), GPU nélkül`,
  datum: new Date().toISOString(),
};
test.afterAll(() => {
  mkdirSync('test-results', { recursive: true });
  writeFileSync('test-results/perf.json', JSON.stringify(out, null, 2));
});
async function seed(n: number) {
  await sql(`do $$ declare g uuid := (select id from public.garages); u uuid := (select user_id from public.garage_members limit 1); objs jsonb; sh uuid[]; cats uuid[]; begin
    select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'kind', 'rack', 'code', 'R' || i, 'name', 'Állvány ' || i, 'wall', null, 'x_mm', (i % 6) * 1500, 'y_mm', (i / 6) * 1500, 'width_mm', 900, 'depth_mm', 400, 'height_mm', 2000, 'rotation', 0,
      'shelves', (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'level', l, 'height_mm', l * 300, 'code', 'R' || i || '-P' || l, 'name', l || '. polc')) from generate_series(1, 6) l))) into objs from generate_series(0, 29) i;
    perform private.save_layout(g, u, jsonb_build_object('base_layout_version', (select layout_version from public.garages), 'room', jsonb_build_object('name', 'Nagy', 'width_mm', 10000, 'length_mm', 8000, 'height_mm', 3000, 'wall_color', '#2A323D', 'floor_material', 'concrete'), 'objects', objs));
    select array_agg(id) into sh from public.locations where kind = 'shelf'; select array_agg(id) into cats from public.categories;
    for i in 1..${n} loop
      perform private.apply_op(g, u, 'item.create', jsonb_build_object('id', gen_random_uuid(), 'name', (array['Csavarhúzó','Fúrószár','Kábel','Festék','Csavar','Lámpa','Labda','Kulcs'])[1 + i % 8] || ' ' || i, 'category_id', cats[1 + i % 15], 'note', 'megjegyzés ' || (i % 97), 'stock', jsonb_build_array(jsonb_build_object('location_id', sh[1 + i % array_length(sh, 1)], 'quantity', 1 + i % 9))));
    end loop; end $$`);
}
for (const [n, goals] of [
  [1000, { search: 100, save: 200, warm: 2000 }],
  [10_000, null],
] as const)
  test(`TEST-QA-012 ${n} tárgy, 30 állvány, 210+ hely`, async ({ page, context }) => {
    test.setTimeout(400_000);
    await wipe();
    await onboard(page);
    await seed(n);
    const t0 = Date.now();
    await page.goto('/kereses');
    await expect(page.getByText(`${n.toLocaleString('hu-HU')} tárgy`)).toBeVisible({ timeout: 120_000 });
    const firstSync = Date.now() - t0;
    await synced(page);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    // Keresés: billentyűleütéstől a frissült találatszámig, a böngészőben mérve.
    const search = await page.evaluate(async () => {
      const input = document.querySelector<HTMLInputElement>('main input[type=search]')!;
      const status = document.querySelector('main [role=status]')!;
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      const times: number[] = [];
      const words = [
        'csavar',
        'furoszar 1',
        'kabel',
        'lampa 2',
        'allvany 3',
        'megjegyzes 5',
        'xyzzq',
        'kulcs 7',
        'festek',
        'labda 44',
      ];
      for (let r = 0; r < 4; r++)
        for (const w of words) {
          const before = status.textContent;
          const t = performance.now();
          set.call(input, w);
          input.dispatchEvent(new Event('input', { bubbles: true }));
          while (status.textContent === before && performance.now() - t < 5000)
            await new Promise((ok) => setTimeout(ok, 0));
          times.push(performance.now() - t);
          await new Promise((ok) => setTimeout(ok, 40));
        }
      return times;
    });
    const save = await page.evaluate(async () => {
      const times: number[] = [];
      for (let i = 0; i < 20; i++) {
        const plus = document.querySelector<HTMLButtonElement>('main li button[aria-label$="eggyel több"]')!;
        const qty = plus.previousElementSibling!;
        const before = qty.textContent;
        const t = performance.now();
        plus.click();
        while (qty.textContent === before && performance.now() - t < 5000)
          await new Promise((ok) => setTimeout(ok, 0));
        times.push(performance.now() - t);
        await new Promise((ok) => setTimeout(ok, 150));
      }
      return times;
    });
    await synced(page);
    await context.setOffline(true);
    const warm: number[] = [];
    for (let i = 0; i < 5; i++) {
      const t = Date.now();
      await page.goto('/kereses');
      await expect(page.getByText(`${n.toLocaleString('hu-HU')} tárgy`)).toBeVisible({ timeout: 60_000 });
      warm.push(Date.now() - t);
    }
    await context.setOffline(false);
    const snap = await sql<{ ms: number }>(
      `with t as (select clock_timestamp() a), x as (select sum(length(private.doc(garage_id, entity, entity_id)::text)) from public.change_log where not deleted) select extract(epoch from clock_timestamp() - a) * 1000 as ms from t, x where x.sum > 0`,
    );
    const r = {
      elso_szinkron_ms: firstSync,
      kereses_ms: { p50: pct(search, 0.5), p95: pct(search, 0.95) },
      helyi_mentes_ms: { p50: pct(save, 0.5), p95: pct(save, 0.95) },
      meleg_offline_inditas_ms: { p50: pct(warm, 0.5), max: Math.max(...warm) },
      snapshot_sql_ms: Math.round(Number(snap[0]!.ms)),
    };
    out[`${n} tárgy`] = r;
    console.log(n, JSON.stringify(r));
    if (goals) {
      expect(r.kereses_ms.p95).toBeLessThan(goals.search);
      expect(r.helyi_mentes_ms.p95).toBeLessThan(goals.save);
      expect(r.meleg_offline_inditas_ms.p50).toBeLessThan(goals.warm);
    }
  });
test('TEST-QA-013 ismételt nézetváltás nem szivárogtat, rajzolási hívások korlátosak, tétlenül nincs rajzolás', async ({
  page,
}) => {
  test.setTimeout(200_000);
  await wipe();
  await onboard(page);
  await seed(300);
  await page.addInitScript(() => {
    const w = window as unknown as { draws: number; ctx: number };
    w.draws = 0;
    w.ctx = 0;
    for (const m of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'] as const) {
      const f = WebGL2RenderingContext.prototype[m] as (...a: unknown[]) => void;
      (WebGL2RenderingContext.prototype as unknown as Record<string, unknown>)[m] = function (
        ...a: unknown[]
      ) {
        w.draws++;
        return f.apply(this, a);
      };
    }
  });
  await page.goto('/');
  const canvas = page.getByTestId('garage-3d').locator('canvas');
  await expect(canvas).toBeVisible();
  await page.waitForTimeout(6000);
  const draws = () => page.evaluate(() => (window as unknown as { draws: number }).draws);
  const idle = await draws();
  await page.waitForTimeout(1500);
  const idleDraws = (await draws()) - idle;
  const frame = await page.evaluate(async () => {
    const w = window as unknown as { draws: number };
    const b = w.draws;
    document.querySelector<HTMLButtonElement>('button[aria-label="Kamera alaphelyzetbe"]')!.click();
    let frames = 0;
    let last = w.draws;
    const t = performance.now();
    while (performance.now() - t < 2500) {
      await new Promise(requestAnimationFrame);
      if (w.draws !== last) {
        frames++;
        last = w.draws;
      }
    }
    return { perFrame: Math.round((w.draws - b) / Math.max(1, frames)), frames };
  });
  const cdp = await page.context().newCDPSession(page);
  const heap = async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    return ((await cdp.send('Runtime.getHeapUsage')) as { usedSize: number }).usedSize / 1e6;
  };
  const cycle = async () => {
    await page.getByRole('button', { name: '2D', exact: true }).click();
    await page.getByRole('button', { name: '3D', exact: true }).click();
    await expect(canvas).toBeVisible();
    await page.waitForTimeout(700);
  };
  for (let i = 0; i < 3; i++) await cycle();
  const a = await heap();
  for (let i = 0; i < 12; i++) await cycle();
  const b = await heap();
  out['3D (300 tárgy, 30 állvány)'] = {
    rajzolasi_hivas_kepkockankent: frame.perFrame,
    tetlen_rajzolas: idleDraws,
    heap_mb: { elotte: Math.round(a), utana_12_valtas: Math.round(b) },
  };
  console.log(JSON.stringify(out['3D (300 tárgy, 30 állvány)']));
  expect(idleDraws).toBe(0);
  expect(frame.perFrame).toBeLessThan(80);
  expect(b - a).toBeLessThan(25);
});
