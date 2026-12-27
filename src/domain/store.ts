import type { EntityMap, EntityName } from './types';

/** Másodlagos indexek, amelyekre a domain réteg és a felület lekérdezhet. */
export const INDEXES = {
  garage: [],
  member: [],
  location: ['parent_id', 'kind'],
  layout: [],
  category: ['parent_id'],
  tag: [],
  field: ['category_id'],
  item: ['category_id', '*tag_ids'],
  stock: ['item_id', 'location_id'],
  allocation: ['item_id', 'location_id'],
  stocktake: [],
  stocktake_line: ['stocktake_id'],
  history: ['item_id'],
  favorite: [],
  prefs: [],
} as const satisfies Record<EntityName, readonly string[]>;

export interface Store {
  get<E extends EntityName>(e: E, id: string): Promise<EntityMap[E] | undefined>;
  where<E extends EntityName>(e: E, field: string, value: string): Promise<EntityMap[E][]>;
  all<E extends EntityName>(e: E): Promise<EntityMap[E][]>;
  put<E extends EntityName>(e: E, doc: EntityMap[E]): Promise<void>;
  delete(e: EntityName, id: string): Promise<void>;
}

export function matches(doc: unknown, field: string, value: string): boolean {
  const v = (doc as Record<string, unknown>)[field];
  return Array.isArray(v) ? v.includes(value) : v === value;
}

export class MemoryStore implements Store {
  readonly data = new Map<EntityName, Map<string, unknown>>();
  private table(e: EntityName) {
    let t = this.data.get(e);
    if (!t) this.data.set(e, (t = new Map()));
    return t;
  }
  async get<E extends EntityName>(e: E, id: string) {
    return this.table(e).get(id) as EntityMap[E] | undefined;
  }
  async all<E extends EntityName>(e: E) {
    return [...this.table(e).values()] as EntityMap[E][];
  }
  async where<E extends EntityName>(e: E, field: string, value: string) {
    return (await this.all(e)).filter((d) => matches(d, field, value));
  }
  async put<E extends EntityName>(e: E, doc: EntityMap[E]) {
    this.table(e).set(doc.id, doc);
  }
  async delete(e: EntityName, id: string) {
    this.table(e).delete(id);
  }
}

/** Pufferelt írás egy másik tár fölött: csak sikeres művelet után kerül át, hiba esetén nyom nélkül eldobható. */
export class OverlayStore implements Store {
  private readonly writes = new Map<string, { e: EntityName; id: string; doc: unknown }>();
  constructor(private readonly base: Store) {}
  async get<E extends EntityName>(e: E, id: string) {
    const w = this.writes.get(`${e}/${id}`);
    if (w) return (w.doc ?? undefined) as EntityMap[E] | undefined;
    return this.base.get(e, id);
  }
  private merge<E extends EntityName>(
    e: E,
    docs: EntityMap[E][],
    keep: (d: unknown) => boolean,
  ): EntityMap[E][] {
    const out = docs.filter((d) => !this.writes.has(`${e}/${d.id}`));
    for (const w of this.writes.values())
      if (w.e === e && w.doc && keep(w.doc)) out.push(w.doc as EntityMap[E]);
    return out;
  }
  async all<E extends EntityName>(e: E) {
    return this.merge(e, await this.base.all(e), () => true);
  }
  async where<E extends EntityName>(e: E, field: string, value: string) {
    return this.merge(e, await this.base.where(e, field, value), (d) => matches(d, field, value));
  }
  async put<E extends EntityName>(e: E, doc: EntityMap[E]) {
    this.writes.set(`${e}/${doc.id}`, { e, id: doc.id, doc });
  }
  async delete(e: EntityName, id: string) {
    this.writes.set(`${e}/${id}`, { e, id, doc: null });
  }
  async flush() {
    for (const { e, id, doc } of this.writes.values()) {
      if (doc) await this.base.put(e, doc as never);
      else await this.base.delete(e, id);
    }
    this.writes.clear();
  }
}
