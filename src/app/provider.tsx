import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, type ReactNode } from 'react';
import { GarageCtx } from '@/data/hooks';
import { useSession } from '@/data/session';
import type { GarageDb } from '@/data/db';
import type { Repository } from '@/data/repository';
import { Inventory } from '@/domain/inventory';
import { SearchIndex } from '@/domain/search';
import type { EntityMap, EntityName, Prefs } from '@/domain/types';
import { Splash } from './shell';
import { applyTheme } from './theme';

function useTable<E extends EntityName>(db: GarageDb, e: E): EntityMap[E][] | undefined {
  return useLiveQuery(() => db.view(e).toArray(), [db, e]);
}
export function GarageProvider({
  db,
  repo,
  children,
}: {
  db: GarageDb;
  repo: Repository;
  children: ReactNode;
}) {
  const identity = useSession((s) => s.identity)!;
  const role = useLiveQuery(() => db.getMeta('role'), [db]);
  const [
    garages,
    layout,
    members,
    prefsRows,
    items,
    stock,
    locations,
    categories,
    tags,
    fields,
    allocations,
    favorites,
  ] = [
    useTable(db, 'garage'),
    useTable(db, 'layout'),
    useTable(db, 'member'),
    useTable(db, 'prefs'),
    useTable(db, 'item'),
    useTable(db, 'stock'),
    useTable(db, 'location'),
    useTable(db, 'category'),
    useTable(db, 'tag'),
    useTable(db, 'field'),
    useTable(db, 'allocation'),
    useTable(db, 'favorite'),
  ];
  const inv = useMemo(
    () =>
      items && stock && locations && categories && tags && fields && allocations && favorites
        ? new Inventory({
            items,
            stock,
            locations,
            categories,
            tags,
            fields,
            allocations,
            favorites: new Set(favorites.map((f) => f.id)),
          })
        : null,
    [items, stock, locations, categories, tags, fields, allocations, favorites],
  );
  const search = useMemo(() => (inv ? new SearchIndex(inv) : null), [inv]);
  const prefs = useMemo<Prefs>(() => prefsRows?.[0] ?? { id: 'me' }, [prefsRows]);
  useEffect(() => {
    if (prefsRows) applyTheme(prefs);
  }, [prefs, prefsRows]);
  const garage = garages?.[0];
  const value = useMemo(
    () =>
      garage && layout && members && inv && search
        ? {
            db,
            repo,
            userId: identity.userId,
            role: role ?? identity.role,
            garage,
            layout,
            members,
            prefs,
            inv,
            search,
          }
        : null,
    [db, repo, identity.userId, identity.role, role, garage, layout, members, prefs, inv, search],
  );
  if (!value) return <Splash label="A garázs adatainak betöltése" />;
  return <GarageCtx.Provider value={value}>{children}</GarageCtx.Provider>;
}
