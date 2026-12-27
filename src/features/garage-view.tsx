import { ChevronLeft, Maximize2, Minimize2, RotateCcw, Tag as TagIcon, TagsIcon } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { recoverChunk } from '@/app/update';
import { openDialog } from '@/app/ui-state';
import { useCanEdit, useGarage, usePrefs } from '@/data/hooks';
import { findPath } from '@/domain/geometry';
import { compareLocations } from '@/domain/inventory';
import { fmtNum } from '@/lib/util';
import { Badge, Button, Loading, Segmented } from '@/ui/kit';
import { Sheet } from '@/ui/sheet';
import { ContentsList } from './location';
import { LocationRow } from './pickers';
import { Plan, useLayoutDraft } from './plan';
import { anchorOf, type CameraMode } from './three/arrange';
import type { Focus } from './three/scene';
import { ErrorBoundary } from '@/app/shell';

const Scene = lazy(() => recoverChunk(() => import('./three/scene')));
export const NO_FOCUS: Focus = { top: null, surface: null, container: null };
let glOk: boolean | null = null;
function webgl(): boolean {
  if (glOk === null) {
    try {
      glOk = Boolean(document.createElement('canvas').getContext('webgl2'));
    } catch {
      glOk = false;
    }
  }
  return glOk;
}
const readQuality = () => {
  try {
    return JSON.parse(localStorage.getItem('gip.device.quality') ?? '"auto"') as
      'auto' | 'low' | 'medium' | 'high';
  } catch {
    return 'auto' as const;
  }
};
const readMode = (): CameraMode => {
  try {
    return (
      (JSON.parse(localStorage.getItem('gip.device.camera') ?? 'null') as { mode: CameraMode } | null)
        ?.mode ?? 'iso'
    );
  } catch {
    return 'iso';
  }
};

