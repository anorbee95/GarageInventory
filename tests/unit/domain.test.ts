import { describe, expect, it } from 'vitest';
import { DomainError, errorText, toMessage } from '@/domain/errors';
import {
  accessPoint,
  doorRect,
  findPath,
  footprint,
  overlaps,
  snap,
  validateLayout,
} from '@/domain/geometry';
import { checkData, dashboard, frequentItems, quickAction, suggestFor } from '@/domain/insights';
import { compareLocations, Inventory } from '@/domain/inventory';
import { parseQr, qrUrl } from '@/domain/qr';
import { distance, SearchIndex } from '@/domain/search';
import { defaultTemplate, duplicateObject, emptyTemplate, freeCode, newRack } from '@/domain/templates';
import {
  exportRows,
  guessMapping,
  importOperations,
  parseCsv,
  parseDate,
  readImport,
  safeCell,
  templateRows,
  toCsv,
  unsafeCell,
  validateRow,
} from '@/domain/transfer';
import { demoOperations, removeDemo } from '@/domain/demo';
import { boxOp, id, itemOp, world } from '../helpers/world';

describe('TEST-LAY geometria', () => {
  it('az alapsablon a specifikáció szerinti: 2500×4000, 3+4 állvány, 35 polc, ajtó a B1 fölött a bal falon', () => {
    const t = defaultTemplate(id);
    expect(validateLayout(t)).toEqual([]);
    const racks = t.objects.filter((o) => o.kind === 'rack');
    expect(racks.map((r) => r.code)).toEqual(['B1', 'B2', 'B3', 'J1', 'J2', 'J3', 'J4']);
    expect(racks.flatMap((r) => r.shelves)).toHaveLength(35);
    expect(footprint(racks[2]!)).toEqual({ x: 0, y: 3100, w: 400, d: 900 }); // alulra igazítva: 4000 mm-nél ér véget
    const door = doorRect(t.objects[0]!, t.room);
    expect(door.x).toBe(0);
    expect(door.y + door.d).toBeLessThan(footprint(racks[0]!).y);
    expect(footprint(racks[3]!).x - 400).toBe(1700); // középfolyosó
    expect(racks[0]!.shelves.map((s) => s.height_mm)).toEqual([200, 600, 1000, 1400, 1800]);
  });
  it('hibák: átfedés, kilógás, polc, kód', () => {
    const t = defaultTemplate(id);
    const mod = (i: number, p: object) =>
      validateLayout({ ...t, objects: t.objects.map((o, n) => (n === i ? { ...o, ...p } : o)) }).map(
        (x) => x.code,
      );
    expect(mod(1, { y_mm: 1500 })).toContain('layout_overlap');
    expect(mod(3, { y_mm: 3200 })).toContain('out_of_room');
    expect(mod(0, { wall: 'top', x_mm: 2000 })).toContain('out_of_room');
    expect(mod(1, { height_mm: 1000 })).toContain('invalid_shelves');
    expect(mod(1, { shelves: [] })).toContain('invalid_shelves');
    expect(mod(1, { code: 'j1' })).toContain('code_taken');
    expect(mod(1, { code: ' ' })).toContain('invalid_layout');
    expect(overlaps({ x: 0, y: 0, w: 10, d: 10 }, { x: 10, y: 0, w: 10, d: 10 })).toBe(false); // érintkezés nem átfedés
    expect([snap(123, 50), snap(126, 50), snap(123.4, null)]).toEqual([100, 150, 123]);
    for (const wall of ['right', 'bottom'] as const)
      expect(doorRect({ wall, x_mm: 0, y_mm: 0, width_mm: 800 }, t.room)).toBeTruthy();
  });
  it('TEST-LAY-012 útvonal: van, nincs, nincs ajtó', () => {
    const t = defaultTemplate(id);
    const j4 = t.objects.find((o) => o.code === 'J4')!;
    const p = findPath(t, j4.id)!;
    expect(p.length).toBeGreaterThan(1);
    expect(p[0]!.x).toBeLessThan(100);
    expect(findPath({ ...t, objects: t.objects.slice(1) }, j4.id)).toBeNull();
    expect(findPath(t, id())).toBeNull();
    const wall = { ...newRack(id, 'W', 'Fal'), x_mm: 400, y_mm: 1500, width_mm: 1700, depth_mm: 100 };
    expect(
      findPath(
        {
          ...t,
          objects: [...t.objects.filter((o) => o.code !== 'B1'), { ...wall, x_mm: 0, width_mm: 2100 }],
        },
        j4.id,
      ),
    ).toBeNull();
    expect(
      findPath(
        { ...t, objects: t.objects.map((o) => (o.id === j4.id ? { ...o, rotation: 90 as const } : o)) },
        j4.id,
      ),
    ).toBeNull(); // a falnak néz
    for (const rotation of [0, 180])
      expect(accessPoint({ x_mm: 1000, y_mm: 1000, width_mm: 900, depth_mm: 400, rotation })).toEqual({
        x: 1450,
        y: rotation ? 650 : 1750,
      });
  });
  it('másolat új azonosítókkal, szabad kód', () => {
    const r = newRack(id, 'A1', 'Állvány');
    const c = duplicateObject(r, id, 'A2');
    expect(c.shelves[0]).toMatchObject({ code: 'A2-P1' });
    expect(new Set([r.id, c.id, ...r.shelves.map((s) => s.id), ...c.shelves.map((s) => s.id)]).size).toBe(12);
    expect(freeCode('A', ['a1', 'A2'])).toBe('A3');
    expect(emptyTemplate().objects).toEqual([]);
  });
});
describe('TEST-UX-003/004 keresés', () => {
  it('ékezet, kategória, hely, doboz, megjegyzés, elgépelés, rendezés, rejtett nulla', async () => {
    const w = await world();
    const box = boxOp(w.loc('J2-P1'), 'D001', { name: 'Kék láda' });
    await w.run(box);
    const f = id(),
      tag = id();
    await w.run({
      type: 'field.save',
      payload: { id: f, base_version: 0, category_id: null, name: 'Menet', position: 1 },
    });
    await w.run({ type: 'tag.save', payload: { id: tag, base_version: 0, name: 'eladó', color: '#000000' } });
    const mk = [
      itemOp('Fúrógép', w.loc('B1-P1'), 1, { category_id: w.cats[0]!.id }),
      itemOp('Fúrószár', box.payload.id, 12, { custom: { [f]: 'M8' }, tag_ids: [tag] }),
      itemOp('Hosszabbító', w.loc('B2-P1'), 3, { category_id: w.cats[1]!.id, note: 'piros' }),
      itemOp('Elfogyott', w.loc('B1-P1'), 0, { condition: 'broken' }),
    ];
    for (const m of mk) await w.run(m);
    await w.run({ type: 'favorite.set', payload: { item_id: mk[0]!.payload.id, on: true } });
    const s = new SearchIndex(await w.inv());
    const n = (q: string, x = {}) => s.search(q, x).map((i) => i.name);
    expect(n('furo')).toEqual(['Fúrógép', 'Fúrószár']);
    expect(n('fúrógép')[0]).toBe('Fúrógép');
    expect(n('kabel')).toEqual(['Hosszabbító']);
    expect(n('kek lada')).toEqual(['Fúrószár']);
    expect(n('m8')).toEqual(['Fúrószár']);
    expect(n('elado')).toEqual(['Fúrószár']);
    expect(n('piros')).toEqual(['Hosszabbító']);
    expect(n('J2-P1')).toEqual(['Fúrószár']);
    expect(n('hoszabito')).toContain('Hosszabbító'); // elgépelés
    expect(n('elfogyott')).toEqual([]);
    expect(n('elfogyott', { includeZero: true })).toEqual(['Elfogyott']);
    expect(n('', { sort: 'quantity' })[0]).toBe('Fúrószár');
    expect(n('', { sort: 'date' })[0]).toBe('Hosszabbító');
    expect(n('', { sort: 'location' })[0]).toBe('Fúrógép');
    expect(n('', { favorite: true })).toEqual(['Fúrógép']);
    expect(n('', { locationId: w.loc('J2') })).toEqual(['Fúrószár']);
    expect(n('', { categoryId: w.cats[1]!.id, availability: 'available' })).toEqual(['Hosszabbító']);
    expect(n('', { tagIds: [tag] })).toEqual(['Fúrószár']);
    expect(n('', { availability: 'zero', condition: 'broken' })).toEqual(['Elfogyott']);
    expect(n('', { availability: 'loan' })).toEqual([]);
    expect(s.suggest('fu')).toHaveLength(2);
    expect(s.suggest('f')).toEqual([]);
    expect(s.similar('furogep').map((i) => i.name)).toEqual(['Fúrógép']);
    expect(s.similar('Hosszabító').map((i) => i.name)).toEqual(['Hosszabbító']);
    expect(s.similar('ab')).toEqual([]);
    expect(distance('alma', 'álma')).toBe(1);
  });
});
describe('TEST-DASH javaslat, statisztika, ellenőrzés', () => {
  it('kölcsönadott tárgy nem tűnik el, javaslat legfeljebb 3, virtuális helyet nem ajánl', async () => {
    const w = await world();
    const a = itemOp('Kábel HDMI', w.loc('B1-P1'), 1, { category_id: w.cats[1]!.id });
    await w.run(a);
    await w.run(itemOp('Kábel USB', w.loc('VAR'), 2, { category_id: w.cats[1]!.id }));
    await w.run({
      type: 'allocation.create',
      payload: {
        id: id(),
        item_id: a.payload.id,
        location_id: w.loc('B1-P1'),
        kind: 'loan',
        quantity: 1,
        person: 'B',
        note: '',
        start_date: '2026-01-01',
        due_date: null,
      },
    });
    const inv = await w.inv();
    expect(inv.matches(inv.item.get(a.payload.id)!, {})).toBe(true);
    expect(inv.allocated(a.payload.id, 'loan')).toBe(1);
    expect(suggestFor(inv, 'HDMI kábel új')).toMatchObject({ categories: [w.cats[1]!.id], locations: [] });
    expect(suggestFor(inv, 'xy')).toEqual({ categories: [], tags: [], locations: [] });
    expect(suggestFor(inv, 'szerszám', w.cats[1]!.id).categories).toEqual([w.cats[0]!.id]);
    const d = dashboard(inv);
    expect(d).toMatchObject({ types: 1, pieces: 2, shelvesUsed: 0, shelvesFree: 35 });
    expect(d.byCategory[0]).toMatchObject({ name: 'Kábelek', pieces: 2 });
    const h = await w.s.all('history');
    expect(frequentItems(inv, h)).toEqual([{ item: inv.item.get(a.payload.id), count: 1 }]);
    expect([
      quickAction(h, 'last'),
      quickAction(h, 'frequent'),
      quickAction([], 'last'),
      quickAction([], 'frequent'),
    ]).toEqual(['loan', 'item', 'item', 'item']);
    expect(checkData(inv)).toEqual([]);
    expect([
      inv.isEmpty(w.loc('B1')),
      inv.categoryName(null),
      inv.categoryTree().length,
      inv.storages()[0]!.kind,
    ]).toEqual([true, 'Nincs kategória', 3, 'shelf']);
    expect(compareLocations(inv.location.get(w.loc('B1'))!, inv.location.get(w.loc('J1'))!)).toBeLessThan(0);
  });
  it('sérült adatot jelez, de nem javít', async () => {
    const w = await world();
    const a = itemOp('A tárgy', w.loc('B1-P1'), 1);
    await w.run(a);
    await w.run(itemOp('a Tárgy', w.loc('B1-P1'), 1));
    const base = (await w.inv()).data;
    const s = base.stock[0]!;
    const inv = new Inventory({
      ...base,
      stock: [
        { ...s, quantity: -1 },
        { ...s, location_id: 'nincs' },
      ],
      locations: [
        ...base.locations,
        { ...base.locations.find((l) => l.kind === 'shelf')!, id: 'x', parent_id: 'nincs' },
      ],
    });
    expect(new Set(checkData(inv).map((i) => i.kind))).toEqual(
      new Set(['negative', 'missing_location', 'hierarchy', 'duplicate', 'no_stock']),
    );
  });
});
describe('TEST-ADV import és export', () => {
  it('TEST-ADV-013 képletinjektálás ellen véd, visszaolvasva az eredeti', () => {
    for (const v of ['=1+1', '+SUM(A1)', '-2', '@cmd', '\t=x', ' =x', '|calc']) {
      expect(safeCell(v)).toBe(`'${v}`);
      expect(unsafeCell(safeCell(v))).toBe(v);
    }
    for (const v of ['Csavar', '4×40', "it's", '']) expect(unsafeCell(safeCell(v))).toBe(v);
  });
  it('export helyenként és összesítve, a kiadott darab nem duplázódik', async () => {
    const w = await world();
    const i = itemOp('Csavar; "idézett"', w.loc('B1-P1'), 5, {
      condition: 'good',
      purchase_date: '2025-02-03',
    });
    await w.run(i);
    await w.run({
      type: 'stock.move',
      payload: { item_id: i.payload.id, from: w.loc('B1-P1'), to: w.loc('J1-P1'), quantity: 2 },
    });
    await w.run({
      type: 'allocation.create',
      payload: {
        id: id(),
        item_id: i.payload.id,
        location_id: w.loc('B1-P1'),
        kind: 'loan',
        quantity: 1,
        person: 'x',
        note: '',
        start_date: '2026-01-01',
        due_date: null,
      },
    });
    const inv = await w.inv();
    const rows = exportRows(inv, inv.data.items);
    expect(rows).toHaveLength(3);
    expect(rows.slice(1).reduce((n, r) => n + Number(r[9]), 0)).toBe(1);
    expect(exportRows(inv, inv.data.items, false)[1]!.slice(0, 2)).toEqual(['Csavar; "idézett"', 4]);
    const back = parseCsv(toCsv(rows));
    expect(back[1]![0]).toBe('Csavar; "idézett"');
    expect(back[1]).toContain('2025-02-03');
  });
  it('sablon hiba nélkül olvasható; duplikáció, hibák, műveletek', async () => {
    const w = await world();
    const i = itemOp('Meglévő', w.loc('B1-P1'), 1);
    await w.run(i);
    const inv = await w.inv();
    const t = templateRows().map((r) => r.map(String));
    expect(readImport(t.slice(1), guessMapping(t[0]!), inv).map((r) => r.errors)).toEqual([[], []]);
    const head = ['Tárgy', 'Mennyiség', 'Polc', 'Kategória', 'Tags', 'Állapot', 'Dátum'];
    const rows = readImport(
      [
        ['meglévő', '3', 'Bal 1 › 2. polc', '', '', '', ''],
        ['Új', '', 'b1-p1', 'kábelek', 'a, b;a', 'jó', '2025. 1. 2.'],
        ['Új', '4', 'B1-P1', '', '', '', ''],
        ['', '1,5', 'x', 'y', '', 'rozzant', '2025-02-30'],
      ],
      guessMapping(head),
      inv,
    );
    expect(rows[0]).toMatchObject({
      duplicateOf: i.payload.id,
      action: 'increase',
      locationId: w.loc('B1-P2'),
      errors: [],
    });
    expect(rows[1]).toMatchObject({
      quantity: 1,
      categoryId: w.cats[1]!.id,
      condition: 'good',
      purchaseDate: '2025-01-02',
      errors: [],
    });
    expect(rows[3]!.errors).toHaveLength(5);
    expect(() => importOperations(rows, inv, id)).toThrow('invalid_import');
    const ops = importOperations(
      [rows[0]!, rows[1]!, { ...rows[2]!, action: 'increase' }, { ...rows[3]!, action: 'skip' }],
      inv,
      id,
    ).flat();
    expect(ops.map((o) => o.type)).toEqual([
      'stock.adjust',
      'tag.save',
      'tag.save',
      'item.create',
      'stock.adjust',
    ]);
    await w.run({ type: 'batch', payload: { label: 'i', ops } });
    expect((await w.inv()).data.items).toHaveLength(2);
    expect(importOperations([rows[0]!, rows[0]!, rows[0]!], inv, id, 2).map((x) => x.length)).toEqual([2, 1]);
    expect(
      validateRow({
        ...rows[0]!,
        quantity: 0,
        name: 'x'.repeat(121),
        note: 'x'.repeat(4001),
        tags: ['x'.repeat(41)],
      }).errors,
    ).toHaveLength(4);
    expect([parseDate('2024/2/29'), parseDate('29.02.2024'), parseDate('2023-02-29')]).toEqual([
      '2024-02-29',
      null,
      null,
    ]);
  });
  it('TEST-ADV-014 demó törlése nem nyúl saját adathoz', async () => {
    const w = await world();
    await w.run({ type: 'batch', payload: { label: 'd', ops: demoOperations(await w.inv(), id) } });
    let inv = await w.inv();
    expect(inv.data.items).toHaveLength(20);
    const box = inv.data.locations.find((l) => l.is_demo)!;
    const mine = itemOp('Saját', box.id, 1);
    await w.run(mine);
    const loan = inv.data.items[0]!;
    await w.run({
      type: 'allocation.create',
      payload: {
        id: id(),
        item_id: loan.id,
        location_id: inv.stockByItem.get(loan.id)![0]!.location_id,
        kind: 'loan',
        quantity: 1,
        person: 'x',
        note: '',
        start_date: '2026-01-01',
        due_date: null,
      },
    });
    const r = removeDemo(await w.inv());
    expect([r.keptBoxes, r.loans]).toEqual([1, 1]);
    await w.run({ type: 'batch', payload: { label: 'd', ops: r.ops } });
    inv = await w.inv();
    expect(inv.data.items.map((i) => i.name).sort()).toEqual([loan.name, 'Saját'].sort());
    expect(inv.location.has(box.id)).toBe(true);
  });
});
describe('TEST-QR-001 hivatkozás; hibaszövegek', () => {
  it('csak saját formátumot fogad el, domainváltás után is', () => {
    const u = id();
    expect(parseQr(qrUrl('https://garazs.example/', u))).toBe(u);
    expect(parseQr(`http://regi.example/q/${u.toUpperCase()}`)).toBe(u);
    for (const x of [
      '',
      'szöveg',
      `https://a.example/x/${u}`,
      'https://a.example/q/123',
      `javascript:/q/${u}`,
      `https://a.example/q/${u}/x`,
    ])
      expect(parseQr(x), x).toBeNull();
  });
  it('magyar üzenetek, nyers hiba nem szivárog', () => {
    expect(toMessage(new DomainError('active_loan'))).toContain('Kölcsönadott');
    expect(toMessage(new Error('forbidden'))).toContain('jogosultságod');
    expect(toMessage(new Error('Failed to fetch'))).toBe('Nincs kapcsolat a szerverrel.');
    expect([toMessage(new Error('duplicate key value')), toMessage(null), errorText(undefined)]).toEqual(
      Array(3).fill('Váratlan hiba történt. Próbáld újra.'),
    );
  });
});
