import { Box, ListChecks, MoveRight, PackagePlus, Search } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { openDialog } from '@/app/ui-state';
import { useCanEdit, useGarage, usePrefs, useQuery } from '@/data/hooks';
import { quickAction } from '@/domain/insights';
import { deviceSetting, fmtNum } from '@/lib/util';
import { Button, Input } from '@/ui/kit';
import { GarageView } from './garage-view';
import { WelcomeGuide } from './help';
import { ItemList } from './item-list';

const WIDE = '(min-width: 1100px) and (pointer: fine)';
function useWide() {
  const [on, set] = useState(() => matchMedia(WIDE).matches);
  useEffect(() => {
    const m = matchMedia(WIDE);
    const f = () => set(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return on;
}
const panelWidth = deviceSetting('panel-width', 340);
/** Asztali, átméretezhető tárgylista a garázs mellett. A sorok a 3D polcokra húzhatók. */
function SidePanel() {
  const { search } = useGarage();
  const [w, setW] = useState(panelWidth.get);
  const [q, setQ] = useState('');
  const dq = useDeferredValue(q);
  const items = useMemo(() => search.search(dq), [search, dq]);
  const resize = (v: number) => {
    const n = Math.round(Math.min(560, Math.max(280, v)));
    setW(n);
    panelWidth.set(n);
  };
  return (
    <>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Panel szélessége"
        aria-valuemin={280}
        aria-valuemax={560}
        aria-valuenow={w}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') resize(w + 20);
          if (e.key === 'ArrowRight') resize(w - 20);
        }}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) =>
          e.currentTarget.hasPointerCapture(e.pointerId) &&
          resize(e.currentTarget.parentElement!.getBoundingClientRect().right - e.clientX)
        }
        className="w-1.5 shrink-0 cursor-col-resize touch-none bg-line transition-colors hover:bg-accent"
      />
      <aside aria-label="Tárgyak" style={{ width: w }} className="shrink-0 overflow-y-auto bg-surface p-3">
        <Input
          type="search"
          aria-label="Szűrés a panelen"
          placeholder="Szűrés"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <p className="py-2 text-sm text-muted">Áthelyezéshez húzd a tárgyat egy polcra.</p>
        <ItemList items={items} limit={40} />
      </aside>
    </>
  );
}
export function HomePage() {
  const { inv } = useGarage();
  const { prefs } = usePrefs();
  const canEdit = useCanEdit();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    // A főképernyő-ikon „Új tárgy” gyorsparancsa.
    if (params.get('uj') !== 'targy') return;
    setParams({}, { replace: true });
    if (canEdit) openDialog({ kind: 'item' });
  }, [params, setParams, canEdit]);
  const itemId = params.get('targy');
  const place = params.get('hely');
  const wide = useWide();
  const highlight = useMemo(
    () =>
      itemId
        ? {
            itemId,
            locationIds: (inv.stockByItem.get(itemId) ?? [])
              .filter((s) => s.quantity > 0)
              .map((s) => s.location_id),
          }
        : null,
    [inv, itemId],
  );
  const types = inv.data.items.filter((i) => !i.archived_at && inv.available(i.id) > 0).length;
  const count = (k: string) => inv.data.locations.filter((l) => l.kind === k).length;
  const history = useQuery((db) => db.view('history').toArray(), []);
  const first =
    prefs.suggestions === false || !history ? 'item' : quickAction(history, prefs.quick_action ?? 'frequent');
  const actions = [
    { id: 'item', label: 'Új tárgy', icon: PackagePlus, run: () => openDialog({ kind: 'item' }) },
    { id: 'box', label: 'Új doboz', icon: Box, run: () => openDialog({ kind: 'container' }) },
    { id: 'move', label: 'Mozgatás', icon: MoveRight, run: () => openDialog({ kind: 'move' }) },
    { id: 'take', label: 'Leltár', icon: ListChecks, run: () => navigate('/leltar') },
  ].sort((a, b) => Number(b.id === first) - Number(a.id === first));
  return (
    <div className="flex h-full flex-col">
      <h1 className="sr-only">Garázs</h1>
      <div className="px-safe space-y-2 py-2">
        <button
          type="button"
          onClick={() => navigate('/kereses?fokusz=1')}
          className="flex min-h-12 w-full items-center gap-3 rounded-2xl border border-line bg-surface px-4 text-left text-muted"
        >
          <Search className="size-5" aria-hidden />
          Mit keresel a garázsban?
        </button>
        <p className="flex gap-4 px-1 text-sm text-muted">
          <span>
            <b className="text-fg">{fmtNum(types)}</b> tárgytípus
          </span>
          <span>
            <b className="text-fg">{count('container')}</b> doboz
          </span>
          <span>
            <b className="text-fg">{count('shelf')}</b> polc
          </span>
        </p>
      </div>
      <div className="flex min-h-0 flex-1">
        <GarageView
          className="min-h-0 min-w-0 flex-1"
          highlight={highlight}
          initialFocus={place}
          key={`${itemId}-${place}`}
        />
        {wide && <SidePanel />}
      </div>
      {canEdit && (
        <div className="no-scrollbar px-safe flex gap-2 overflow-x-auto border-t border-line py-2">
          {actions.map(({ id, label, icon: I, run }, i) => (
            <Button
              key={id}
              variant={i === 0 ? 'primary' : 'secondary'}
              className="flex-1 whitespace-nowrap px-2 text-[0.8rem] sm:text-sm"
              onClick={run}
            >
              <I className="size-4" aria-hidden />
              {label}
            </Button>
          ))}
        </div>
      )}
      {!prefs.onboarding_done && <WelcomeGuide />}
    </div>
  );
}
