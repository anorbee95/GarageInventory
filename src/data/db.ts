import Dexie, { type EntityTable, type Table } from 'dexie';
import type { Operation } from '@/domain/operations';
import { INDEXES, type Store } from '@/domain/store';
import { ENTITY_NAMES, type EntityMap, type EntityName, type Role } from '@/domain/types';

export type OutboxStatus = 'pending' | 'sending' | 'retry' | 'applied' | 'conflict' | 'rejected' | 'blocked';
export interface OutboxEntry {
  n: number;
  id: string;
  op: Operation;
  created_at: string;
  base_seq: number;
  status: OutboxStatus;
  /** Igaz, ha valaha elindult a szerver felé: ilyenkor nem törölhető vakon. */
  sent: 0 | 1;
  depends_on: string[];
  attempts: number;
  code?: string;
  detail?: Record<string, unknown>;
  seq?: number;
}
export interface BaseRow {
  e: EntityName;
  id: string;
  doc: EntityMap[EntityName];
}
export interface Meta {
  cursor: number;
  role: Role;
  lastSyncAt: string;
  lastError: string;
}

/**
 * Felhasználónként és garázsonként külön adatbázis.
 *  - entitás táblák: a felületnek mutatott (optimista) állapot
 *  - base: a legutóbb ismert szerverállapot
 *  - dirty: mely nézetsorok térnek el a szerverállapottól a függő műveletek miatt
 */
export class GarageDb extends Dexie {
  base!: Table<BaseRow, [EntityName, string]>;
  dirty!: Table<{ e: EntityName; id: string }, [EntityName, string]>;
  outbox!: EntityTable<OutboxEntry, 'n'>;
  meta!: Table<{ key: keyof Meta; value: unknown }, keyof Meta>;

  constructor(
    readonly userId: string,
    readonly garageId: string,
  ) {
    super(dbName(userId, garageId));
    const views = Object.fromEntries(ENTITY_NAMES.map((e) => [e, ['id', ...INDEXES[e]].join(', ')]));
    this.version(1).stores({
      ...views,
      base: '[e+id], e, doc.item_id',
      dirty: '[e+id]',
      outbox: '++n, &id',
      meta: 'key',
    });
    // 2. verzió: állapot szerinti index a szinkron panelhez. A meglévő outbox érintetlen marad.
    this.version(2)
      .stores({ outbox: '++n, &id, status' })
      .upgrade((tx) =>
        tx
          .table<OutboxEntry>('outbox')
          .toCollection()
          .modify((x) => {
            x.sent ??= 1; // régi bejegyzésnél nem tudható, elment-e: óvatosan elküldöttnek tekintjük
            x.depends_on ??= [];
            x.attempts ??= 0;
          }),
      );
  }
  view<E extends EntityName>(e: E): Table<EntityMap[E], string> {
    return this.table(e);
  }
  async getMeta<K extends keyof Meta>(key: K): Promise<Meta[K] | undefined> {
    return (await this.meta.get(key))?.value as Meta[K] | undefined;
  }
  async setMeta(patch: Partial<Meta>): Promise<void> {
    await this.meta.bulkPut(Object.entries(patch).map(([key, value]) => ({ key: key as keyof Meta, value })));
  }
}
export const DB_PREFIX = 'gip-data-';
export const dbName = (userId: string, garageId: string) => `${DB_PREFIX}${userId}-${garageId}`;

/** Domain Store a nézettáblák fölött; minden írást megjelöl, hogy később visszaállítható legyen. */
export class DexieStore implements Store {
  constructor(private readonly db: GarageDb) {}
  get<E extends EntityName>(e: E, id: string) {
    return this.db.view(e).get(id);
  }
  all<E extends EntityName>(e: E) {
    return this.db.view(e).toArray();
  }
  where<E extends EntityName>(e: E, field: string, value: string) {
    return this.db.view(e).where(field).equals(value).toArray();
  }
  async put<E extends EntityName>(e: E, doc: EntityMap[E]) {
    await this.db.view(e).put(doc);
    await this.db.dirty.put({ e, id: doc.id });
  }
  async delete(e: EntityName, id: string) {
    await this.db.view(e).delete(id);
    await this.db.dirty.put({ e, id });
  }
}
