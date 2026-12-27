import { compareHu } from './collate';
import { pathName } from './reducer';
import type { Allocation, Category, FieldDef, Item, ItemFilters, Location, Stock, Tag } from './types';

export interface InventoryData {
  items: Item[];
  stock: Stock[];
  locations: Location[];
  categories: Category[];
  tags: Tag[];
  fields: FieldDef[];
  allocations: Allocation[];
  favorites: Set<string>;
}
const push = <K, V>(m: Map<K, V[]>, k: K, v: V) => {
  const a = m.get(k);
  if (a) a.push(v);
  else m.set(k, [v]);
};

/** Olvasási index a készlet fölött. Változatlan adat mellett memoizálható. */
export class Inventory {
  readonly item = new Map<string, Item>();
  readonly location = new Map<string, Location>();
  readonly children = new Map<string, Location[]>();
  readonly category = new Map<string, Category>();
  readonly tag = new Map<string, Tag>();
  readonly field = new Map<string, FieldDef>();
  readonly stockByItem = new Map<string, Stock[]>();
  readonly stockByLocation = new Map<string, Stock[]>();
  readonly openByItem = new Map<string, Allocation[]>();
  readonly virtual: Location | undefined;
  private readonly paths = new Map<string, string>();

  constructor(readonly data: InventoryData) {
    for (const i of data.items) this.item.set(i.id, i);
    for (const c of data.categories) this.category.set(c.id, c);
    for (const t of data.tags) this.tag.set(t.id, t);
    for (const f of data.fields) this.field.set(f.id, f);
    for (const l of data.locations) this.location.set(l.id, l);
    for (const l of [...data.locations].sort(compareLocations))
      if (l.parent_id) push(this.children, l.parent_id, l);
    for (const s of data.stock) {
      push(this.stockByItem, s.item_id, s);
      push(this.stockByLocation, s.location_id, s);
    }
    for (const a of data.allocations) if (!a.closed_at) push(this.openByItem, a.item_id, a);
    this.virtual = data.locations.find((l) => l.kind === 'virtual');
  }
  ancestors(id: string): Location[] {
    const out: Location[] = [];
    for (
      let l = this.location.get(id);
      l && out.length < 10;
      l = l.parent_id ? this.location.get(l.parent_id) : undefined
    )
      out.unshift(l);
    return out;
  }
  path(id: string): string {
    let p = this.paths.get(id);
    if (p === undefined) this.paths.set(id, (p = this.ancestors(id).map(pathName).join(' › ')));
    return p;
  }
  /** A hely és minden alatta lévő hely azonosítója. */
  subtree(id: string): Set<string> {
    const out = new Set([id]);
    for (const x of out) for (const c of this.children.get(x) ?? []) out.add(c.id);
    return out;
  }
  available(itemId: string): number {
    return (this.stockByItem.get(itemId) ?? []).reduce((n, s) => n + s.quantity, 0);
  }
  allocated(itemId: string, kind?: Allocation['kind']): number {
    return (this.openByItem.get(itemId) ?? []).reduce(
      (n, a) => n + (!kind || a.kind === kind ? a.quantity : 0),
      0,
    );
  }
  /** Közvetlenül az adott helyen lévő, látható tárgyak. */
  contents(locationId: string, includeZero = false): { item: Item; quantity: number }[] {
    return (this.stockByLocation.get(locationId) ?? [])
      .filter((s) => includeZero || s.quantity > 0)
      .flatMap((s) => {
        const item = this.item.get(s.item_id);
        return item && (includeZero || !item.archived_at) ? [{ item, quantity: s.quantity }] : [];
      })
      .sort((a, b) => compareHu(a.item.name, b.item.name));
  }
  summary(locationId: string): { types: number; pieces: number; containers: number } {
    const types = new Set<string>();
    let pieces = 0;
    let containers = 0;
    for (const id of this.subtree(locationId)) {
      if (id !== locationId && this.location.get(id)?.kind === 'container') containers++;
      for (const { item, quantity } of this.contents(id)) {
        types.add(item.id);
        pieces += quantity;
      }
    }
    return { types: types.size, pieces, containers };
  }
  isEmpty(locationId: string): boolean {
    const s = this.summary(locationId);
    return !s.types && !s.containers;
  }
  storages(): Location[] {
    return this.data.locations
      .filter((l) => l.kind !== 'rack')
      .sort((a, b) => compareHu(this.path(a.id), this.path(b.id)));
  }
  icon(i: Item): string {
    return (
      i.icon_override ?? (i.category_id ? this.category.get(i.category_id)?.icon : undefined) ?? 'package'
    );
  }
  color(i: Item): string {
    return (
      i.color_override ?? (i.category_id ? this.category.get(i.category_id)?.color : undefined) ?? '#8D98A8'
    );
  }
  categoryName(id: string | null): string {
    const c = id ? this.category.get(id) : undefined;
    if (!c) return 'Nincs kategória';
    const p = c.parent_id ? this.category.get(c.parent_id) : undefined;
    return p ? `${p.name} › ${c.name}` : c.name;
  }
  categoryTree(): { category: Category; depth: 0 | 1 }[] {
    const by = (p: string | null) =>
      this.data.categories
        .filter((c) => c.parent_id === p)
        .sort((a, b) => a.position - b.position || compareHu(a.name, b.name));
    return by(null).flatMap((c) => [
      { category: c, depth: 0 as const },
      ...by(c.id).map((s) => ({ category: s, depth: 1 as const })),
    ]);
  }
  matches(i: Item, f: ItemFilters): boolean {
    if (i.archived_at && !f.includeArchived) return false;
    const n = this.available(i.id);
    if (
      f.categoryId &&
      i.category_id !== f.categoryId &&
      this.category.get(i.category_id ?? '')?.parent_id !== f.categoryId
    )
      return false;
    if (f.tagIds?.length && !f.tagIds.every((t) => i.tag_ids.includes(t))) return false;
    if (f.condition && i.condition !== f.condition) return false;
    if (f.favorite && !this.data.favorites.has(i.id)) return false;
    if (f.locationId) {
      const sub = this.subtree(f.locationId);
      if (
        !(this.stockByItem.get(i.id) ?? []).some(
          (s) => sub.has(s.location_id) && (s.quantity > 0 || f.includeZero),
        )
      )
        return false;
    }
    if (f.availability === 'available') return n > 0;
    if (f.availability === 'zero') return n === 0;
    if (f.availability) return this.allocated(i.id, f.availability) > 0;
    // A nullás tárgy alapból rejtett, de a kölcsönadott, használatban lévő vagy hiányzó nem tűnik el.
    return n > 0 || Boolean(f.includeZero) || this.allocated(i.id) > 0;
  }
}
const ORDER = ['rack', 'cabinet', 'workbench', 'floor', 'virtual', 'shelf', 'container'];
export function compareLocations(a: Location, b: Location): number {
  return (
    ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) ||
    (a.level ?? 0) - (b.level ?? 0) ||
    compareHu(a.code, b.code)
  );
}
