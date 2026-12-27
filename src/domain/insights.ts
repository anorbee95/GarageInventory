import { compareHu } from './collate';
import type { Inventory } from './inventory';
import { fold } from './search';
import type { HistoryEntry, Item } from './types';

export interface Suggestions {
  categories: string[];
  tags: string[];
  locations: string[];
}
const top = (m: Map<string, number>, n = 3) =>
  [...m]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([k]) => k);

/** Szabályalapú javaslat a korábbi, hasonló nevű tárgyak besorolásából. Nem AI, és soha nem íródik be magától. */
export function suggestFor(inv: Inventory, name: string, categoryId?: string | null): Suggestions {
  const words = fold(name)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);
  const [c, t, l] = [new Map<string, number>(), new Map<string, number>(), new Map<string, number>()];
  const add = (m: Map<string, number>, k: string | null | undefined, w: number) =>
    k && m.set(k, (m.get(k) ?? 0) + w);
  for (const i of inv.data.items) {
    const n = fold(i.name);
    const w =
      words.filter((x) => n.includes(x)).length * 3 + (categoryId && i.category_id === categoryId ? 1 : 0);
    if (!w) continue;
    add(c, i.category_id, w);
    for (const x of i.tag_ids) add(t, x, w);
    for (const s of inv.stockByItem.get(i.id) ?? [])
      if (s.quantity > 0 && s.location_id !== inv.virtual?.id) add(l, s.location_id, w);
  }
  for (const cat of inv.data.categories)
    if (words.some((w) => fold(cat.name).includes(w.slice(0, 5)))) add(c, cat.id, 2);
  return { categories: top(c).filter((x) => x !== categoryId), tags: top(t), locations: top(l) };
}

const STOCK_KINDS = new Set(['adjusted', 'moved', 'allocated', 'returned']);
/** Leggyakrabban használt tárgyak: készletműveletek száma szerint. */
export function frequentItems(
  inv: Inventory,
  history: HistoryEntry[],
  limit = 5,
): { item: Item; count: number }[] {
  const n = new Map<string, number>();
  for (const h of history) if (STOCK_KINDS.has(h.kind)) n.set(h.item_id, (n.get(h.item_id) ?? 0) + 1);
  return top(n, limit + 20)
    .flatMap((id) => {
      const item = inv.item.get(id);
      return item && !item.archived_at ? [{ item, count: n.get(id)! }] : [];
    })
    .slice(0, limit);
}
export type QuickAction = 'item' | 'move' | 'adjust' | 'loan';
export function quickAction(history: HistoryEntry[], mode: 'frequent' | 'last'): QuickAction {
  const map: Partial<Record<HistoryEntry['kind'], QuickAction>> = {
    created: 'item',
    moved: 'move',
    adjusted: 'adjust',
    allocated: 'loan',
  };
  const recent = [...history].sort((a, b) => b.at.localeCompare(a.at)).flatMap((h) => map[h.kind] ?? []);
  if (mode === 'last') return recent[0] ?? 'item';
  const n = new Map<string, number>();
  for (const k of recent.slice(0, 200)) n.set(k, (n.get(k) ?? 0) + 1);
  return (top(n, 1)[0] as QuickAction | undefined) ?? 'item';
}

export interface DashboardStats {
  types: number;
  pieces: number;
  containers: number;
  shelvesUsed: number;
  shelvesFree: number;
  byCategory: { id: string | null; name: string; color: string; types: number; pieces: number }[];
  racks: { id: string; name: string; types: number; used: number; total: number }[];
}
export function dashboard(inv: Inventory): DashboardStats {
  const active = inv.data.items.filter((i) => !i.archived_at && inv.available(i.id) > 0);
  const cats = new Map<string | null, DashboardStats['byCategory'][number]>();
  let pieces = 0;
  for (const i of active) {
    const q = inv.available(i.id);
    pieces += q;
    const own = i.category_id ? inv.category.get(i.category_id) : undefined;
    const c = own?.parent_id ? inv.category.get(own.parent_id) : own; // főkategóriára összesítve
    const row = cats.get(c?.id ?? null) ?? {
      id: c?.id ?? null,
      name: c?.name ?? 'Nincs kategória',
      color: c?.color ?? '#8D98A8',
      types: 0,
      pieces: 0,
    };
    row.types++;
    row.pieces += q;
    cats.set(row.id, row);
  }
  const racks = inv.data.locations.filter((l) => l.kind === 'rack').sort((a, b) => compareHu(a.code, b.code));
  const rows = racks.map((r) => {
    const shelves = inv.children.get(r.id) ?? [];
    return {
      id: r.id,
      name: r.name,
      types: inv.summary(r.id).types,
      used: shelves.filter((s) => !inv.isEmpty(s.id)).length,
      total: shelves.length,
    };
  });
  const used = rows.reduce((n, r) => n + r.used, 0);
  return {
    types: active.length,
    pieces,
    containers: inv.data.locations.filter((l) => l.kind === 'container').length,
    shelvesUsed: used,
    shelvesFree: rows.reduce((n, r) => n + r.total, 0) - used,
    byCategory: [...cats.values()].sort((a, b) => b.types - a.types),
    racks: rows,
  };
}

export interface DataIssue {
  kind: 'negative' | 'missing_location' | 'hierarchy' | 'duplicate' | 'no_stock';
  text: string;
  itemId?: string;
  locationId?: string;
}
/** Csak jelez; semmit nem javít automatikusan. */
export function checkData(inv: Inventory): DataIssue[] {
  const out: DataIssue[] = [];
  for (const s of inv.data.stock) {
    const name = inv.item.get(s.item_id)?.name ?? s.item_id;
    if (s.quantity < 0 || !Number.isInteger(s.quantity))
      out.push({
        kind: 'negative',
        text: `${name}: érvénytelen darabszám (${s.quantity})`,
        itemId: s.item_id,
      });
    const l = inv.location.get(s.location_id);
    if (!l || l.kind === 'rack')
      out.push({ kind: 'missing_location', text: `${name}: hibás vagy hiányzó hely`, itemId: s.item_id });
  }
  for (const l of inv.data.locations) {
    const up = inv.ancestors(l.id);
    const orphan = l.parent_id && !inv.location.get(l.parent_id);
    if (orphan || up.length >= 10 || up.filter((x) => x.kind === 'container').length > 2)
      out.push({ kind: 'hierarchy', text: `${l.name} (${l.code}): hibás helyhierarchia`, locationId: l.id });
  }
  const names = new Map<string, Item[]>();
  for (const i of inv.data.items) {
    if (!inv.stockByItem.get(i.id)?.length && !inv.openByItem.get(i.id)?.length)
      out.push({ kind: 'no_stock', text: `${i.name}: nincs megadott helye`, itemId: i.id });
    if (!i.archived_at) names.set(fold(i.name), [...(names.get(fold(i.name)) ?? []), i]);
  }
  for (const g of names.values())
    if (g.length > 1)
      out.push({ kind: 'duplicate', text: `${g[0]!.name}: ${g.length} azonos nevű tárgy`, itemId: g[0]!.id });
  return out;
}
