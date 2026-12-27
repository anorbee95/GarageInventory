import Dexie from 'dexie';
import { DomainError, type ErrorCode } from '@/domain/errors';
import { dependsOn, operationKeys, parseOperation, type Operation } from '@/domain/operations';
import { applyOperation } from '@/domain/reducer';
import { OverlayStore } from '@/domain/store';
import { ENTITY_NAMES, type EntityMap, type EntityName } from '@/domain/types';
import type { Change, OpResult, Snapshot } from './api';
import { DexieStore, type GarageDb, type OutboxEntry } from './db';
import { inverse } from './resolve';

const UNRESOLVED: OutboxEntry['status'][] = [
  'pending',
  'sending',
  'retry',
  'conflict',
  'rejected',
  'blocked',
];
/** Ezek hatása látszik a felületen; az ütköző, elutasított és blokkolt műveleteké nem. */
const REPLAYED: OutboxEntry['status'][] = ['pending', 'sending', 'retry', 'applied'];
const isPersonal = (op: Operation) => op.type === 'favorite.set' || op.type === 'prefs.set';

export class Repository {
  private readonly store: DexieStore;
  onEnqueue: () => void = () => {};
  constructor(readonly db: GarageDb) {
    this.store = new DexieStore(db);
  }

  private tx<T>(fn: () => Promise<T>): Promise<T> {
    return (
      this.db
        // Szándékosan async burkoló: a Dexie csak így tartja nyitva a tranzakciót natív await mellett.
        .transaction('rw', this.db.tables, async () => fn())
        .catch((e: unknown) => {
          // A Dexie a tárhelyhibát akár többszörösen becsomagolva adja vissza.
          for (let x = e as { name?: string; inner?: unknown } | undefined; x; x = x.inner as typeof x)
            if (x.name === 'QuotaExceededError') throw new DomainError('quota');
          throw e;
        }) as Promise<T>
    );
  }

  /** Helyi módosítás és outbox bejegyzés egyetlen IndexedDB tranzakcióban. Visszaadja a művelet azonosítóját. */
  async execute(input: Operation): Promise<string> {
    const op = parseOperation(input);
    const id = crypto.randomUUID();
    await this.tx(async () => {
      const role = await this.db.getMeta('role');
      if (role === 'viewer' && !isPersonal(op)) throw new DomainError('forbidden');
      const created_at = new Date().toISOString();
      await this.apply(op, id, created_at);
      const open = await this.db.outbox.where('status').anyOf(UNRESOLVED).toArray();
      await this.db.outbox.add({
        id,
        op,
        created_at,
        base_seq: (await this.db.getMeta('cursor')) ?? 0,
        status: 'pending',
        sent: 0,
        depends_on: open.filter((o) => dependsOn(op, o.op)).map((o) => o.id),
        attempts: 0,
      });
    });
    this.onEnqueue();
    return id;
  }
  private async apply(op: Operation, opId: string, now: string) {
    const overlay = new OverlayStore(this.store);
    await applyOperation(overlay, op, { userId: this.db.userId, now, opId });
    await overlay.flush();
  }

  /** Szerverállapot visszaállítása a módosított sorokra, majd a függő műveletek sorrendhelyes újrajátszása. */
  private async rebase(changes: () => Promise<void> = async () => {}) {
    const { db } = this;
    for (const d of await db.dirty.toArray()) {
      const b = await db.base.get([d.e, d.id]);
      if (b) await db.view(d.e).put(b.doc as never);
      else await db.view(d.e).delete(d.id);
    }
    await db.dirty.clear();
    await changes();
    const cursor = (await db.getMeta('cursor')) ?? 0;
    const entries = await db.outbox.orderBy('n').toArray();
    for (const e of entries) {
      if (e.status === 'applied' && (e.seq ?? 0) <= cursor) {
        await db.outbox.delete(e.n);
        continue;
      }
      if (!REPLAYED.includes(e.status)) continue;
      try {
        await this.apply(e.op, e.id, e.created_at);
      } catch (x) {
        // Helyileg már nem alkalmazható (pl. közben törölt tárgy): a döntést a szerver válasza hozza meg.
        if (!(x instanceof DomainError)) throw x;
      }
    }
  }

