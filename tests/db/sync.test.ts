import 'fake-indexeddb/auto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiError, type SyncApi } from '@/data/api';
import { GarageDb } from '@/data/db';
import { purge, Repository } from '@/data/repository';
import { fixKind, rebuild } from '@/data/resolve';
import { SyncEngine, type SyncPhase } from '@/data/sync';
import type { Operation } from '@/domain/operations';
import { newItem, open, uid, type TestDb, type User } from './helpers';

// Teljes szinkronút: két külön IndexedDB (két eszköz) + valódi PostgreSQL, hibainjektálással.
let db: TestDb, a: User, b: User, g: Awaited<ReturnType<TestDb['garage']>>, p1: string, p2: string;
const devices: Device[] = [];
beforeAll(async () => {
  db = await open('gip_sync');
  a = await db.user('a@example.test');
  b = await db.user('b@example.test');
  g = await db.garage(a);
  await db.join(a, g.id, b, 'editor');
  [p1, p2] = [await g.loc('B1-P1'), await g.loc('B2-P1')];
});
afterEach(async () => {
  for (const d of devices.splice(0)) {
    d.engine.stop();
    await d.db.delete();
  }
});
afterAll(() => db.close());

class Device {
  online = true;
  dropResponse = false;
  phases: SyncPhase[] = [];
  revoked = false;
  readonly db: GarageDb;
  readonly repo: Repository;
  readonly engine: SyncEngine;
  constructor(
    readonly user: User,
    tag = uid(),
  ) {
    this.db = new GarageDb(`${user.id}-${tag}`, g.id);
    Object.defineProperty(this.db, 'garageId', { value: g.id });
    this.repo = new Repository(this.db);
    const call = async <T>(sql: string, args: unknown[]): Promise<T> => {
      if (!this.online) throw new ApiError('network', true);
      const client = await db.client();
      try {
        const [r] = await db.as<{ r: T }>(this.user, sql, args, { client });
        return r!.r;
      } catch (e) {
        throw new ApiError((e as Error).message, false);
      } finally {
        await client.end();
      }
    };
    const api: SyncApi = {
      push: async (gid, ops) => {
        const r = await call<Awaited<ReturnType<SyncApi['push']>>>(
          'select public.apply_operations($1, $2) as r',
          [gid, JSON.stringify(ops)],
        );
        if (this.dropResponse) throw new ApiError('network', true); // a szerver már végrehajtotta, a válasz elveszett
        return r;
      },
      pull: (gid, since, limit) => call('select public.pull_changes($1, $2, $3) as r', [gid, since, limit]),
      snapshot: (gid) => call('select public.get_snapshot($1) as r', [gid]),
    };
    this.engine = new SyncEngine(
      this.db,
      this.repo,
      api,
      { onPhase: (p) => this.phases.push(p), onRevoked: () => (this.revoked = true) },
      () => this.online,
      1e9,
    );
    devices.push(this);
  }
  sync = () => this.engine.sync();
  run = (op: Operation) => this.repo.execute(op);
  qty = async (item: string, loc = p1) => (await this.db.view('stock').get(`${item}:${loc}`))?.quantity;
  outbox = () => this.db.outbox.orderBy('n').toArray();
}
const adj = (item_id: string, delta: number, location_id = p1): Operation => ({
  type: 'stock.adjust',
  payload: { item_id, location_id, delta },
});
async function pair(q = 10) {
  const [x, y] = [new Device(a), new Device(b)];
  await x.sync();
  const op = newItem('Csavar', [{ location_id: p1, quantity: q }]);
  await x.run(op);
  await x.sync();
  await y.sync();
  return { x, y, item: op.payload.id };
}

