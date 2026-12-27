import { ApiError, type Change, type OpResult, type SyncApi } from '@/data/api';
import { DomainError } from '@/domain/errors';
import type { Operation } from '@/domain/operations';
import { applyOperation } from '@/domain/reducer';
import { MemoryStore, OverlayStore, type Store } from '@/domain/store';
import type { EntityMap, EntityName, Role } from '@/domain/types';

const CONFLICTS = new Set([
  'insufficient_stock',
  'field_conflict',
  'quantity_conflict',
  'item_deleted',
  'location_deleted',
  'code_taken',
  'container_moved',
  'version_conflict',
  'layout_conflict',
  'stocktake_conflict',
  'return_too_many',
  'active_loan',
  'location_not_empty',
  'name_taken',
  'deleted_on_server',
]);
/** Memóriabeli szerver a szinkronprotokoll egységtesztjéhez. A valódi SQL viselkedést a tests/db ellenőrzi. */
export class FakeServer implements SyncApi {
  seq = 1;
  role: Role = 'owner';
  fail: 'none' | 'network' | 'lost' | 'not_member' | 'session_revoked' | 'crash' = 'none';
  reset = false;
  lag = 0;
  calls: string[] = [];
  extra: Change[] = [];
  readonly receipts = new Map<string, OpResult>();
  private readonly log = new Map<string, Change>();
  constructor(readonly store: MemoryStore) {}
  private record(e: EntityName, id: string, doc: EntityMap[EntityName] | null) {
    this.log.delete(`${e}/${id}`);
    this.log.set(`${e}/${id}`, { entity: e, id, seq: ++this.seq, deleted: !doc, doc });
  }
  async apply(op: Operation, opId = crypto.randomUUID() as string) {
    const tracked: Store = {
      get: (e, id) => this.store.get(e, id),
      where: (e, f, v) => this.store.where(e, f, v),
      all: (e) => this.store.all(e),
      put: async (e, d) => {
        await this.store.put(e, d);
        this.record(e, d.id, d);
      },
      delete: async (e, id) => {
        await this.store.delete(e, id);
        this.record(e, id, null);
      },
    };
    const o = new OverlayStore(tracked);
    await applyOperation(o, op, { userId: 'u1', now: '2026-01-02T00:00:00Z', opId });
    await o.flush();
  }
  private gate() {
    if (this.fail === 'network') throw new ApiError('network', true);
    if (this.fail === 'not_member' || this.fail === 'session_revoked') throw new ApiError(this.fail, false);
    if (this.fail === 'crash') throw new TypeError('programhiba');
  }
  async push(_g: string, ops: Parameters<SyncApi['push']>[1]) {
    this.calls.push(`push:${ops.length}`);
    this.gate();
    const results: OpResult[] = [];
    for (const o of ops) {
      const known = this.receipts.get(o.id);
      if (known) {
        results.push(known);
        continue;
      }
      if (o.depends_on.some((d) => (this.receipts.get(d)?.status ?? 'applied') !== 'applied')) {
        results.push({ id: o.id, status: 'blocked', code: 'dependency_failed' });
        continue;
      }
      let r: OpResult = { id: o.id, status: 'applied' };
      try {
        await this.apply({ type: o.type, payload: structuredClone(o.payload) } as Operation, o.id);
      } catch (e) {
        if (!(e instanceof DomainError)) throw e;
        r = {
          id: o.id,
          status: CONFLICTS.has(e.code) ? 'conflict' : 'rejected',
          code: e.code,
          detail: e.detail,
        };
      }
      r.seq = this.seq;
      this.receipts.set(o.id, r);
      results.push(r);
    }
    if (this.fail === 'lost') throw new ApiError('network', true);
    return { results, seq: this.seq };
  }
  async pull(_g: string, since: number, limit: number) {
    this.calls.push('pull');
    this.gate();
    if (this.reset) {
      this.reset = false;
      return { reset: true, seq: this.seq, role: this.role };
    }
    const all = [...this.log.values(), ...this.extra]
      .filter((c) => c.seq > since)
      .sort((a, b) => a.seq - b.seq);
    const changes = all.slice(0, Math.min(limit, 7)); // kis lapok: a lapozás is tesztelt
    const has_more = all.length > changes.length;
    return {
      reset: false,
      changes,
      has_more,
      head: this.seq + this.lag,
      seq: has_more ? changes.at(-1)!.seq : this.seq,
      role: this.role,
    };
  }
  async snapshot() {
    this.calls.push('snapshot');
    this.gate();
    const entities = Object.fromEntries(
      await Promise.all(
        [...this.store.data.keys()].map(async (e) => [e, structuredClone(await this.store.all(e))] as const),
      ),
    );
    return { seq: this.seq, role: this.role, entities };
  }
}