  async applySnapshot(s: Snapshot) {
    await this.tx(() =>
      this.rebase(async () => {
        const { db } = this;
        await db.base.clear();
        for (const e of ENTITY_NAMES.filter((n) => s.entities[n])) {
          const docs = s.entities[e]!;
          await db.base.bulkPut(docs.map((doc) => ({ e, id: doc.id, doc })));
        }
        for (const e of ENTITY_NAMES) {
          await db.view(e).clear();
          await db.view(e).bulkPut((s.entities[e] ?? []) as never[]);
        }
        await db.setMeta({
          cursor: s.seq,
          role: s.role,
          lastSyncAt: new Date().toISOString(),
          lastError: '',
        });
      }),
    );
  }

  /** Egy lap változás és az új kurzor atomikusan kerül be. */
  async applyChanges(changes: Change[], cursor: number, role: EntityMap['member']['role']) {
    const idle = !changes.length && !(await this.db.outbox.where('status').equals('applied').count());
    if (idle) return this.db.setMeta({ cursor, role, lastSyncAt: new Date().toISOString(), lastError: '' });
    await this.tx(() =>
      this.rebase(async () => {
        const { db } = this;
        for (const c of changes) {
          // Újabb szerver ismeretlen entitását a régi kliens átugorja, nem áll le miatta.
          if (!(ENTITY_NAMES as readonly string[]).includes(c.entity)) continue;
          if (!c.deleted && c.doc) {
            await db.base.put({ e: c.entity, id: c.id, doc: c.doc });
            await db.view(c.entity).put(c.doc as never);
            continue;
          }
          if (c.entity === 'item') {
            for (const r of await db.base.where('doc.item_id').equals(c.id).toArray()) {
              if (r.e === 'stocktake_line') continue;
              await db.base.delete([r.e, r.id]);
              await db.view(r.e).delete(r.id);
            }
            await db.base.delete(['favorite', c.id]);
            await db.view('favorite').delete(c.id);
          }
          await db.base.delete([c.entity, c.id]);
          await db.view(c.entity).delete(c.id);
        }
        await db.setMeta({ cursor, role, lastSyncAt: new Date().toISOString(), lastError: '' });
      }),
    );
  }

  /** Küldésre kész, függőségi sorrendű köteg. A bejegyzéseket még a hálózati hívás előtt elküldöttnek jelöli. */
  async takeBatch(limit = 25): Promise<OutboxEntry[]> {
    return this.tx(async () => {
      const all = await this.db.outbox.orderBy('n').toArray();
      const state = new Map(all.map((e) => [e.id, e.status]));
      const batch: OutboxEntry[] = [];
      let weight = 0;
      for (const e of all) {
        if (!['pending', 'sending', 'retry', 'blocked'].includes(e.status)) continue;
        const stuck = e.depends_on.some((d) =>
          ['conflict', 'rejected', 'blocked'].includes(state.get(d) ?? ''),
        );
        if (stuck) {
          state.set(e.id, 'blocked');
          if (e.status !== 'blocked') await this.db.outbox.update(e.n, { status: 'blocked' });
          continue;
        }
        const w = e.op.type === 'batch' ? e.op.payload.ops.length : 1;
        if (batch.length && (batch.length >= limit || weight + w > 500)) break;
        weight += w;
        batch.push(e);
      }
      for (const e of batch)
        await this.db.outbox.update(e.n, { status: 'sending', sent: 1, attempts: e.attempts + 1 });
      return batch;
    });
  }
  async markRetry(ids: string[]) {
    await this.db.outbox.where('id').anyOf(ids).modify({ status: 'retry' });
  }
  async applyResults(results: OpResult[]) {
    await this.tx(async () => {
      let failed = false;
      for (const r of results) {
        const e = await this.db.outbox.where('id').equals(r.id).first();
        if (!e) continue;
        if (r.status !== 'applied') failed = true;
        await this.db.outbox.update(e.n, { status: r.status, code: r.code, detail: r.detail, seq: r.seq });
      }
      if (failed) await this.rebase();
    });
  }

