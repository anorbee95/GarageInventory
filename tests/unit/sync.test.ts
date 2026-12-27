import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GarageDb, dbName, type OutboxEntry } from '@/data/db';
import { isCode, purge, Repository } from '@/data/repository';
import { fixKind, inverse, rebuild } from '@/data/resolve';
import { backoffMs, SyncEngine, type SyncPhase } from '@/data/sync';
import { offlineAllowed } from '@/data/session';
import type { Operation } from '@/domain/operations';
import { FakeServer } from '../helpers/fake-server';
import { boxOp, id, itemOp, world } from '../helpers/world';

let w: Awaited<ReturnType<typeof world>>,
  srv: FakeServer,
  db: GarageDb,
  repo: Repository,
  engine: SyncEngine,
  phases: SyncPhase[],
  revoked: number,
  online: boolean;
beforeEach(async () => {
  w = await world();
  srv = new FakeServer(w.s);
  db = new GarageDb('u1', id());
  repo = new Repository(db);
  [phases, revoked, online] = [[], 0, true];
  engine = new SyncEngine(
    db,
    repo,
    srv,
    { onPhase: (p) => phases.push(p), onRevoked: () => revoked++ },
    () => online,
    1e8,
  );
});
afterEach(async () => {
  engine.stop();
  await Dexie.delete(db.name);
});
const box = () => db.outbox.orderBy('n').toArray();
const adj = (item_id: string, delta: number): Operation => ({
  type: 'stock.adjust',
  payload: { item_id, location_id: w.loc('B1-P1'), delta },
});
const q = async (i: string) => (await db.view('stock').get(`${i}:${w.loc('B1-P1')}`))?.quantity;

