import { MapPin, Minus, Plus, QrCode, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { openDialog, useUi } from '@/app/ui-state';
import { useCanEdit, useGarage, usePrefs, useRun } from '@/data/hooks';
import { ItemIcon } from '@/ui/icons';
import { Button, Loading, Toggle } from '@/ui/kit';
import { Sheet } from '@/ui/sheet';
import { LocationPicker } from './pickers';
import { recentScans, rememberScan } from './scan';

const Scanner = lazy(() => import('./scanner').then((m) => ({ default: m.Scanner })));
type Lock = { release(): Promise<void> };
/** Nagy gombos nézet álló munkához: aktuális hely, gyors +/−, QR. */
export function GarageModePage() {
  const { inv } = useGarage();
  const { prefs } = usePrefs();
  const canEdit = useCanEdit();
  const run = useRun();
  const navigate = useNavigate();
  const { currentLocation } = useUi();
  const [scan, setScan] = useState(false);
  const [pick, setPick] = useState(false);
  const [awake, setAwake] = useState(false);
  const canLock = 'wakeLock' in navigator;
  const loc = inv.location.get(currentLocation ?? '');
  const go = (id: string) => {
    rememberScan(id);
    useUi.setState({ currentLocation: id });
    setScan(false);
    setPick(false);
  };
  useEffect(() => {
    if (!awake || !canLock) return;
    let lock: Lock | null = null;
    let live = true;
    const get = () =>
      void (navigator as unknown as { wakeLock: { request(t: 'screen'): Promise<Lock> } }).wakeLock
        .request('screen')
        .then(
          (l) => (live ? (lock = l) : void l.release()),
          () => live && setAwake(false),
        );
    get();
    const again = () => document.visibilityState === 'visible' && get();
    document.addEventListener('visibilitychange', again);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', again);
      void lock?.release();
    };
  }, [awake, canLock]);
  const contents = loc ? inv.contents(loc.id, true).filter((c) => !c.item.archived_at) : [];
  const step = (id: string, delta: number) => {
    if (prefs.vibration !== false) navigator.vibrate?.(20);
    void run(
      { type: 'stock.adjust', payload: { item_id: id, location_id: loc!.id, delta } },
      `${delta > 0 ? '+1' : '−1'} db`,
    );
  };
  return (
    <div className="pt-safe px-safe flex min-h-full flex-col gap-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="flex items-center gap-2 pt-3">
        <h1 className="flex-1 text-2xl font-bold">Garázs mód</h1>
        <Button size="lg" onClick={() => navigate('/')}>
          <X aria-hidden />
          Kilépés
        </Button>
      </div>
      <button
        type="button"
        onClick={() => setPick(true)}
        className="flex min-h-20 items-center gap-3 rounded-2xl border-2 border-accent bg-surface p-4 text-left"
      >
        <MapPin className="size-8 text-accent-ink" aria-hidden />
        <span className="min-w-0">
          <span className="block text-sm text-muted">Aktuális hely</span>
          <span className="block text-xl font-bold">
            {loc ? inv.path(loc.id) : 'Válassz vagy olvass be egyet'}
          </span>
        </span>
      </button>
      <div className="grid grid-cols-2 gap-3">
        <Button size="xl" variant="primary" onClick={() => setScan(true)}>
          <QrCode className="size-8" aria-hidden />
          QR
        </Button>
        <Button
          size="xl"
          disabled={!loc || !canEdit || loc.kind === 'rack'}
          onClick={() => loc && openDialog({ kind: 'item', locationId: loc.id })}
        >
          <Plus className="size-8" aria-hidden />
          Új tárgy
        </Button>
      </div>
      <ul className="flex-1 space-y-2">
        {contents.map(({ item, quantity }) => (
          <li key={item.id} className="flex items-center gap-2 rounded-2xl bg-surface p-3">
            <ItemIcon name={inv.icon(item)} color={inv.color(item)} className="size-14" />
            <span className="min-w-0 flex-1 text-lg font-semibold leading-tight">{item.name}</span>
            <Button
              size="xl"
              className="min-w-16 px-0"
              disabled={!canEdit || !quantity}
              aria-label={`${item.name}: eggyel kevesebb`}
              onClick={() => step(item.id, -1)}
            >
              <Minus aria-hidden />
            </Button>
            <span className="w-14 text-center text-2xl font-bold tabular-nums" aria-live="polite">
              {quantity}
            </span>
            <Button
              size="xl"
              className="min-w-16 px-0"
              disabled={!canEdit}
              aria-label={`${item.name}: eggyel több`}
              onClick={() => step(item.id, 1)}
            >
              <Plus aria-hidden />
            </Button>
          </li>
        ))}
        {loc?.kind === 'rack' &&
          (inv.children.get(loc.id) ?? []).map((s) => (
            <li key={s.id}>
              <Button size="xl" block onClick={() => go(s.id)}>
                {s.name} · {s.code}
              </Button>
            </li>
          ))}
        {loc && !contents.length && loc.kind !== 'rack' && (
          <li className="py-8 text-center text-lg text-muted">Itt nincs tárgy.</li>
        )}
        {!loc &&
          recentScans
            .get()
            .slice(0, 4)
            .map((id) => {
              const l = inv.location.get(id);
              return (
                l && (
                  <li key={id}>
                    <Button size="xl" block onClick={() => go(id)}>
                      {l.name} · {l.code}
                    </Button>
                  </li>
                )
              );
            })}
      </ul>
      <Toggle
        label="Képernyő ébren tartása"
        {...(canLock ? {} : { hint: 'Ez a böngésző nem támogatja' })}
        disabled={!canLock}
        checked={awake}
        onChange={setAwake}
      />
      <Sheet open={scan} onClose={() => setScan(false)} title="QR beolvasása">
        {scan && (
          <Suspense fallback={<Loading />}>
            <Scanner compact onLocation={(l) => go(l.id)} />
          </Suspense>
        )}
      </Sheet>
      <LocationPicker
        open={pick}
        allowRacks
        onClose={() => setPick(false)}
        onPick={(l) => go(l.id)}
        title="Aktuális hely"
      />
    </div>
  );
}
