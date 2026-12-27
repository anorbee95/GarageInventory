import { compareHu } from './collate';
import Fuse from 'fuse.js';
import type { Inventory } from './inventory';
import type { Item, ItemFilters } from './types';

const foldCache = new Map<string, string>();
/** Ékezet nélküli, kisbetűs alak. Gyorsítótárazott, mert egy készletváltozás után az egész index újraépül. */
export function fold(s: string): string {
  let r = foldCache.get(s);
  if (r === undefined) {
    r = s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
    if (foldCache.size > 60_000) foldCache.clear();
    foldCache.set(s, r);
  }
  return r;
}

interface Doc {
  item: Item;
  name: string;
  meta: string;
  place: string;
  note: string;
}
/** Ékezet- és kisbetűfüggetlen kereső. Előbb pontos szórészletek, kevés találatnál elgépelést tűrő Fuse keresés. */
export class SearchIndex {
  private readonly docs: Doc[];
  private fuse: Fuse<Doc> | null = null;
  private readonly places = new Map<string, string>();
  private place(id: string): string {
    let p = this.places.get(id);
    if (p === undefined)
      this.places.set(
        id,
        (p = fold(
          `${this.inv.path(id)} ${this.inv
            .ancestors(id)
            .map((l) => l.code)
            .join(' ')}`,
        )),
      );
    return p;
  }
  constructor(private readonly inv: Inventory) {
    this.docs = inv.data.items.map((item) => ({
      item,
      name: fold(item.name),
      meta: fold(
        [
          inv.categoryName(item.category_id),
          ...item.tag_ids.map((t) => inv.tag.get(t)?.name ?? ''),
          ...Object.values(item.custom),
        ].join(' '),
      ),
      place: (inv.stockByItem.get(item.id) ?? []).map((s) => this.place(s.location_id)).join(' '),
      note: fold(item.note),
    }));
  }
  search(query: string, f: ItemFilters = {}): Item[] {
    const q = fold(query);
    const tokens = q.split(/\s+/).filter(Boolean);
    const pool = this.docs.filter((d) => this.inv.matches(d.item, f));
    let hits: { item: Item; score: number }[];
    if (!tokens.length) hits = pool.map((d) => ({ item: d.item, score: 0 }));
    else {
      hits = pool.flatMap((d) => {
        let score = d.name === q ? 100 : d.name.startsWith(q) ? 60 : 0;
        for (const t of tokens) {
          const at = d.name.indexOf(t);
          if (at === 0 || d.name[at - 1] === ' ') score += 30;
          else if (at > 0) score += 20;
          else if (d.meta.includes(t)) score += 10;
          else if (d.place.includes(t)) score += 6;
          else if (d.note.includes(t)) score += 4;
          else return [];
        }
        return [{ item: d.item, score }];
      });
      if (hits.length < 3 && q.length >= 3) {
        this.fuse ??= new Fuse(this.docs, {
          keys: [{ name: 'name', weight: 3 }, 'meta'],
          threshold: 0.34,
          ignoreLocation: true,
          includeScore: true,
        });
        const have = new Set(hits.map((h) => h.item.id));
        const allowed = new Set(pool.map((d) => d.item.id));
        for (const r of this.fuse.search(q, { limit: 30 }))
          if (!have.has(r.item.item.id) && allowed.has(r.item.item.id))
            hits.push({ item: r.item.item, score: 1 - (r.score ?? 1) });
      }
    }
    const byName = (a: Item, b: Item) => compareHu(a.name, b.name);
    const where = (i: Item) => this.inv.path(this.inv.stockByItem.get(i.id)?.[0]?.location_id ?? '');
    const sort = f.sort ?? (tokens.length ? 'relevance' : 'name');
    const cmp: Record<
      NonNullable<ItemFilters['sort']>,
      (a: (typeof hits)[number], b: (typeof hits)[number]) => number
    > = {
      relevance: (a, b) => b.score - a.score,
      name: () => 0,
      location: (a, b) => compareHu(where(a.item), where(b.item)),
      quantity: (a, b) => this.inv.available(b.item.id) - this.inv.available(a.item.id),
      date: (a, b) => b.item.created_at.localeCompare(a.item.created_at),
    };
    return hits.sort((a, b) => cmp[sort](a, b) || byName(a.item, b.item)).map((h) => h.item);
  }
  /** Névjavaslatok gépelés közben. */
  suggest(query: string, limit = 5): string[] {
    const q = fold(query);
    if (q.length < 2) return [];
    return [
      ...new Set(
        this.docs
          .filter((d) => !d.item.archived_at && d.name.includes(q))
          .sort((a, b) => a.name.indexOf(q) - b.name.indexOf(q))
          .map((d) => d.item.name),
      ),
    ].slice(0, limit);
  }
  /** Azonos vagy nagyon hasonló nevű tárgyak duplikáció-figyelmeztetéshez. */
  similar(name: string, exceptId?: string): Item[] {
    const q = fold(name);
    if (q.length < 3) return [];
    const near = (a: string, b: string) =>
      a === b ||
      (Math.min(a.length, b.length) >= 5 && distance(a, b) <= Math.floor(Math.max(a.length, b.length) / 8));
    return this.docs
      .filter((d) => d.item.id !== exceptId && near(d.name, q))
      .map((d) => d.item)
      .slice(0, 3);
  }
}
export function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++)
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length]!;
}
