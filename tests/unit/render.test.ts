import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { qrUrl } from '@/domain/qr';
import {
  DEFAULT_DESIGN,
  fitText,
  isTooSmall,
  labelsPdf,
  labelSvg,
  layoutLabel,
  matrix,
  qrPath,
  QUIET,
  sheetCapacity,
  SIZES,
} from '@/features/label-render';
import {
  anchorOf,
  arrange,
  CAMERA_MS,
  focusPose,
  freeDepth,
  homePose,
  SLOTS,
  surfaces,
  toWorld,
  frameOf,
} from '@/features/three/arrange';
import { MODEL_NAMES, modelFor } from '@/features/three/models';
import { ICONS, searchIcons } from '@/ui/icons';
import { boxOp, id, itemOp, world } from '../helpers/world';

const label = {
  url: qrUrl('https://garazs.example', id()),
  code: 'B1-P3',
  name: 'Bal 1 › 3. polc őűŐŰ',
  type: 'Műanyag doboz',
};
const approx = (t: { pt: number }) => (s: string) => (s.length * t.pt * 0.55 * 25.4) / 72;
describe('TEST-QR-003/004/005 címkék', () => {
  it('minden méretben belefér a QR és a 4 modulnyi csendes zóna, a szöveg nem lóg rá', () => {
    for (const s of [...SIZES, { width: 25, height: 25 }, { width: 100, height: 40 }]) {
      const d = { ...DEFAULT_DESIGN, ...s };
      const p = layoutLabel(d, label, approx);
      expect(p.qr.x + p.qr.size).toBeLessThanOrEqual(d.width);
      expect(p.qr.y + p.qr.size).toBeLessThanOrEqual(d.height);
      expect(p.module * (matrix(label.url).length + 2 * QUIET)).toBeCloseTo(p.qr.size);
      if (p.text.center) expect(p.text.y).toBeGreaterThanOrEqual(p.qr.y + p.qr.size - 1e-6);
      else expect(p.text.x).toBeGreaterThanOrEqual(p.qr.x + p.qr.size - 1e-6);
      expect(p.lines.length).toBeGreaterThan(0);
    }
    expect(isTooSmall({ ...DEFAULT_DESIGN, width: 15, height: 15 }, label)).toBe(true);
    expect(isTooSmall(DEFAULT_DESIGN, label)).toBe(false);
    const bare = layoutLabel(
      { ...DEFAULT_DESIGN, showBrand: false, showCode: false, showName: false, showType: false },
      label,
    );
    expect([bare.lines, bare.qr.size]).toEqual([[], 28]);
  });
  it('az útvonal pontosan a kódmátrixot fedi le', () => {
    const m = matrix(label.url);
    const seen = m.map((r) => r.map(() => false));
    for (const [, x, y, n] of qrPath(label.url).matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g))
      for (let i = 0; i < Number(n); i++) seen[Number(y) - QUIET]![Number(x) + i - QUIET] = true;
    expect(seen).toEqual(m);
  });
  it('SVG valós mm méret, escape-elt szöveg', () => {
    const s = labelSvg(DEFAULT_DESIGN, { ...label, name: '<b>"&' }, approx);
    expect(s).toContain('width="50mm" height="30mm" viewBox="0 0 50 30"');
    expect(s).not.toContain('<b>');
    expect(fitText('Nagyon hosszú név', 5, (x) => x.length)).toBe('Nagy…');
    expect(fitText('rövid', 5, (x) => x.length)).toBe('rövid');
  });
  it('PDF magyar betűkkel, A4 lapozás, túl nagy címke hiba', async () => {
    const fonts = {
      regular: Uint8Array.from(readFileSync('public/fonts/Inter-Regular.ttf')),
      bold: Uint8Array.from(readFileSync('public/fonts/Inter-Bold.ttf')),
    };
    const cap = sheetCapacity(DEFAULT_DESIGN, { margin: 10, gap: 2, copies: 1 });
    expect(cap).toEqual({ cols: 3, rows: 8 });
    const pdf = await PDFDocument.load(
      await labelsPdf(Array(13).fill(label), DEFAULT_DESIGN, { margin: 10, gap: 2, copies: 2 }, fonts),
    );
    expect(pdf.getPageCount()).toBe(2);
    await expect(
      labelsPdf([label], { ...DEFAULT_DESIGN, width: 300 }, { margin: 10, gap: 2, copies: 1 }, fonts),
    ).rejects.toThrow('label_too_big');
  });
});
describe('TEST-3D elrendezés', () => {
  it('15–25 modell, 100+ kereshető ikon, automatikus és felülírt modell', async () => {
    expect(Object.keys(MODEL_NAMES).length).toBeGreaterThanOrEqual(15);
    expect(Object.keys(MODEL_NAMES).length).toBeLessThanOrEqual(25);
    const glb = readFileSync('public/models/garage-models.glb').toString('latin1');
    for (const m of Object.keys(MODEL_NAMES)) expect(glb).toContain(`"name":"${m}"`);
    expect(Object.keys(ICONS).length).toBeGreaterThanOrEqual(100);
    expect(searchIcons('kábel')).toContain('cable');
    expect(searchIcons('FENYO')).toContain('tree-pine');
    const w = await world();
    const mk = [
      itemOp('Lapos csavarhúzó', w.loc('B1-P1')),
      itemOp('Valami', w.loc('B1-P1'), 1, { category_id: w.cats[0]!.id }),
      itemOp('Kalapács', w.loc('B1-P1'), 1, { model_override: 'ball' }),
      itemOp('Ismeretlen', w.loc('B1-P1'), 1, { model_override: 'nincs' }),
    ];
    for (const m of mk) await w.run(m);
    const inv = await w.inv();
    expect(mk.map((m) => modelFor(inv, inv.item.get(m.payload.id)!))).toEqual([
      'screwdriver',
      'wrench',
      'ball',
      'box',
    ]);
  });
  it('rendezett helyek a polcon belül, túlcsordulás +N, közös koordináták a 2D-vel', async () => {
    const w = await world();
    for (let n = 0; n < SLOTS + 3; n++) await w.run(itemOp(`T${n}`, w.loc('J1-P2')));
    const b = boxOp(w.loc('J1-P1'), 'D001');
    await w.run(b);
    const inv = await w.inv();
    const a = arrange(inv, w.template);
    expect(a.items).toHaveLength(SLOTS);
    expect(a.overflow.get(w.loc('J1-P2'))).toBe(3);
    for (const i of a.items) {
      expect(i.pos[0]).toBeGreaterThan(2.1);
      expect(i.pos[0]).toBeLessThan(2.5);
      expect(i.pos[2]).toBeGreaterThan(0.15);
      expect(i.pos[2]).toBeLessThan(1.05);
    }
    expect(new Set(a.items.map((i) => i.pos.map((x) => x.toFixed(3)).join())).size).toBe(SLOTS); // nincs egymásban
    expect(a.boxes[0]!.location.id).toBe(b.payload.id);
    expect(surfaces(w.template)).toHaveLength(35);
    expect(anchorOf(inv, b.payload.id)).toEqual({ top: w.loc('J1'), surface: w.loc('J1-P1') });
    expect([anchorOf(inv, w.loc('VAR')), anchorOf(inv, 'nincs')]).toEqual([null, null]);
  });
  it('kamera: a teljes garázs látszik álló és fekvő képernyőn, a fókusz a nyitott oldalról néz', () => {
    const t = { ...w0.template };
    for (const mode of ['iso', 'top', 'perspective'] as const) {
      const [tall, wide] = [homePose(t, mode, 0.5), homePose(t, mode, 1.8)];
      const dist = (p: typeof tall) => Math.hypot(...p.position.map((x, i) => x - p.target[i]!));
      expect(dist(tall)).toBeGreaterThan(dist(wide));
    }
    const b1 = t.objects.find((o) => o.code === 'B1')!;
    const j1 = t.objects.find((o) => o.code === 'J1')!;
    expect(CAMERA_MS).toBeGreaterThanOrEqual(350);
    expect(CAMERA_MS).toBeLessThanOrEqual(600);
    expect(freeDepth(t, b1)).toBeCloseTo(1.7);
    expect(focusPose(t, b1.id, null, 1)!.position[0]).toBeGreaterThan(0.4);
    expect(focusPose(t, j1.id, j1.shelves[0]!.id, 1)!.position[0]).toBeLessThan(2.1);
    expect(focusPose(t, t.objects[0]!.id, null, 1)).toBeNull();
    const f = frameOf(b1);
    expect(toWorld(f, [0, 0, f.d / 2])[0]).toBeCloseTo(0.4); // a bal állvány eleje a folyosó felé néz
  });
});
let w0: Awaited<ReturnType<typeof world>>;
import { beforeAll } from 'vitest';
beforeAll(async () => {
  w0 = await world();
});
