import { useLiveQuery } from 'dexie-react-hooks';
import { createContext, useContext } from 'react';
import { toast } from 'sonner';
import { DomainError, toMessage } from '@/domain/errors';
import type { Inventory } from '@/domain/inventory';
import type { Operation } from '@/domain/operations';
import type { SearchIndex } from '@/domain/search';
import type { Garage, LayoutObject, Member, Prefs, Role } from '@/domain/types';
import type { GarageDb } from './db';
import type { Repository } from './repository';
import { inverse } from './resolve';

export interface GarageContext {
  db: GarageDb;
  repo: Repository;
  userId: string;
  role: Role;
  garage: Garage;
  layout: LayoutObject[];
  members: Member[];
  prefs: Prefs;
  inv: Inventory;
  search: SearchIndex;
}
export const GarageCtx = createContext<GarageContext | null>(null);
export function useGarage(): GarageContext {
  const c = useContext(GarageCtx);
  if (!c) throw new Error('GarageCtx hiányzik');
  return c;
}
/** Reaktív Dexie lekérdezés az aktuális garázs adatbázisán. */
export function useQuery<T>(fn: (db: GarageDb) => Promise<T>, deps: unknown[] = []): T | undefined {
  const { db } = useGarage();
  return useLiveQuery(() => fn(db), [db, ...deps]);
}

/** Művelet futtatása egységes visszajelzéssel. Visszavonást csak biztonságosan visszafordítható műveletnél ajánl. */
export function useRun() {
  const { repo } = useGarage();
  return async (op: Operation, message?: string): Promise<boolean> => {
    try {
      const id = await repo.execute(op);
      if (message) {
        const undoable = inverse(op) !== null;
        toast.success(
          message,
          undoable
            ? {
                action: {
                  label: 'Visszavonás',
                  onClick: () =>
                    void repo.undo(id, op).then(
                      () => toast('Visszavonva'),
                      (e: unknown) => toast.error(toMessage(e)),
                    ),
                },
              }
            : {},
        );
      }
      return true;
    } catch (e) {
      if (!(e instanceof DomainError)) console.error(e);
      toast.error(toMessage(e));
      return false;
    }
  };
}
export function usePrefs() {
  const { prefs, repo } = useGarage();
  return {
    prefs,
    setPrefs: (patch: Partial<Record<keyof Prefs, unknown>>) =>
      repo
        .execute({ type: 'prefs.set', payload: { patch } })
        .catch((e: unknown) => toast.error(toMessage(e))),
  };
}
export const useCanEdit = () => useGarage().role !== 'viewer';
