import { useSyncExternalStore } from 'react';
import { Button } from '@/ui/kit';
import { confirmDialog } from '@/ui/sheet';
import { hasDirtyForm } from './ui-state';

let waiting: ServiceWorker | null = null;
let registration: ServiceWorkerRegistration | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  void navigator.serviceWorker
    .register('/sw.js', { updateViaCache: 'none' })
    .then((r) => {
      registration = r;
      const track = (w: ServiceWorker | null) => {
        if (!w) return;
        const check = () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) {
            waiting = w;
            emit();
          }
        };
        check();
        w.addEventListener('statechange', check);
      };
      track(r.waiting);
      r.addEventListener('updatefound', () => track(r.installing));
      document.addEventListener(
        'visibilitychange',
        () => document.visibilityState === 'visible' && navigator.onLine && void r.update().catch(() => {}),
      );
    })
    .catch((e: unknown) => console.warn('Az offline mód nem aktiválható', e));
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!waiting || reloading) return; // első telepítéskor nincs újratöltés
    reloading = true;
    location.reload();
  });
}
/** Kézi frissítéskeresés. Igaz, ha van telepíthető verzió. */
export async function checkForUpdate(): Promise<boolean> {
  await registration?.update();
  await new Promise((r) => setTimeout(r, 1500));
  return waiting !== null;
}
export async function applyUpdate(): Promise<void> {
  if (
    hasDirtyForm() &&
    !(await confirmDialog({
      title: 'Nem mentett űrlapod van',
      text: 'A frissítés újratölti az alkalmazást, és a félbehagyott űrlap elveszik. A már mentett és függőben lévő módosítások megmaradnak.',
      confirm: 'Frissítés most',
      cancel: 'Később',
    }))
  )
    return;
  waiting?.postMessage('SKIP_WAITING');
}
export function UpdateBanner() {
  const has = useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => waiting !== null,
  );
  if (!has) return null;
  return (
    <div role="status" className="flex items-center gap-3 border-b border-line bg-raised px-4 py-2 text-sm">
      <span className="flex-1">Új verzió érhető el.</span>
      <Button variant="primary" onClick={() => void applyUpdate()}>
        Frissítés
      </Button>
    </div>
  );
}

const RECOVERY = 'gip.recovered';
/** Hiányzó hash-elt modul (régi lap + új kiadás): egyetlen helyreállító újratöltés, utána érthető hiba. IndexedDB-hez nem nyúl. */
export async function recoverChunk<T>(load: () => Promise<T>): Promise<T> {
  try {
    const m = await load();
    sessionStorage.removeItem(RECOVERY);
    return m;
  } catch (e) {
    if (navigator.onLine && !sessionStorage.getItem(RECOVERY) && !hasDirtyForm()) {
      sessionStorage.setItem(RECOVERY, '1');
      await registration?.update().catch(() => {});
      location.reload();
      return new Promise<T>(() => {});
    }
    throw e;
  }
}
