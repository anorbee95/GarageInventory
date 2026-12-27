import Papa from 'papaparse';
import type { Inventory } from './inventory';
import type { SimpleOp } from './operations';
import { fold } from './search';
import { t } from './texts';
import type { Condition, Item } from './types';

export const COLUMNS = [
  'Név',
  'Darab',
  'Hely',
  'Helyazonosító',
  'Kategória',
  'Címkék',
  'Állapot',
  'Vásárlás dátuma',
  'Megjegyzés',
] as const;
export type Column = (typeof COLUMNS)[number];
export type Cell = string | number;

/** Táblázatkezelőben képletként induló szöveg elé aposztróf kerül (CSV/XLSX képletinjektálás ellen). */
export function safeCell(v: string): string {
  return /^[\s]*[=+\-@\t\r|]/.test(v) ? `'${v}` : v;
}
/** Importkor az általunk tett védő aposztróf eltávolítása. */
export const unsafeCell = (v: string) => (/^'[\s]*[=+\-@\t\r|]/.test(v) ? v.slice(1) : v);

export function exportRows(inv: Inventory, items: Item[], perLocation = true): Cell[][] {
  const customs = inv.data.fields.filter((f) => items.some((i) => i.custom[f.id]));
  const head = [
    ...COLUMNS,
    'Kölcsönben',
    'Használatban',
    'Hiányzik',
    ...customs.map((f) => safeCell(f.name)),
  ];
  const rows: Cell[][] = [];
  for (const i of items) {
    const stock = inv.stockByItem.get(i.id) ?? [];
    const base = (qty: number, loc: string, code: string, first: boolean): Cell[] => [
      safeCell(i.name),
      qty,
      safeCell(loc),
      safeCell(code),
      i.category_id ? safeCell(inv.categoryName(i.category_id)) : '',
      safeCell(
        i.tag_ids
          .map((x) => inv.tag.get(x)?.name ?? '')
          .filter(Boolean)
          .join(', '),
      ),
      i.condition ? t.conditions[i.condition] : '',
      i.purchase_date ?? '',
      safeCell(i.note),
      // Helyenkénti sornál a kiadott darab csak az első sorban szerepel, hogy ne adódjon össze többször.
      ...(['loan', 'in_use', 'missing'] as const).map((k) => (first ? inv.allocated(i.id, k) : 0)),
      ...customs.map((f) => safeCell(i.custom[f.id] ?? '')),
    ];
    if (perLocation && stock.length)
      stock.forEach((s, n) =>
        rows.push(
          base(s.quantity, inv.path(s.location_id), inv.location.get(s.location_id)?.code ?? '', n === 0),
        ),
      );
    else
      rows.push(
        base(
          inv.available(i.id),
          stock.map((s) => inv.path(s.location_id)).join('; '),
          stock.map((s) => inv.location.get(s.location_id)?.code ?? '').join('; '),
          true,
        ),
      );
  }
  return [head, ...rows];
}
/** Magyar Excel-barát CSV: pontosvessző és UTF-8 BOM. */
export const toCsv = (rows: Cell[][]) => `\uFEFF${Papa.unparse(rows, { delimiter: ';', newline: '\r\n' })}`;
export function parseCsv(text: string): string[][] {
  return Papa.parse<string[]>(text.replace(/^\uFEFF/, ''), { skipEmptyLines: 'greedy' }).data;
}
export const templateRows = (): Cell[][] => [
  [...COLUMNS],
  [
    'Csavarhúzó PH2',
    2,
    'Bal 1 › 3. polc',
    'B1-P3',
    'Szerszámok',
    'kézi, csavarozás',
    'Jó',
    '2025-03-14',
    'Piros nyelű',
  ],
  ['Facsavar 4×40', 150, 'Jobb 2 › 1. polc', 'J2-P1', 'Csavarok', '', 'Új', '', 'Darabra számolva'],
];

export type Mapping = Partial<Record<Column, number>>;
const ALIASES: Record<Column, string[]> = {
  Név: ['nev', 'name', 'megnevezes', 'targy', 'cikk'],
  Darab: ['darab', 'db', 'mennyiseg', 'keszlet', 'quantity', 'qty'],
  Hely: ['hely', 'tarolohely', 'location', 'polc'],
  Helyazonosító: ['helyazonosito', 'helykod', 'kod', 'azonosito', 'location code'],
  Kategória: ['kategoria', 'category', 'tipus'],
  Címkék: ['cimkek', 'cimke', 'tags', 'tag'],
  Állapot: ['allapot', 'condition'],
  'Vásárlás dátuma': ['vasarlas datuma', 'vasarlas', 'datum', 'purchase date', 'date'],
  Megjegyzés: ['megjegyzes', 'note', 'notes', 'leiras'],
};
export function guessMapping(header: string[]): Mapping {
  const h = header.map((x) => fold(x));
  const out: Mapping = {};
  for (const c of COLUMNS) {
    const i = h.findIndex((x) => ALIASES[c].includes(x));
    if (i >= 0) out[c] = i;
  }
  return out;
}
export interface ImportRow {
  line: number;
  name: string;
  quantity: number;
  locationId: string | null;
  locationText: string;
  categoryId: string | null;
  categoryText: string;
  tags: string[];
  condition: Condition | null;
  purchaseDate: string | null;
  note: string;
  duplicateOf: string | null;
  action: 'create' | 'increase' | 'skip';
  errors: string[];
}
export function parseDate(v: string): string | null {
  const m = /^(\d{4})[-./]\s?(\d{1,2})[-./]\s?(\d{1,2})\.?$/.exec(v.trim());
  if (!m) return null;
  const iso = `${m[1]}-${m[2]!.padStart(2, '0')}-${m[3]!.padStart(2, '0')}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? null : iso;
}
export function validateRow(r: ImportRow): ImportRow {
  const errors: string[] = [];
  if (!r.name.trim()) errors.push('Hiányzik a név');
  if (r.name.length > 120) errors.push('A név legfeljebb 120 karakter lehet');
  if (!Number.isInteger(r.quantity) || r.quantity < 0 || r.quantity > 1_000_000)
    errors.push('A darabszám nem érvényes egész szám');
  if (r.note.length > 4000) errors.push('Túl hosszú a megjegyzés');
  if (r.tags.some((x) => x.length > 40)) errors.push('Túl hosszú címke');
  if (!r.locationId) errors.push('Válassz helyet');
  if (r.action === 'increase' && r.quantity === 0) errors.push('Növeléshez legalább 1 darab kell');
  return { ...r, errors };
}
export function readImport(rows: string[][], map: Mapping, inv: Inventory): ImportRow[] {
  const get = (r: string[], c: Column) =>
    map[c] === undefined ? '' : unsafeCell(String(r[map[c]] ?? '')).trim();
  const codes = new Map(inv.data.locations.filter((l) => l.kind !== 'rack').map((l) => [fold(l.code), l.id]));
  const paths = new Map(
    inv.data.locations.filter((l) => l.kind !== 'rack').map((l) => [fold(inv.path(l.id)), l.id]),
  );
  const cats = new Map(
    inv.data.categories.flatMap(
      (c) =>
        [
          [fold(inv.categoryName(c.id)), c.id],
          [fold(c.name), c.id],
        ] as [string, string][],
    ),
  );
  const conditions = new Map(Object.entries(t.conditions).map(([k, v]) => [fold(v), k as Condition]));
  const names = new Map(inv.data.items.map((i) => [fold(i.name), i.id]));
  return rows.map((r, n) => {
    const q = get(r, 'Darab');
    const [loc, code, cat, cond, date, name] = [
      get(r, 'Hely'),
      get(r, 'Helyazonosító'),
      get(r, 'Kategória'),
      get(r, 'Állapot'),
      get(r, 'Vásárlás dátuma'),
      get(r, 'Név'),
    ];
    const dup = names.get(fold(name)) ?? null;
    const row = validateRow({
      line: n + 2,
      name,
      quantity: q === '' ? 1 : /^\d+$/.test(q.replace(/\s/g, '')) ? Number(q.replace(/\s/g, '')) : NaN,
      locationId: codes.get(fold(code)) ?? codes.get(fold(loc)) ?? paths.get(fold(loc)) ?? null,
      locationText: code || loc,
      categoryId: cats.get(fold(cat)) ?? null,
      categoryText: cat,
      tags: get(r, 'Címkék')
        .split(/[,;]/)
        .map((x) => x.trim())
        .filter(Boolean),
      condition: conditions.get(fold(cond)) ?? null,
      purchaseDate: parseDate(date),
      note: get(r, 'Megjegyzés'),
      duplicateOf: dup,
      action: dup ? 'increase' : 'create',
      errors: [],
    });
    if (date && !row.purchaseDate) row.errors.push(`Érvénytelen dátum: ${date}`);
    if (cond && !row.condition) row.errors.push(`Ismeretlen állapot: ${cond}`);
    return row;
  });
}
/** Jóváhagyott sorokból műveletek, legfeljebb `size` elemű atomi csomagokban. Hibás sort nem enged át. */
export function importOperations(
  rows: ImportRow[],
  inv: Inventory,
  id: () => string,
  size = 200,
): SimpleOp[][] {
  const ops: SimpleOp[] = [];
  const tags = new Map(inv.data.tags.map((x) => [fold(x.name), x.id]));
  const created = new Map<string, string>();
  for (const r of rows) {
    if (r.action === 'skip') continue;
    if (r.errors.length || !r.locationId) throw new Error('invalid_import');
    const existing = r.duplicateOf ?? created.get(fold(r.name)) ?? null;
    if (r.action === 'increase' && existing) {
      ops.push({
        type: 'stock.adjust',
        payload: { item_id: existing, location_id: r.locationId, delta: r.quantity },
      });
      continue;
    }
    const tag_ids = [
      ...new Set(
        r.tags.map((name) => {
          let x = tags.get(fold(name));
          if (!x) {
            x = id();
            tags.set(fold(name), x);
            ops.push({ type: 'tag.save', payload: { id: x, base_version: 0, name, color: '#8D98A8' } });
          }
          return x;
        }),
      ),
    ];
    const itemId = id();
    created.set(fold(r.name), itemId);
    ops.push({
      type: 'item.create',
      payload: {
        id: itemId,
        name: r.name,
        category_id: r.categoryId,
        note: r.note,
        purchase_date: r.purchaseDate,
        condition: r.condition,
        icon_override: null,
        color_override: null,
        model_override: null,
        size_hint: 'M',
        custom: {},
        tag_ids,
        stock: [{ location_id: r.locationId, quantity: r.quantity }],
      },
    });
  }
  return Array.from({ length: Math.ceil(ops.length / size) }, (_, i) => ops.slice(i * size, (i + 1) * size));
}
