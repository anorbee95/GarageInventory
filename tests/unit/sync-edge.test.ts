import Dexie from 'dexie';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GarageDb } from '@/data/db';
import { Repository } from '@/data/repository';
import { SyncEngine, type SyncHooks } from '@/data/sync';
import type { Operation } from '@/domain/operations';
import { FakeServer } from '../helpers/fake-server';
import { boxOp, id, itemOp, world } from '../helpers/world';

let w: Awaited<ReturnType<typeof world>>, srv: FakeServer, db: GarageDb, repo: Repository;
const engines: SyncEngine[] = [];
const mk = (hooks: SyncHooks = {}, interval = 1e8) => {
  const e = new SyncEngine(db, repo, srv, hooks, () => true, interval);
  engines.push(e);
  return e;
};
beforeEach(async () => {
  w = await world();
  srv = new FakeServer(w.s);
  db = new GarageDb('u1', id());
  repo = new Repository(db);
});
afterEach(async () => {
  vi.unstubAllGlobals();
  engines.splice(0).forEach((e) => e.stop());
  await Dexie.delete(db.name);
});
const box = async () => (await db.outbox.orderBy('n').toArray()).map((e) => e.status);

it('elvetett létrehozás: a ráépülők törlődnek; ha az objektum a szerveren létezik, elküldhetők maradnak', async () => {
  const e = mk();
  await e.sync();
  await srv.apply(boxOp(w.loc('B1-P1'), 'K1'));
  const mine = boxOp(w.loc('B1-P1'), 'K1b');
  const a = await repo.execute(mine);
  await repo.execute(itemOp('Benne', mine.payload.id));
  await repo.execute({
    type: 'container.update',
    payload: { id: mine.payload.id, base: { name: mine.payload.name }, patch: { name: 'Új' } },
  });
  await repo.applyResults([
    { id: a, status: 'conflict', code: 'code_taken' },
    { id: 'ismeretlen', status: 'applied' },
  ]);
  await repo.takeBatch();
  expect(await box()).toEqual(['conflict', 'blocked', 'blocked']);
  expect(await repo.discard(a)).toBe(3);
  // Kategória mentése ütközik, de a kategória a szerveren létezik: a tárgy besorolása továbbra is értelmes.
  const c = w.cats[0]!;
  const s = await repo.execute({
    type: 'category.save',
    payload: {
      id: c.id,
      base_version: 1,
      parent_id: null,
      name: 'Átnevezett',
      icon: 'tag',
      color: '#000000',
      position: 1,
    },
  });
  await repo.execute(itemOp('Besorolt', w.loc('B1-P1'), 1, { category_id: c.id }));
  await repo.applyResults([
    { id: s, status: 'conflict', code: 'version_conflict', detail: { server_version: 2 } },
  ]);
  expect(await repo.discard(s)).toBe(1);
  expect(await box()).toEqual(['pending']);
  await e.sync();
  expect((await w.s.all('item')).map((i) => i.name)).toEqual(['Besorolt']);
});
it('javított művelet után a rá épülő az új azonosítóra vár, majd lefut', async () => {
  const e = mk();
  await e.sync();
  const i = itemOp('A', w.loc('B1-P1'), 2);
  await repo.execute(i);
  await e.sync();
  await srv.apply({
    type: 'stock.adjust',
    payload: { item_id: i.payload.id, location_id: w.loc('B1-P1'), delta: -1 },
  });
  const op = (delta: number): Operation => ({
    type: 'stock.adjust',
    payload: { item_id: i.payload.id, location_id: w.loc('B1-P1'), delta },
  });
  const a = await repo.execute(op(-2));
  await repo.execute(op(5));
  await e.sync();
  const n = await repo.replace(a, op(-1));
  expect((await db.outbox.orderBy('n').toArray())[1]).toMatchObject({ status: 'pending', depends_on: [n] });
  await e.sync();
  expect(await w.qty(i.payload.id, 'B1-P1')).toBe(5);
});
it('visszavonás: elküldött művelethez ellenművelet, már lezárthoz is; irreverzibilisnél hiba', async () => {
  const e = mk();
  await e.sync();
  const i = itemOp('A', w.loc('B1-P1'), 2);
  await repo.execute(i);
  const op: Operation = {
    type: 'stock.adjust',
    payload: { item_id: i.payload.id, location_id: w.loc('B1-P1'), delta: 3 },
  };
  const a = await repo.execute(op);
  await e.sync();
  await repo.undo(a, op);
  await e.sync();
  expect(await w.qty(i.payload.id, 'B1-P1')).toBe(2);
  await expect(repo.undo('x', { type: 'item.delete', payload: { id: i.payload.id } })).rejects.toMatchObject({
    code: 'already_sent',
  });
});
it('újrajátszáskor a közben ellehetetlenült művelet nem hat, de a sorban marad', async () => {
  const e = mk();
  await e.sync();
  const i = itemOp('A', w.loc('B1-P1'), 1);
  await repo.execute(i);
  await e.sync();
  await repo.execute({ type: 'item.archive', payload: { id: i.payload.id, archived: true } });
  await srv.apply({ type: 'item.delete', payload: { id: i.payload.id } });
  const r = await srv.pull('g', (await db.getMeta('cursor'))!, 500);
  await repo.applyChanges(r.changes ?? [], r.seq, r.role);
  expect(await box()).toEqual(['pending']);
  await e.sync();
  expect(await box()).toEqual(['conflict']);
});
it('időzített újrapróbálás és rendszeres frissítés; rejtett lapon nem fut', async () => {
  const phases: string[] = [];
  srv.fail = 'network';
  const e = mk({ onPhase: (p) => phases.push(p) }, 30);
  await e.sync();
  expect(phases).toEqual(['syncing', 'retry']);
  srv.fail = 'none';
  await vi.waitFor(() => expect(phases.filter((p) => p === 'synced').length).toBeGreaterThan(2), {
    timeout: 4000,
  });
  const vis = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  await new Promise((r) => setTimeout(r, 60));
  const n = srv.calls.length;
  await new Promise((r) => setTimeout(r, 80));
  expect(srv.calls.length).toBe(n);
  vis.mockRestore();
});
it('visszavont hozzáférésről a másik lap is értesül; BroadcastChannel nélkül is működik', async () => {
  const seen: string[] = [];
  vi.stubGlobal('navigator', { onLine: true });
  const a = mk({ onRevoked: () => seen.push('a') });
  const b = mk({ onRevoked: () => seen.push('b') });
  a.start();
  b.start();
  await vi.waitFor(() => expect(srv.calls.filter((c) => c === 'pull').length).toBeGreaterThan(1));
  srv.fail = 'not_member';
  await a.sync();
  await vi.waitFor(() => expect(seen.sort()).toEqual(['a', 'b']));
  srv.fail = 'none';
  vi.stubGlobal('BroadcastChannel', undefined);
  const phases: string[] = [];
  const c = mk({ onPhase: (p) => phases.push(p) });
  c.start();
  await vi.waitFor(() => expect(phases).toContain('synced'));
});
it('belső kvótahiba is felismerhető', async () => {
  await repo.applySnapshot(await w.snapshot());
  vi.spyOn(db.outbox, 'add').mockImplementationOnce(
    () =>
      Dexie.Promise.reject(
        Object.assign(new Error('a'), { name: 'AbortError', inner: { name: 'QuotaExceededError' } }),
      ) as never,
  );
  await expect(repo.execute(itemOp('X', w.loc('B1-P1')))).rejects.toMatchObject({ code: 'quota' });
});
it('szerveroldali tárgytörlés a helyi készletsort is törli, a leltársort megtartja; el nem küldött művelet nyom nélkül visszavonható', async () => {
  const e = mk();
  await e.sync();
  const i = itemOp('A', w.loc('B1-P1'), 2);
  const [take, line] = [id(), id()];
  await repo.execute(i);
  await repo.execute({
    type: 'stocktake.start',
    payload: {
      id: take,
      name: 'L',
      scope_location_ids: [w.loc('B1')],
      lines: [{ id: line, item_id: i.payload.id, location_id: w.loc('B1-P1'), expected: 2 }],
    },
  });
  await e.sync();
  const fav: Operation = { type: 'favorite.set', payload: { item_id: i.payload.id, on: true } };
  const f = await repo.execute(fav);
  await repo.undo(f, fav);
  expect([await box(), await db.view('favorite').count()]).toEqual([[], 0]);
  await repo.applyChanges(
    [{ entity: 'item', id: i.payload.id, seq: srv.seq + 1, deleted: true, doc: null }],
    srv.seq + 1,
    'owner',
  );
  expect(await db.view('stock').where('item_id').equals(i.payload.id).count()).toBe(0);
  expect(await db.view('stocktake_line').count()).toBe(1);
});
it('nagy lemaradásnál lapozás helyett snapshot, a függő művelet megmarad', async () => {
  const e = mk();
  await e.sync();
  for (let n = 0; n < 9; n++) await srv.apply(itemOp(`N${n}`, w.loc('B1-P1')));
  srv.lag = 5000;
  srv.calls = [];
  await repo.execute(itemOp('Saját', w.loc('B1-P1')));
  await e.sync();
  expect(srv.calls).toEqual(['push:1', 'pull', 'snapshot']);
  expect(await db.view('item').count()).toBe(10);
  expect(await box()).toEqual([]);
});