describe('TEST-SYNC motor', () => {
  it('snapshot → outbox → push → lapozott pull; üres körben nincs felesleges újrabázisolás', async () => {
    await engine.sync();
    const i = itemOp('A', w.loc('B1-P1'), 3);
    await repo.execute(i);
    expect(await repo.pendingCount()).toBe(1);
    await srv.apply({
      type: 'batch',
      payload: { label: '', ops: Array.from({ length: 10 }, (_, n) => itemOp(`Más ${n}`, w.loc('J1-P1'))) },
    });
    await engine.sync();
    expect(await db.view('item').count()).toBe(11);
    expect(await box()).toEqual([]);
    expect(await db.dirty.count()).toBe(0);
    await engine.sync();
    expect(phases).toEqual(['syncing', 'synced', 'syncing', 'synced', 'syncing', 'synced']);
    await srv.apply({ type: 'item.delete', payload: { id: i.payload.id } });
    srv.extra = [
      { entity: 'jovobeli' as never, id: 'x', seq: srv.seq, deleted: false, doc: { id: 'x' } as never },
    ];
    await engine.sync();
    expect([await db.view('item').get(i.payload.id), await q(i.payload.id)]).toEqual([undefined, undefined]);
  });
  it('hálózati hiba: ugyanaz az ID, jitteres visszalépés; programhiba nem nyelődik el', async () => {
    await engine.sync();
    const i = itemOp('A', w.loc('B1-P1'), 1);
    const opId = await repo.execute(i);
    srv.fail = 'lost';
    await engine.sync();
    expect(phases.at(-1)).toBe('retry');
    expect(await box()).toMatchObject([{ id: opId, status: 'retry', sent: 1 }]);
    srv.fail = 'none';
    await engine.sync();
    expect(srv.receipts.size).toBe(1);
    expect(await box()).toEqual([]);
    for (const [n, lo, hi] of [
      [0, 500, 1000],
      [3, 4000, 8000],
      [20, 30_000, 60_000],
    ] as const)
      for (const r of [0, 0.999]) {
        const v = backoffMs(n, () => r);
        expect(v).toBeGreaterThanOrEqual(lo);
        expect(v).toBeLessThanOrEqual(hi);
      }
    srv.fail = 'crash';
    await expect(engine.sync()).rejects.toThrow('programhiba');
    srv.fail = 'session_revoked';
    await engine.sync();
    expect(phases.at(-1)).toBe('auth');
    srv.fail = 'not_member';
    await engine.sync();
    expect(revoked).toBe(1);
  });
  it('offline nem hív szervert; párhuzamos kérés egyetlen futásba olvad', async () => {
    online = false;
    await engine.sync();
    expect([srv.calls, phases]).toEqual([[], ['offline']]);
    online = true;
    await Promise.all([engine.sync(), engine.sync(), engine.sync()]);
    expect(srv.calls.filter((c) => c === 'snapshot')).toHaveLength(1);
  });
  it('nagy várakozó sor kötegekben, sorrendben megy ki', async () => {
    await engine.sync();
    const i = itemOp('A', w.loc('B1-P1'), 0);
    await repo.execute(i);
    for (let n = 0; n < 60; n++) await repo.execute(adj(i.payload.id, 1));
    srv.calls = [];
    await engine.sync();
    expect(srv.calls.filter((c) => c.startsWith('push'))).toEqual(['push:25', 'push:25', 'push:11']);
    expect(await q(i.payload.id)).toBe(60);
  });
  it('újraszinkron megőrzi a függő műveletet', async () => {
    await engine.sync();
    const i = itemOp('A', w.loc('B1-P1'), 5);
    await repo.execute(i);
    srv.reset = true;
    await engine.sync();
    expect(srv.calls.filter((c) => c === 'snapshot')).toHaveLength(2);
    expect(await q(i.payload.id)).toBe(5);
  });
  it('start/stop: a művelet azonnal szinkront kér, leállítás után nem', async () => {
    engine.start();
    await vi.waitFor(() => expect(phases).toContain('synced'));
    await repo.execute(itemOp('A', w.loc('VAR')));
    await vi.waitFor(async () => expect(await box()).toEqual([]));
    window.dispatchEvent(new Event('offline'));
    expect(phases.at(-1)).toBe('offline');
    document.dispatchEvent(new Event('visibilitychange'));
    engine.stop();
    const n = srv.calls.length;
    engine.kick();
    expect(srv.calls.length).toBe(n);
  });
  it('TEST-SYNC-009 két lap: csak a zárat tartó szinkronizál, bezárásakor a másik veszi át', async () => {
    const queue: (() => Promise<unknown>)[] = [];
    let busy = false;
    const next = () => {
      const f = queue.shift();
      if (!f) return void (busy = false);
      busy = true;
      void f().then(next);
    };
    vi.stubGlobal('navigator', {
      onLine: true,
      locks: {
        request: (_n: string, f: () => Promise<unknown>) => {
          queue.push(f);
          if (!busy) next();
          return Promise.resolve();
        },
      },
    });
    const srv2 = new FakeServer(w.s);
    const second = new SyncEngine(db, new Repository(db), srv2, {}, () => true, 1e8);
    engine.start();
    second.start();
    await vi.waitFor(() => expect(phases).toContain('synced'));
    expect(srv2.calls).toEqual([]);
    const before = srv.calls.length;
    second.kick();
    await vi.waitFor(() => expect(srv.calls.length).toBeGreaterThan(before));
    expect(srv2.calls).toEqual([]);
    engine.stop();
    await vi.waitFor(() => expect(srv2.calls.length).toBeGreaterThan(0));
    second.stop();
    vi.unstubAllGlobals();
  });
});
describe('TEST-SYNC-014/016 ütközéskezelés', () => {
  it('blokkolás, javítás új azonosítóval, elvetés láncban, visszavonás', async () => {
    await engine.sync();
    const i = itemOp('A', w.loc('B1-P1'), 5);
    await repo.execute(i);
    await engine.sync();
    await srv.apply(adj(i.payload.id, -4));
    const a = await repo.execute(adj(i.payload.id, -3));
    const b = await repo.execute(adj(i.payload.id, -1));
    await engine.sync();
    expect((await box()).map((e) => e.status)).toEqual(['conflict', 'blocked']);
    expect(await q(i.payload.id)).toBe(1);
    await repo.takeBatch(); // a blokkolt nem küldhető
    expect((await box()).map((e) => e.status)).toEqual(['conflict', 'blocked']);
    await expect(repo.discard(b)).rejects.toMatchObject({ code: 'already_sent' });
    await expect(repo.replace(b, adj(i.payload.id, 1))).rejects.toMatchObject({ code: 'not_found' });
    expect(await repo.discard(a)).toBe(1);
    expect(await repo.discard(a)).toBe(0);
    await engine.sync();
    expect(await q(i.payload.id)).toBe(0);
    expect(await box()).toEqual([]);
    online = false;
    const c = await repo.execute(boxOp(w.loc('B1-P1'), 'D1'));
    const boxId = (await box())[0]!.op.payload as { id: string };
    await repo.execute(itemOp('Benne', boxId.id));
    await expect(repo.undo(c, { type: 'container.delete', payload: { id: boxId.id } })).rejects.toMatchObject(
      { code: 'has_dependents' },
    );
  });
  it('minden ütközéstípushoz helyes javítás', () => {
    const [i, l, l2] = [id(), id(), id()];
    const e = (op: Operation, code: string, detail: object = {}) =>
      ({ op, code, detail }) as Pick<OutboxEntry, 'op' | 'code' | 'detail'>;
    const upd: Operation = {
      type: 'item.update',
      payload: { id: i, base: { name: 'a' }, patch: { name: 'b' } },
    };
    expect(rebuild(e(upd, 'field_conflict', { fields: { name: { server: 'x' } } }))).toMatchObject({
      payload: { base: { name: 'x' } },
    });
    const cor = (item: string): Extract<Operation, { type: 'stock.correct' }> => ({
      type: 'stock.correct',
      payload: { item_id: item, location_id: l, expected: 1, quantity: 2, reason: null },
    });
    expect(
      rebuild(
        e(
          { type: 'batch', payload: { label: '', ops: [cor(i), cor(l2), adj(i, 1) as never] } },
          'quantity_conflict',
          { item_id: i, location_id: l, server: 9 },
        ),
      ),
    ).toMatchObject({ payload: { ops: [{ payload: { expected: 9 } }, { payload: { expected: 1 } }, {}] } });
    const mv: Operation = { type: 'stock.move', payload: { item_id: i, from: l, to: l2, quantity: 5 } };
    const short = { item_id: i, location_id: l, available: 3 };
    expect(rebuild(e(mv, 'insufficient_stock', short), { quantity: 3 })).toMatchObject({
      payload: { quantity: 3 },
    });
    expect(rebuild(e(mv, 'insufficient_stock', short), { quantity: 4 })).toBeNull();
    const loan: Operation = {
      type: 'allocation.create',
      payload: {
        id: id(),
        item_id: i,
        location_id: l,
        kind: 'loan',
        quantity: 9,
        person: 'x',
        note: '',
        start_date: '2026-01-01',
        due_date: null,
      },
    };
    expect(rebuild(e(loan, 'insufficient_stock', short), { quantity: 1 })).toMatchObject({
      payload: { quantity: 1 },
    });
    expect(
      rebuild(
        e(
          { type: 'stock.adjust', payload: { item_id: i, location_id: l, delta: -5 } },
          'insufficient_stock',
          short,
        ),
        { quantity: 2 },
      ),
    ).toMatchObject({ payload: { delta: -2 } });
    expect(rebuild(e(upd, 'insufficient_stock', short), { quantity: 1 })).toEqual(upd);
    expect([
      fixKind(e(mv, 'insufficient_stock', short)),
      fixKind(e(mv, 'insufficient_stock', { available: 0 })),
      fixKind(e(mv, 'item_deleted')),
      fixKind(e(mv, 'location_deleted')),
      fixKind(e(boxOp(l, 'D1'), 'code_taken')),
      fixKind(e(upd, 'operation_expired')),
      fixKind(e(upd, 'return_too_many')),
    ]).toEqual(['quantity', 'impossible', 'impossible', 'location', 'code', 'none', 'quantity']);
    expect(rebuild(e(boxOp(l, 'D1'), 'code_taken'), { code: 'D9' })).toMatchObject({
      payload: { code: 'D9' },
    });
    expect(
      rebuild(
        e({ type: 'container.update', payload: { id: i, base: {}, patch: { code: 'a' } } }, 'code_taken'),
        { code: 'D9' },
      ),
    ).toMatchObject({ payload: { patch: { code: 'D9' } } });
    expect([rebuild(e(boxOp(l, 'D1'), 'code_taken')), rebuild(e(upd, 'code_taken'), { code: 'x' })]).toEqual([
      null,
      null,
    ]);
    const gone = { location_id: l };
    const to = { locationId: l2 };
    expect(rebuild(e(itemOp('A', l), 'location_deleted', gone), to)).toMatchObject({
      payload: { stock: [{ location_id: l2 }] },
    });
    expect(
      rebuild(
        e(
          { type: 'stock.move', payload: { item_id: i, from: l2, to: l, quantity: 1 } },
          'location_deleted',
          gone,
        ),
        { locationId: i },
      ),
    ).toMatchObject({ payload: { to: i } });
    expect(rebuild(e(boxOp(l, 'D1'), 'location_deleted', gone), to)).toMatchObject({
      payload: { parent_id: l2 },
    });
    expect(
      rebuild(
        e({ type: 'container.move', payload: { id: i, base_parent: i, to: l } }, 'location_deleted', gone),
        to,
      ),
    ).toMatchObject({ payload: { to: l2 } });
    expect(
      rebuild(
        e({ type: 'allocation.return', payload: { id: i, quantity: 1, to: l } }, 'location_deleted', gone),
        to,
      ),
    ).toMatchObject({ payload: { to: l2 } });
    expect(
      rebuild(
        e(
          { type: 'stock.adjust', payload: { item_id: i, location_id: l, delta: 5 } },
          'location_deleted',
          gone,
        ),
        to,
      ),
    ).toMatchObject({ payload: { location_id: l2 } });
    expect(rebuild(e(upd, 'location_deleted', gone), to)).toEqual(upd);
    expect(
      rebuild(e({ type: 'allocation.return', payload: { id: i, quantity: 5, to: l } }, 'return_too_many'), {
        quantity: 1,
      }),
    ).toMatchObject({ payload: { quantity: 1 } });
    expect(
      rebuild(
        e({ type: 'container.move', payload: { id: i, base_parent: l, to: l2 } }, 'container_moved', {
          server_parent: i,
        }),
      ),
    ).toMatchObject({ payload: { base_parent: i } });
    const tag: Operation = {
      type: 'tag.save',
      payload: { id: i, base_version: 3, name: 'x', color: '#000000' },
    };
    expect(rebuild(e(tag, 'version_conflict', { server_version: 7 }))).toMatchObject({
      payload: { base_version: 7 },
    });
    expect(rebuild(e(tag, 'deleted_on_server'))).toMatchObject({ payload: { base_version: 0 } });
    for (const c of [
      'version_conflict',
      'deleted_on_server',
      'container_moved',
      'layout_conflict',
      'stocktake_conflict',
      'field_conflict',
    ] as const)
      expect(rebuild(e(adj(i, 1), c, { fields: {}, lines: [] }))).toEqual(adj(i, 1));
    const fin: Operation = { type: 'stocktake.finish', payload: { id: i } };
    expect(rebuild(e(fin, 'stocktake_conflict', { lines: [{ line_id: l, server: 4 }] }))).toMatchObject({
      payload: { overrides: { [l]: 4 } },
    });
    expect(rebuild(e(fin, 'stocktake_conflict', { lines: [{ line_id: l, server: null }] }))).toBeNull();
    expect(
      rebuild(
        e({ type: 'layout.save', payload: { ...w.template, base_layout_version: 1 } }, 'layout_conflict', {
          server_version: 5,
        }),
      ),
    ).toMatchObject({ payload: { base_layout_version: 5 } });
  });
  it('ellenművelet csak visszafordíthatóhoz', () => {
    const [i, l, l2] = [id(), id(), id()];
    const ops: Operation[] = [
      adj(i, 3),
      { type: 'stock.move', payload: { item_id: i, from: l, to: l2, quantity: 1 } },
      { type: 'item.archive', payload: { id: i, archived: true } },
      { type: 'item.tags', payload: { id: i, add: [l], remove: [] } },
      { type: 'item.update', payload: { id: i, base: { name: 'a' }, patch: { name: 'b' } } },
      { type: 'container.move', payload: { id: i, base_parent: l, to: l2 } },
      { type: 'favorite.set', payload: { item_id: i, on: true } },
    ];
    for (const o of ops) expect(inverse(inverse(o)!)).toEqual(o);
    const batch: Operation = { type: 'batch', payload: { label: 'x', ops: ops as never } };
    expect(inverse(inverse(batch)!)).toEqual(batch);
    expect(inverse({ type: 'item.delete', payload: { id: i } })).toBeNull();
    expect(
      inverse({ type: 'batch', payload: { label: '', ops: [{ type: 'item.delete', payload: { id: i } }] } }),
    ).toBeNull();
  });
});
describe('tárolás', () => {
  it('TEST-QA-008 Dexie 1 → 2 frissítés: a függő művelet megmarad és biztonságosan elküldhető', async () => {
    const g = id();
    const old = new Dexie(dbName('u1', g));
    old.version(1).stores({
      item: 'id, category_id, *tag_ids',
      base: '[e+id], e, doc.item_id',
      dirty: '[e+id]',
      outbox: '++n, &id',
      meta: 'key',
      location: 'id, parent_id, kind',
      stock: 'id, item_id, location_id',
      garage: 'id',
      member: 'id',
      layout: 'id',
      category: 'id, parent_id',
      tag: 'id',
      field: 'id, category_id',
      allocation: 'id, item_id, location_id',
      stocktake: 'id',
      stocktake_line: 'id, stocktake_id',
      history: 'id, item_id',
      favorite: 'id',
      prefs: 'id',
    });
    await old.open();
    const op = itemOp('Régi verzióból', w.loc('B1-P1'), 2);
    await old
      .table('outbox')
      .add({ id: id(), op, created_at: '2026-01-01T00:00:00Z', base_seq: 1, status: 'pending' });
    old.close();
    const up = new GarageDb('u1', g);
    expect(await up.outbox.toArray()).toMatchObject([
      { status: 'pending', sent: 1, depends_on: [], attempts: 0 },
    ]);
    const e = new SyncEngine(up, new Repository(up), srv, {}, () => true, 1e8);
    await e.sync();
    e.stop();
    expect((await w.s.all('item')).map((i) => i.name)).toEqual(['Régi verzióból']);
    await purge(up);
    expect(await Dexie.exists(dbName('u1', g))).toBe(false);
  });
  it('TEST-SYNC-001 felhasználók adatbázisa elkülönül; megtekintő nem ír; betelt tárhely érthető hiba', async () => {
    expect(dbName('a', 'g')).not.toBe(dbName('b', 'g'));
    srv.role = 'viewer';
    await engine.sync();
    await expect(repo.execute(itemOp('X', w.loc('B1-P1')))).rejects.toMatchObject({ code: 'forbidden' });
    await repo.execute({ type: 'prefs.set', payload: { patch: { theme: 'dark' } } });
    srv.role = 'owner';
    await engine.sync();
    const add = vi
      .spyOn(db.outbox, 'add')
      .mockImplementation(
        () => Dexie.Promise.reject(Object.assign(new Error('q'), { name: 'QuotaExceededError' })) as never,
      );
    const i = itemOp('Nem fér', w.loc('B1-P1'));
    const err = await repo.execute(i).catch((e: unknown) => e);
    expect(isCode(err, 'quota')).toBe(true);
    add.mockRestore();
    expect(await db.view('item').get(i.payload.id)).toBeUndefined(); // a helyi módosítás is visszagördült
  });
  it('TEST-AUTH-008 30 napos offline kapu, visszaállított óra sem hosszabbít', () => {
    const day = 86_400_000;
    const now = 1_800_000_000_000;
    expect(offlineAllowed({ lastOnlineAt: now - 29 * day, maxSeenAt: now }, now)).toBe(true);
    expect(offlineAllowed({ lastOnlineAt: now - 31 * day, maxSeenAt: now }, now)).toBe(false);
    expect(offlineAllowed({ lastOnlineAt: now, maxSeenAt: now + 5 * day }, now)).toBe(false);
  });
});