describe('SYNC-001..007 alapút', () => {
  it('első snapshot, outbox, push, másik eszköz pull', async () => {
    const { x, y, item } = await pair(4);
    expect(await y.qty(item)).toBe(4);
    expect(await x.outbox()).toEqual([]);
    expect(await y.db.view('location').count()).toBe(43);
    expect((await y.db.view('history').where('item_id').equals(item).toArray())[0]).toMatchObject({
      kind: 'created',
      actor_id: a.id,
    });
  });
  it('offline művelet azonnal látszik, visszakapcsoláskor pontosan egyszer szinkronizál', async () => {
    const { x, y, item } = await pair(10);
    x.online = false;
    await x.run(adj(item, -3));
    await x.run({ type: 'stock.move', payload: { item_id: item, from: p1, to: p2, quantity: 2 } });
    expect([await x.qty(item), await x.qty(item, p2)]).toEqual([5, 2]);
    await x.sync();
    expect(x.phases.at(-1)).toBe('offline');
    expect((await x.outbox()).map((o) => [o.status, o.sent])).toEqual([
      ['pending', 0],
      ['pending', 0],
    ]);
    await y.run(adj(item, 1));
    await y.sync();
    x.online = true;
    await x.sync();
    await y.sync();
    for (const d of [x, y]) expect([await d.qty(item), await d.qty(item, p2)]).toEqual([6, 2]);
  });
  it('elveszett válasz után ugyanaz az azonosító megy, nincs dupla könyvelés', async () => {
    const { x, item } = await pair(1);
    x.dropResponse = true;
    const id = await x.run(adj(item, 5));
    await x.sync();
    expect((await x.outbox())[0]).toMatchObject({ id, status: 'retry', sent: 1, attempts: 1 });
    expect(await x.qty(item)).toBe(6);
    x.dropResponse = false;
    await x.sync();
    expect(await x.outbox()).toEqual([]);
    expect(await db.qty(item, p1)).toBe(6);
    expect(await x.qty(item)).toBe(6);
  });
  it('új példány ugyanazon az adatbázison (újraindítás) folytatja az outboxot', async () => {
    const { x, item } = await pair(1);
    x.online = false;
    await x.run(adj(item, 2));
    x.engine.stop();
    x.db.close();
    await x.db.open();
    x.online = true;
    const again = new SyncEngine(
      x.db,
      x.repo,
      (x.engine as unknown as { api: SyncApi }).api,
      {},
      () => true,
      1e9,
    );
    await again.sync();
    again.stop();
    expect(await db.qty(item, p1)).toBe(3);
  });
});