  private async dependents(id: string): Promise<OutboxEntry[]> {
    return (await this.db.outbox.toArray()).filter((e) => e.depends_on.includes(id));
  }
  /** Ütköző vagy elutasított művelet elvetése. A csak vele értelmezhető későbbi műveletek is törlődnek. */
  async discard(id: string): Promise<number> {
    return this.tx(async () => {
      const root = await this.db.outbox.where('id').equals(id).first();
      if (!root) return 0;
      if (!['conflict', 'rejected'].includes(root.status)) throw new DomainError('already_sent');
      let removed = 0;
      const drop = async (e: OutboxEntry) => {
        await this.db.outbox.delete(e.n);
        removed++;
        const created = new Set(
          operationKeys(e.op).writes.filter((k) =>
            /^(item|loc|alloc|take|line|cat|tag|field):[^.:]+$/.test(k),
          ),
        );
        const creates =
          /create|start|save/.test(e.op.type) || e.op.type === 'batch' || e.op.type === 'stocktake.line';
        for (const d of await this.dependents(e.id)) {
          const k = operationKeys(d.op);
          if (
            creates &&
            [...k.reads, ...k.writes].some((x) => created.has(x)) &&
            !(await this.exists(created))
          )
            await drop(d);
          else
            await this.db.outbox.update(d.n, {
              status: 'pending',
              depends_on: d.depends_on.filter((x) => x !== e.id),
            });
        }
      };
      await drop(root);
      await this.rebase();
      return removed;
    });
  }
  private async exists(keys: Set<string>): Promise<boolean> {
    const table: Record<string, EntityName> = {
      item: 'item',
      loc: 'location',
      alloc: 'allocation',
      take: 'stocktake',
      line: 'stocktake_line',
      cat: 'category',
      tag: 'tag',
      field: 'field',
    };
    for (const k of keys) {
      const [p, id] = k.split(':') as [string, string];
      if (!(await this.db.base.get([table[p]!, id]))) return false;
    }
    return true;
  }
  /** Javított művelet új azonosítóval, az eredeti helyén a sorban; a rá épülők az új azonosítóra várnak. */
  async replace(id: string, op: Operation): Promise<string> {
    const next = parseOperation(op);
    const newId = crypto.randomUUID();
    await this.tx(async () => {
      const e = await this.db.outbox.where('id').equals(id).first();
      if (!e || !['conflict', 'rejected'].includes(e.status)) throw new DomainError('not_found');
      for (const d of await this.dependents(id))
        await this.db.outbox.update(d.n, {
          status: 'pending',
          depends_on: d.depends_on.map((x) => (x === id ? newId : x)),
        });
      await this.db.outbox.put({
        n: e.n,
        id: newId,
        op: next,
        created_at: new Date().toISOString(),
        base_seq: (await this.db.getMeta('cursor')) ?? 0,
        status: 'pending',
        sent: 0,
        depends_on: e.depends_on,
        attempts: 0,
      });
      await this.rebase();
    });
    this.onEnqueue();
    return newId;
  }
  /** Visszavonás: el nem küldött, függőségmentes művelet törlése, egyébként ellenművelet, ha létezik. */
  async undo(id: string, op: Operation): Promise<void> {
    const removed = await this.tx(async () => {
      const e = await this.db.outbox.where('id').equals(id).first();
      if (!e || e.sent) return false;
      if ((await this.dependents(id)).length) throw new DomainError('has_dependents');
      await this.db.outbox.delete(e.n);
      await this.rebase();
      return true;
    });
    if (removed) return;
    const back = inverse(op);
    if (!back) throw new DomainError('already_sent');
    await this.execute(back);
  }
  pendingCount(): Promise<number> {
    return this.db.outbox.where('status').notEqual('applied').count();
  }
}

/** Garázs helyi adatainak teljes törlése (visszavont hozzáférés, kijelentkezés). */
export async function purge(db: GarageDb): Promise<void> {
  db.close();
  await Dexie.delete(db.name);
}
export const isCode = (e: unknown, code: ErrorCode) => e instanceof DomainError && e.code === code;
