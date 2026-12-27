import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import Dexie from 'dexie';
import { useState } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GarageProvider } from '@/app/provider';
import { ErrorBoundary } from '@/app/shell';
import { hasDirtyForm, openDialog, useUi } from '@/app/ui-state';
import { GarageDb } from '@/data/db';
import { Repository } from '@/data/repository';
import { useSession } from '@/data/session';
import { DialogHost } from '@/features/dialogs';
import { ItemPage } from '@/features/item';
import { SearchPage } from '@/features/search';
import { SyncPage } from '@/features/sync-center';
import { QuantityInput } from '@/ui/kit';
import { confirmDialog, ConfirmHost } from '@/ui/sheet';
import { id, itemOp, world } from '../helpers/world';

let db: GarageDb, repo: Repository, w: Awaited<ReturnType<typeof world>>;
beforeEach(async () => {
  w = await world();
  await w.run(itemOp('Csavarhúzó', w.loc('B1-P1'), 3, { category_id: w.cats[0]!.id }));
  db = new GarageDb('u1', id());
  repo = new Repository(db);
  await repo.applySnapshot(await w.snapshot());
  useSession.setState({
    stage: 'ready',
    identity: {
      userId: 'u1',
      email: 'a@example.test',
      garageId: 'g',
      garageName: 'G',
      role: 'owner',
      lastOnlineAt: Date.now(),
      maxSeenAt: Date.now(),
    },
    db,
    repo,
    phase: 'offline',
  });
});
afterEach(async () => {
  act(() => useUi.setState({ dialog: null }));
  await Dexie.delete(db.name);
});
const app = (path = '/') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <GarageProvider db={db} repo={repo}>
        <Routes>
          <Route path="/" element={<SearchPage />} />
          <Route path="/targy/:id" element={<ItemPage />} />
          <Route path="/szinkron" element={<SyncPage />} />
        </Routes>
        <DialogHost />
        <ConfirmHost />
      </GarageProvider>
    </MemoryRouter>,
  );