describe('SYNC-010..014 ütközések', () => {
  it('10 darabból -7 és -5: nincs negatív, az egyik eszköz ütközést kap és javítja', async () => {
    const { x, y, item } = await pair(10);
    await x.run(adj(item, -7));
    await y.run(adj(item, -5));
    await y.run(adj(item, -1)); // az előzőre épül
    await y.run({
      type: 'item.update',
      payload: { id: item, base: { note: '' }, patch: { note: 'független' } },
    });
    await x.sync();
    await y.sync();
    const box = await y.outbox();
    expect(box.map((o) => [o.status, o.code])).toEqual([
      ['conflict', 'insufficient_stock'],
      ['blocked', 'dependency_failed'],
    ]);
    expect(await y.qty(item)).toBe(3);
    expect((await y.db.view('item').get(item))!.note).toBe('független'); // a független művelet nem akadt el
    expect(fixKind(box[0]!)).toBe('quantity');
    expect(rebuild(box[0]!, { quantity: 4 })).toBeNull();
    const newId = await y.repo.replace(box[0]!.id, rebuild(box[0]!, { quantity: 2 })!);
    expect(newId).not.toBe(box[0]!.id);
    await y.sync();
    expect(await db.qty(item, p1)).toBe(0);
    expect(await y.outbox()).toEqual([]);
  });
  it('mezőütközés: szerver megtartása és saját megtartása', async () => {
    const { x, y, item } = await pair(1);
    const up = (d: Device, name: string): Promise<string> =>
      d.run({ type: 'item.update', payload: { id: item, base: { name: 'Csavar' }, patch: { name } } });
    await up(x, 'X név');
    await up(y, 'Y név');
    await x.sync();
    await y.sync();
    const c = (await y.outbox())[0]!;
    expect(c).toMatchObject({ status: 'conflict', code: 'field_conflict' });
    expect((await y.db.view('item').get(item))!.name).toBe('X név');
    await y.repo.replace(c.id, rebuild(c)!);
    expect((await y.db.view('item').get(item))!.name).toBe('Y név');
    await y.sync();
    await x.sync();
    expect((await x.db.view('item').get(item))!.name).toBe('Y név');
    await x.run({
      type: 'item.update',
      payload: { id: item, base: { name: 'Y név' }, patch: { name: 'X2' } },
    });
    await y.run({
      type: 'item.update',
      payload: { id: item, base: { name: 'Y név' }, patch: { name: 'Y2' } },
    });
    await y.sync();
    await x.sync();
    await x.repo.discard((await x.outbox())[0]!.id);
    expect((await x.db.view('item').get(item))!.name).toBe('Y2');
  });
  it('törlés nyer; az elvetett létrehozásra épülő műveletek is törlődnek', async () => {
    const { x, y, item } = await pair(1);
    await x.run({ type: 'item.delete', payload: { id: item } });
    await y.run({ type: 'item.update', payload: { id: item, base: { note: '' }, patch: { note: 'z' } } });
    await x.sync();
    await y.sync();
    expect(await y.db.view('item').get(item)).toBeUndefined();
    expect(await y.db.view('stock').where('item_id').equals(item).count()).toBe(0);
    expect((await y.outbox())[0]).toMatchObject({ code: 'item_deleted' });
    await y.repo.discard((await y.outbox())[0]!.id);
    const mk = {
      type: 'container.create' as const,
      payload: {
        id: uid(),
        parent_id: p1,
        name: 'K',
        code: 'KÉZI',
        auto_code: false,
        container_type: 'other' as const,
        color: '#000000',
        icon: 'package',
        note: '',
      },
    };
    await x.run(mk);
    await x.sync();
    const mine = { ...mk, payload: { ...mk.payload, id: uid() } };
    await y.run(mine);
    await y.run(newItem('Benne', [{ location_id: mine.payload.id, quantity: 1 }]));
    await y.sync();
    expect((await y.outbox()).map((o) => o.status)).toEqual(['conflict', 'blocked']);
    expect(await y.repo.discard((await y.outbox())[0]!.id)).toBe(2);
    expect(await y.outbox()).toEqual([]);
  });
  it('alaprajz- és leltárütközés újraegyeztethető', async () => {
    const { x, y, item } = await pair(5);
    const { toDraft } = await import('@/domain/geometry');
    const draft = async (d: Device) =>
      toDraft(
        (await d.db.view('garage').toArray())[0]!,
        await d.db.view('layout').toArray(),
        await d.db.view('location').toArray(),
      );
    const v = (await x.db.view('garage').toArray())[0]!.layout_version;
    for (const [d, n] of [
      [x, 'X garázs'],
      [y, 'Y garázs'],
    ] as const) {
      const l = await draft(d);
      await d.run({
        type: 'layout.save',
        payload: { ...l, room: { ...l.room, name: n }, base_layout_version: v },
      });
    }
    await x.sync();
    await y.sync();
    let c = (await y.outbox())[0]!;
    expect(c.code).toBe('layout_conflict');
    await y.repo.replace(c.id, rebuild(c)!);
    await y.sync();
    expect((await db.admin.query('select name from public.garages where id = $1', [g.id])).rows[0].name).toBe(
      'Y garázs',
    );
    const [take, line] = [uid(), uid()];
    await y.run({
      type: 'stocktake.start',
      payload: {
        id: take,
        name: 'L',
        scope_location_ids: [p1],
        lines: [{ id: line, item_id: item, location_id: p1, expected: 5 }],
      },
    });
    await y.run({ type: 'stocktake.count', payload: { id: line, counted: 2 } });
    await x.run(adj(item, 1));
    await x.sync();
    await y.run({ type: 'stocktake.finish', payload: { id: take } });
    await y.sync();
    c = (await y.outbox())[0]!;
    expect(c.code).toBe('stocktake_conflict');
    expect(await y.qty(item)).toBe(6);
    await y.repo.replace(c.id, rebuild(c)!);
    await y.sync();
    expect(await db.qty(item, p1)).toBe(2);
  });
});