/** A garázs megjelenítője: 3D, 2D és lista ugyanazokkal az adatokkal és kijelöléssel. */
export function GarageView({
  highlight,
  initialFocus,
  className,
}: {
  highlight?: { locationIds: string[]; itemId: string } | null;
  initialFocus?: string | null;
  className?: string;
}) {
  const { inv } = useGarage();
  const { prefs, setPrefs } = usePrefs();
  const canEdit = useCanEdit();
  const navigate = useNavigate();
  const draft = useLayoutDraft();
  const [gl, setGl] = useState(webgl);
  const view = prefs.last_view ?? '3d';
  const shown = view === '3d' && !gl ? '2d' : view;
  const [focus, setFocus] = useState<Focus>(NO_FOCUS);
  const [mode, setMode] = useState<CameraMode>(readMode);
  const [reset, setReset] = useState(0);
  const [full, setFull] = useState(false);
  const [labels, setLabels] = useState(true);
  const [route, setRoute] = useState(false);
  const targets = useMemo(
    () =>
      (highlight?.locationIds ?? (initialFocus ? [initialFocus] : [])).flatMap((id) => {
        const a = anchorOf(inv, id);
        return a ? [{ ...a, id }] : [];
      }),
    [highlight, initialFocus, inv],
  );
  const key = targets.map((x) => x.id).join();
  useEffect(() => {
    const a = targets[0];
    // Egyetlen találatnál rögtön odaáll a kamera; többnél mindet kiemeli.
    if (a && targets.length === 1)
      setFocus({
        top: a.top,
        surface: a.surface !== a.top ? a.surface : null,
        container: inv.location.get(a.id)?.kind === 'container' ? a.id : null,
      });
    else setFocus(NO_FOCUS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const hot = useMemo(() => new Set(targets.map((x) => x.surface)), [targets]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of targets) m.set(x.top, (m.get(x.top) ?? 0) + 1);
    return m;
  }, [targets]);
  const top = focus.top ?? targets[0]?.top ?? null;
  const path = useMemo(() => (route && top ? findPath(draft, top) : null), [route, top, draft]);
  const toggleRoute = () => {
    if (!route && top && !findPath(draft, top))
      return void toast('A bejárattól nincs szabad út ehhez a helyhez az alaprajz szerint.');
    setRoute(!route);
  };
  const current = focus.container ?? focus.surface;
  const topLoc = focus.top ? inv.location.get(focus.top) : undefined;
  const back = () =>
    setFocus(
      focus.container
        ? { ...focus, container: null }
        : focus.surface && focus.surface !== focus.top
          ? { ...focus, surface: null }
          : NO_FOCUS,
    );
  const siblings =
    topLoc?.kind === 'rack' ? [...(inv.children.get(topLoc.id) ?? [])].sort(compareLocations) : [];
  const step = (d: number) => {
    const i = siblings.findIndex((s) => s.id === focus.surface);
    const n = siblings[i + d];
    if (n) setFocus({ top: focus.top, surface: n.id, container: null });
  };
  const sheetId = current ?? (shown !== 'list' ? focus.top : null);
  const sheetLoc = sheetId ? inv.location.get(sheetId) : undefined;
  return (
    <div className={full ? 'fixed inset-0 z-30 bg-bg' : `relative ${className ?? ''}`}>
      {shown === '3d' && (
        <ErrorBoundary label="A 3D nézet nem indult el">
          <Suspense fallback={<Loading label="3D nézet betöltése" />}>
            <Scene
              draft={draft}
              inv={inv}
              focus={focus}
              onFocus={setFocus}
              mode={mode}
              resetKey={reset}
              highlights={hot}
              path={path}
              labels={labels}
              quality={readQuality()}
              onLost={() => {
                setGl(false);
                toast('A 3D nézet többször leállt, ezért 2D-re váltottunk.');
              }}
              {...(canEdit
                ? { onDropItem: (itemId: string, to: string) => openDialog({ kind: 'move', itemId, to }) }
                : {})}
            />
          </Suspense>
        </ErrorBoundary>
      )}
      {shown === '2d' && (
        <div className="absolute inset-0 p-2 pt-20">
          <Plan
            draft={draft}
            selectedId={focus.top}
            highlights={counts}
            path={path}
            badge={(o) =>
              o.kind === 'rack'
                ? `${o.shelves.filter((s) => !inv.isEmpty(s.id)).length}/${o.shelves.length}`
                : ''
            }
            onSelect={(o) =>
              o.kind !== 'door' &&
              setFocus({ top: o.id, surface: o.kind === 'rack' ? null : o.id, container: null })
            }
          />
        </div>
      )}
      {shown === 'list' && <LocationTree />}
      {(!full || labels) && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-2 p-3 [&>*]:pointer-events-auto">
          {focus.top && shown !== 'list' ? (
            <Button className="glass border border-line" onClick={back}>
              <ChevronLeft aria-hidden />
              {current && focus.surface !== focus.top ? topLoc?.name : 'Garázs'}
            </Button>
          ) : (
            <Segmented
              label="Nézet"
              className="glass border border-line"
              value={shown}
              onChange={(v) => {
                setFocus(NO_FOCUS);
                void setPrefs({ last_view: v });
              }}
              options={[
                ...(gl ? [{ value: '3d' as const, label: '3D' }] : []),
                { value: '2d', label: '2D' },
                { value: 'list', label: 'Lista' },
              ]}
            />
          )}
          {shown !== 'list' && (
            <div className="flex flex-col gap-2">
              <Button
                size="icon"
                className="glass border border-line"
                aria-label={full ? 'Kilépés a teljes képernyőből' : 'Teljes képernyő'}
                onClick={() => setFull(!full)}
              >
                {full ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
              </Button>
              {shown === '3d' && (
                <>
                  <Button
                    size="icon"
                    className="glass border border-line"
                    aria-label="Kamera alaphelyzetbe"
                    onClick={() => {
                      setFocus(NO_FOCUS);
                      setReset(reset + 1);
                    }}
                  >
                    <RotateCcw aria-hidden />
                  </Button>
                  <Button
                    size="icon"
                    className="glass border border-line"
                    aria-label={labels ? 'Feliratok elrejtése' : 'Feliratok megjelenítése'}
                    aria-pressed={labels}
                    onClick={() => setLabels(!labels)}
                  >
                    {labels ? <TagIcon aria-hidden /> : <TagsIcon aria-hidden />}
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
      )}
      {shown === '3d' && !focus.top && (!full || labels) && (
        <div className="absolute bottom-3 left-1/2 z-10 -translate-x-1/2">
          <Segmented
            label="Kamera"
            className="glass border border-line"
            value={mode}
            onChange={(m) => {
              setMode(m);
              setReset(reset + 1);
            }}
            options={[
              { value: 'iso', label: 'Izo' },
              { value: 'top', label: 'Felül' },
              { value: 'perspective', label: 'Perspektíva' },
            ]}
          />
        </div>
      )}
      {targets.length > 1 && !focus.top && (
        <div
          role="status"
          className="glass absolute bottom-20 left-1/2 z-10 -translate-x-1/2 rounded-xl border border-line px-3 py-2 text-sm font-semibold"
        >
          {targets.length} helyen található
        </div>
      )}
      {sheetLoc && shown !== 'list' && (
        <Sheet
          open
          modal={false}
          snap="peek"
          onClose={() => setFocus(NO_FOCUS)}
          title={`${sheetLoc.name} · ${sheetLoc.code}`}
        >
          <LocationSummary id={sheetLoc.id} />
          <div className="my-3 flex flex-wrap gap-2">
            {canEdit && sheetLoc.kind !== 'rack' && (
              <Button variant="primary" onClick={() => openDialog({ kind: 'item', locationId: sheetLoc.id })}>
                Tárgy ide
              </Button>
            )}
            <Button onClick={() => navigate(`/hely/${sheetLoc.id}`)}>Megnyitás</Button>
            {gl && draft.objects.some((o) => o.kind === 'door') && (
              <Button aria-pressed={route} onClick={toggleRoute}>
                {route ? 'Útvonal elrejtése' : 'Útvonal'}
              </Button>
            )}
            {siblings.length > 1 && focus.surface && (
              <>
                <Button disabled={siblings.at(-1)?.id === focus.surface} onClick={() => step(1)}>
                  Feljebb
                </Button>
                <Button disabled={siblings[0]?.id === focus.surface} onClick={() => step(-1)}>
                  Lejjebb
                </Button>
              </>
            )}
          </div>
          {sheetLoc.kind === 'rack' ? (
            <ul>
              {[...siblings].reverse().map((s) => (
                <li key={s.id}>
                  <LocationRow
                    l={s}
                    onClick={() => setFocus({ top: focus.top, surface: s.id, container: null })}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <ContentsList id={sheetLoc.id} onContainer={(c) => setFocus({ ...focus, container: c })} />
          )}
        </Sheet>
      )}
    </div>
  );
}
export function LocationSummary({ id }: { id: string }) {
  const { inv } = useGarage();
  const s = inv.summary(id);
  return (
    <p className="flex flex-wrap gap-2">
      <Badge tone="accent">{s.types} tárgy</Badge>
      <Badge>{fmtNum(s.pieces)} db</Badge>
      {s.containers > 0 && <Badge>{s.containers} doboz</Badge>}
    </p>
  );
}
/** Teljes értékű, képernyőolvasóval is bejárható alternatíva: állvány → polc → doboz → tárgy. */
export function LocationTree() {
  const { inv } = useGarage();
  const tops = inv.data.locations.filter((l) => !l.parent_id).sort(compareLocations);
  return (
    <div className="px-safe mx-auto h-full max-w-3xl space-y-2 overflow-y-auto pb-6 pt-20">
      {tops.map((l) => {
        const kids = inv.children.get(l.id) ?? [];
        const s = inv.summary(l.id);
        return (
          <details key={l.id} className="rounded-2xl border border-line bg-surface">
            <summary className="flex min-h-14 cursor-pointer items-center gap-3 px-4 font-semibold">
              <span className="flex-1">
                {l.name} <span className="text-muted">· {l.code}</span>
              </span>
              <Badge>{s.types ? `${s.types} tárgy` : 'üres'}</Badge>
            </summary>
            <div className="border-t border-line p-2">
              {l.kind === 'rack' ? (
                [...kids].reverse().map((k) => (
                  <details key={k.id}>
                    <summary className="flex min-h-12 cursor-pointer items-center gap-2 rounded-xl px-3 hover:bg-raised">
                      <span className="flex-1">
                        {k.name} <span className="text-muted">· {k.code}</span>
                      </span>
                      <Badge>{inv.summary(k.id).types || 'üres'}</Badge>
                    </summary>
                    <div className="pl-3">
                      <ContentsList id={k.id} />
                    </div>
                  </details>
                ))
              ) : (
                <ContentsList id={l.id} />
              )}
            </div>
          </details>
        );
      })}
    </div>
  );
}