describe('TEST-QA-002 komponensek', () => {
  it('üres űrlap nem menthető, a hiba a mezőhöz kötött és felolvasható', async () => {
    const u = userEvent.setup();
    app();
    await screen.findByText('Csavarhúzó');
    act(() => openDialog({ kind: 'item' }));
    const d = await screen.findByRole('dialog', { name: 'Új tárgy' });
    await u.click(within(d).getByRole('button', { name: 'Mentés' }));
    expect(await within(d).findByText('Add meg a tárgy nevét')).toBeInTheDocument();
    const name = within(d).getByLabelText('Név');
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(name).toHaveAccessibleDescription('Add meg a tárgy nevét');
    expect(within(d).getByText('Válassz helyet', { selector: 'p' })).toBeInTheDocument();
    expect(await db.outbox.count()).toBe(0);
    await u.type(name, 'csavarhuzo');
    expect(await within(d).findByText('Van már hasonló nevű tárgy')).toBeInTheDocument();
    expect(hasDirtyForm()).toBe(true);
    await u.click(within(d).getByRole('button', { name: 'Bezárás' }));
    await u.click(await screen.findByRole('button', { name: 'Elvetés' }));
    await waitFor(() => expect(hasDirtyForm()).toBe(false));
  });
  it('szerkesztés csak a változott mezőt küldi', async () => {
    const u = userEvent.setup();
    const item = (await db.view('item').toArray())[0]!;
    app();
    await screen.findByText('Csavarhúzó');
    act(() => openDialog({ kind: 'item', edit: item }));
    const d = await screen.findByRole('dialog', { name: 'Tárgy szerkesztése' });
    await u.type(within(d).getByLabelText('Megjegyzés'), 'piros');
    await u.click(within(d).getByRole('button', { name: 'Mentés' }));
    await waitFor(async () =>
      expect(await db.outbox.toArray()).toMatchObject([
        { op: { type: 'item.update', payload: { base: { note: '' }, patch: { note: 'piros' } } } },
      ]),
    );
    expect(Object.keys(((await db.outbox.toArray())[0]!.op.payload as { patch: object }).patch)).toEqual([
      'note',
    ]);
  });
  it('megtekintőnél nincs módosító gomb', async () => {
    await db.setMeta({ role: 'viewer' });
    const item = (await db.view('item').toArray())[0]!;
    app(`/targy/${item.id}`);
    await screen.findByRole('heading', { name: 'Csavarhúzó' });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Szerkesztés' })).toBeNull());
    for (const n of ['Mozgatás', 'Kiadás', 'Korrekció', 'Hozzáadás: 1 db'])
      expect(screen.queryByRole('button', { name: n })).toBeNull();
  });
  it('ütközésnél mindkét érték látszik, a saját megtartása új műveletet készít', async () => {
    const u = userEvent.setup();
    const item = (await db.view('item').toArray())[0]!;
    const op = await repo
      .execute({
        type: 'item.update',
        payload: { id: item.id, base: { name: 'Régi' }, patch: { name: 'Enyém' } },
      })
      .catch(() => null);
    expect(op).toBeNull(); // helyben is ütközne
    const real = await repo.execute({
      type: 'item.update',
      payload: { id: item.id, base: { name: 'Csavarhúzó' }, patch: { name: 'Enyém' } },
    });
    await repo.applyResults([
      {
        id: real,
        status: 'conflict',
        code: 'field_conflict',
        detail: { fields: { name: { server: 'Övé', mine: 'Enyém' } } },
        seq: 1,
      },
    ]);
    await repo.applyChanges(
      [{ entity: 'item', id: item.id, seq: 2, deleted: false, doc: { ...item, name: 'Övé' } }],
      2,
      'owner',
    );
    const { container } = app('/szinkron');
    expect(await screen.findByRole('cell', { name: 'Övé' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Enyém' })).toBeInTheDocument();
    expect(
      (
        await axe.run(container, {
          rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
        })
      ).violations,
    ).toEqual([]);
    await u.click(screen.getByRole('button', { name: 'A sajátom legyen' }));
    await waitFor(async () =>
      expect((await db.outbox.toArray())[0]).toMatchObject({ status: 'pending', sent: 0 }),
    );
    expect((await db.outbox.toArray())[0]!.id).not.toBe(real);
    expect((await db.view('item').get(item.id))!.name).toBe('Enyém');
  });
  it('mennyiségmező: csak egész, határok között', async () => {
    const u = userEvent.setup();
    const T = () => {
      const [v, s] = useState(5);
      return <QuantityInput label="Darab" value={v} onChange={s} min={1} max={9} />;
    };
    render(<T />);
    const i = screen.getByRole('textbox', { name: 'Darab' });
    await u.click(i);
    await u.clear(i);
    await u.type(i, '4x');
    expect(i).toHaveValue('9'); // 1 → 14 → felső határ
    expect(screen.getByRole('button', { name: 'Darab: eggyel több' })).toBeDisabled();
    await u.click(screen.getByRole('button', { name: 'Darab: eggyel kevesebb' }));
    expect(i).toHaveValue('8');
  });
  it('gépelt megerősítés és hibahatár', async () => {
    const u = userEvent.setup();
    render(<ConfirmHost />);
    let r: Promise<boolean>;
    act(() => {
      r = confirmDialog({ title: 'Törlés', typed: 'Saját garázs', confirm: 'Tovább', danger: true });
    });
    const ok = await screen.findByRole('button', { name: 'Tovább' });
    expect(ok).toBeDisabled();
    await u.type(screen.getByRole('textbox'), 'Saját garázs');
    await u.click(ok);
    await expect(r!).resolves.toBe(true);
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const Boom = () => {
      throw new Error('x');
    };
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('A helyben mentett adataid megvannak');
    spy.mockRestore();
  });
});