describe('SYNC-016/017 visszavonás, újraszinkron, visszavont hozzáférés', () => {
  it('el nem küldött művelet törlődik, elküldött ellenművelettel fordul vissza, törlés nem vonható vissza', async () => {
    const { x, item } = await pair(5);
    x.online = false;
    const op = adj(item, -2);
    const id = await x.run(op);
    await x.repo.undo(id, op);
    expect([await x.qty(item), (await x.outbox()).length]).toEqual([5, 0]);
    const dep = await x.run(op);
    await x.run(adj(item, -1));
    await expect(x.repo.undo(dep, op)).rejects.toThrow('has_dependents');
    x.online = true;
    await x.sync();
    await x.repo.undo(dep, op);
    await x.sync();
    expect(await db.qty(item, p1)).toBe(4);
    const del: Operation = { type: 'item.delete', payload: { id: item } };
    const did = await x.run(del);
    await x.sync();
    await expect(x.repo.undo(did, del)).rejects.toThrow('already_sent');
  });
  it('elavult kurzor: snapshot, a függő outbox megmarad és lefut', async () => {
    const { x, y, item } = await pair(5);
    x.online = false;
    await x.run(adj(item, 2));
    await y.run(adj(item, 10));
    await y.sync();
    await db.admin.query('update public.garage_sync_state set tombstone_floor = seq where garage_id = $1', [
      g.id,
    ]);
    x.online = true;
    await x.db.outbox.toCollection().modify({ status: 'pending' });
    await x.sync();
    expect(await x.qty(item)).toBe(17);
    expect(await x.outbox()).toEqual([]);
  });
  it('lejárt művelet karanténba kerül, nem fut vakon', async () => {
    const { x, item } = await pair(5);
    x.online = false;
    await x.run(adj(item, 2));
    await db.admin.query('update public.garage_sync_state set receipt_floor = seq + 1 where garage_id = $1', [
      g.id,
    ]);
    x.online = true;
    await x.sync();
    await db.admin.query('update public.garage_sync_state set receipt_floor = 0 where garage_id = $1', [
      g.id,
    ]);
    expect((await x.outbox())[0]).toMatchObject({ status: 'rejected', code: 'operation_expired' });
    expect(await db.qty(item, p1)).toBe(5);
    expect(fixKind((await x.outbox())[0]!)).toBe('none'); // kézzel, új azonosítóval újraküldhető
  });
  it('visszavont hozzáférés: a függő művelet nem hat, a helyi adat törölhető', async () => {
    const c = await db.user(`c${uid().slice(0, 4)}@example.test`);
    await db.join(a, g.id, c, 'editor');
    const { item } = await pair(5);
    const z = new Device(c);
    await z.sync();
    z.online = false;
    await z.run(adj(item, 100));
    await db.as(a, 'select public.remove_member($1, $2)', [g.id, c.id]);
    z.online = true;
    await z.sync();
    expect(z.revoked).toBe(true);
    expect(await db.qty(item, p1)).toBe(5);
    const name = z.db.name;
    await purge(z.db);
    expect((await indexedDB.databases()).map((d) => d.name)).not.toContain(name);
  });
  it('megtekintő helyben sem írhat közös adatot', async () => {
    const v = await db.user(`v${uid().slice(0, 4)}@example.test`);
    await db.join(a, g.id, v, 'viewer');
    const { item } = await pair(5);
    const z = new Device(v);
    await z.sync();
    await expect(z.run(adj(item, 1))).rejects.toThrow('forbidden');
    await z.run({ type: 'favorite.set', payload: { item_id: item, on: true } });
    await z.sync();
    expect(await z.outbox()).toEqual([]);
  });
});
