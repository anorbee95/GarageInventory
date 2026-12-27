import { Bookmark, History, Search, SlidersHorizontal, X } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { openDialog } from '@/app/ui-state';
import { useCanEdit, useGarage, usePrefs } from '@/data/hooks';
import { t } from '@/domain/texts';
import type { ItemFilters } from '@/domain/types';
import { fold } from '@/domain/search';
import { newId } from '@/lib/util';
import { Badge, Button, Card, Empty, Field, Input, Select, Toggle } from '@/ui/kit';
import { Sheet } from '@/ui/sheet';
import { ItemList } from './item-list';
import { CategorySelect, LocationField, LocationRow, TagPicker } from './pickers';

const SORTS = {
  relevance: 'Relevancia',
  name: 'Név',
  location: 'Hely',
  quantity: 'Darabszám',
  date: 'Legújabb',
} as const;
const AVAIL = {
  available: 'Elérhető',
  zero: 'Elfogyott',
  loan: 'Kölcsönben',
  in_use: 'Használatban',
  missing: 'Hiányzik',
} as const;
const readFilters = (p: URLSearchParams): ItemFilters => {
  try {
    return JSON.parse(p.get('f') ?? '{}') as ItemFilters;
  } catch {
    return {};
  }
};
export function SearchPage() {
  const { search, inv } = useGarage();
  const { prefs, setPrefs } = usePrefs();
  const canEdit = useCanEdit();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const filters = useMemo(() => readFilters(params), [params]);
  const dq = useDeferredValue(q);
  const results = useMemo(() => search.search(dq, filters), [search, dq, filters]);
  const boxes = useMemo(
    () =>
      dq.trim().length < 2
        ? []
        : inv.data.locations.filter((l) => fold(`${l.name} ${l.code}`).includes(fold(dq))).slice(0, 5),
    [inv, dq],
  );
  const setFilters = (f: ItemFilters) => {
    const clean = Object.fromEntries(
      Object.entries(f).filter(
        ([, v]) => v !== undefined && v !== false && v !== '' && !(Array.isArray(v) && !v.length),
      ),
    );
    setParams(
      { ...(q ? { q } : {}), ...(Object.keys(clean).length ? { f: JSON.stringify(clean) } : {}) },
      { replace: true },
    );
  };
  const active = Object.keys(filters).filter((k) => k !== 'sort').length;
  const past = prefs.search_history ?? [];
  const remember = () => {
    const v = q.trim();
    if (v.length >= 2 && past[0] !== v)
      void setPrefs({ search_history: [v, ...past.filter((x) => x !== v)].slice(0, 10) });
  };
  const suggestions = q.length >= 2 ? search.suggest(q).filter((s) => s !== q) : [];
  return (
    <div className="px-safe mx-auto max-w-3xl space-y-3 py-3 pb-10">
      <h1 className="sr-only">Keresés</h1>
      <form
        role="search"
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          remember();
          (document.activeElement as HTMLElement | null)?.blur();
        }}
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-3.5 size-5 text-muted" aria-hidden />
          <Input
            type="search"
            autoFocus={params.has('fokusz')}
            aria-label="Keresés a készletben"
            placeholder="Név, kategória, címke, hely…"
            className="min-h-12 pl-10 pr-11 [&::-webkit-search-cancel-button]:hidden"
            enterKeyHint="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onBlur={remember}
          />
          {q && (
            <button
              type="button"
              aria-label="Keresés törlése"
              className="absolute right-0.5 top-0.5 grid size-11 place-items-center text-muted"
              onClick={() => setQ('')}
            >
              <X className="size-5" aria-hidden />
            </button>
          )}
        </div>
        <Button
          size="icon"
          className="relative min-h-12 min-w-12"
          aria-label={`Szűrők${active ? `, ${active} aktív` : ''}`}
          onClick={() => setOpen(true)}
        >
          <SlidersHorizontal aria-hidden />
          {active > 0 && (
            <span className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-accent text-xs font-bold text-on-accent">
              {active}
            </span>
          )}
        </Button>
      </form>
      {suggestions.length > 0 && (
        <div className="no-scrollbar flex gap-2 overflow-x-auto" aria-label="Javaslatok">
          {suggestions.map((s) => (
            <Button key={s} variant="outline" className="whitespace-nowrap" onClick={() => setQ(s)}>
              {s}
            </Button>
          ))}
        </div>
      )}
      {!q && !active && (past.length > 0 || (prefs.saved_filters?.length ?? 0) > 0) && (
        <Card className="space-y-3">
          {(prefs.saved_filters ?? []).length > 0 && (
            <div>
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-muted">
                <Bookmark className="size-4" aria-hidden />
                Mentett szűrők
              </h2>
              <div className="flex flex-wrap gap-2">
                {prefs.saved_filters!.map((s) => (
                  <span key={s.id} className="flex items-center rounded-xl bg-raised">
                    <Button
                      className="pr-1"
                      onClick={() => {
                        setQ(s.query);
                        setParams({ q: s.query, f: JSON.stringify(s.filters) });
                      }}
                    >
                      {s.name}
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`${s.name} mentett szűrő törlése`}
                      onClick={() =>
                        void setPrefs({ saved_filters: prefs.saved_filters!.filter((x) => x.id !== s.id) })
                      }
                    >
                      <X className="size-4" aria-hidden />
                    </Button>
                  </span>
                ))}
              </div>
            </div>
          )}
          {past.length > 0 && (
            <div>
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-muted">
                <History className="size-4" aria-hidden />
                <span className="flex-1">Korábbi keresések</span>
                <Button
                  variant="ghost"
                  className="text-sm"
                  onClick={() => void setPrefs({ search_history: null })}
                >
                  Törlés
                </Button>
              </h2>
              <div className="flex flex-wrap gap-2">
                {past.map((h) => (
                  <Button key={h} variant="outline" onClick={() => setQ(h)}>
                    {h}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}
      {active > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {filters.categoryId && <Badge>{inv.categoryName(filters.categoryId)}</Badge>}
          {filters.locationId && <Badge>{inv.path(filters.locationId)}</Badge>}
          {filters.condition && <Badge>{t.conditions[filters.condition]}</Badge>}
          {filters.availability && <Badge>{AVAIL[filters.availability]}</Badge>}
          {filters.favorite && <Badge>Kedvencek</Badge>}
          {filters.tagIds?.map((x) => (
            <Badge key={x}>{inv.tag.get(x)?.name}</Badge>
          ))}
          {filters.includeZero && <Badge>Nullásokkal</Badge>}
          {filters.includeArchived && <Badge>Archiváltakkal</Badge>}
          <Button variant="ghost" onClick={() => setFilters({})}>
            Szűrők törlése
          </Button>
        </div>
      )}
      {boxes.length > 0 && (
        <Card>
          <h2 className="mb-1 text-sm font-semibold text-muted">Helyek</h2>
          {boxes.map((l) => (
            <LocationRow
              key={l.id}
              l={l}
              onClick={() => {
                remember();
                navigate(`/hely/${l.id}`);
              }}
            />
          ))}
        </Card>
      )}
      <p role="status" className="sr-only">
        {results.length} találat
      </p>
      {results.length ? (
        <Card className="p-2">
          <ItemList items={results} />
        </Card>
      ) : inv.data.items.length === 0 ? (
        <Empty title="Még nincs tárgy a garázsban" icon={<Search />}>
          {canEdit && (
            <Button variant="primary" onClick={() => openDialog({ kind: 'item' })}>
              Első tárgy felvétele
            </Button>
          )}
        </Empty>
      ) : (
        <Empty title="Nincs találat" icon={<Search />}>
          <p>Az elfogyott és az archivált tárgyak alapból rejtve vannak.</p>
          {!filters.includeZero && (
            <Button onClick={() => setFilters({ ...filters, includeZero: true, includeArchived: true })}>
              Keresés a rejtettek között is
            </Button>
          )}
        </Empty>
      )}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Szűrés és rendezés"
        footer={
          <Button block variant="primary" onClick={() => setOpen(false)}>
            {results.length} találat mutatása
          </Button>
        }
      >
        <div className="space-y-4">
          <Field label="Rendezés">
            {(a) => (
              <Select
                {...a}
                value={filters.sort ?? (q ? 'relevance' : 'name')}
                onChange={(e) =>
                  setFilters({ ...filters, sort: e.target.value as NonNullable<ItemFilters['sort']> })
                }
              >
                {Object.entries(SORTS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Kategória">
            {(a) => (
              <CategorySelect
                id={a.id}
                allLabel="Bármelyik"
                value={filters.categoryId ?? null}
                onChange={(c) => setFilters({ ...filters, categoryId: c ?? undefined } as ItemFilters)}
              />
            )}
          </Field>
          <LocationField
            label="Hely és minden, ami benne van"
            allowRacks
            value={filters.locationId}
            onChange={(l) => setFilters({ ...filters, locationId: l })}
          />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Elérhetőség">
              {(a) => (
                <Select
                  {...a}
                  value={filters.availability ?? ''}
                  onChange={(e) =>
                    setFilters({ ...filters, availability: (e.target.value || undefined) as never })
                  }
                >
                  <option value="">Bármilyen</option>
                  {Object.entries(AVAIL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Állapot">
              {(a) => (
                <Select
                  {...a}
                  value={filters.condition ?? ''}
                  onChange={(e) =>
                    setFilters({ ...filters, condition: (e.target.value || undefined) as never })
                  }
                >
                  <option value="">Bármilyen</option>
                  {Object.entries(t.conditions).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          <TagPicker value={filters.tagIds ?? []} onChange={(tagIds) => setFilters({ ...filters, tagIds })} />
          <Toggle
            label="Csak kedvencek"
            checked={Boolean(filters.favorite)}
            onChange={(favorite) => setFilters({ ...filters, favorite })}
          />
          <Toggle
            label="Elfogyottak is"
            checked={Boolean(filters.includeZero)}
            onChange={(includeZero) => setFilters({ ...filters, includeZero })}
          />
          <Toggle
            label="Archiváltak is"
            checked={Boolean(filters.includeArchived)}
            onChange={(includeArchived) => setFilters({ ...filters, includeArchived })}
          />
          <div className="flex items-end gap-2 border-t border-line pt-4">
            <Field label="Szűrő mentése" className="flex-1">
              {(a) => (
                <Input
                  {...a}
                  placeholder="pl. Javítandó gépek"
                  maxLength={40}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              )}
            </Field>
            <Button
              disabled={!name.trim()}
              onClick={() => {
                void setPrefs({
                  saved_filters: [
                    ...(prefs.saved_filters ?? []),
                    { id: newId(), name: name.trim(), query: q, filters },
                  ].slice(-20),
                });
                setName('');
              }}
            >
              Mentés
            </Button>
          </div>
        </div>
      </Sheet>
    </div>
  );
}
