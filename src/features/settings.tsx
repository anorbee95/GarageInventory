import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { modules } from '@/app/App';
import { Page } from '@/app/shell';
import { PALETTES } from '@/app/theme';
import { applyUpdate, checkForUpdate } from '@/app/update';
import { useGarage, usePrefs, useQuery } from '@/data/hooks';
import { useSession } from '@/data/session';
import { checkData } from '@/domain/insights';
import { CHANGELOG } from '@/lib/changelog';
import { cn, deviceSetting, download, fmtDate, fmtDateTime } from '@/lib/util';
import { Badge, Button, Card, Field, Segmented, Select, Toggle } from '@/ui/kit';
import { confirmDialog } from '@/ui/sheet';
import { density, listStyle } from './item-list';

const quality = deviceSetting<'auto' | 'low' | 'medium' | 'high'>('quality', 'auto');
const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches ||
  (navigator as { standalone?: boolean }).standalone === true;
const isIos = () =>
  /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Minden modul és asset előtöltése, majd ellenőrzés, hogy tényleg a cache-ből szolgálhatók ki. */
export async function prepareOffline(): Promise<{ ok: boolean; missing: number }> {
  await Promise.all(Object.values(modules).map((m) => m()));
  if (!('caches' in window) || !navigator.serviceWorker?.controller) return { ok: false, missing: -1 };
  const list = (await (await fetch('/precache.json')).json()) as { files: string[] };
  const hits = await Promise.all(list.files.map((f) => caches.match(f)));
  const missing = hits.filter((h) => !h).length;
  return { ok: missing === 0, missing };
}
export function SettingsPage() {
  const { prefs, setPrefs } = usePrefs();
  const navigate = useNavigate();
  const [q, setQ] = useState(quality.get);
  const [d, setD] = useState(density.get);
  const [s, setS] = useState(listStyle.get);
  const [busy, setBusy] = useState<string | null>(null);
  const wrap = (k: string, fn: () => Promise<void>) => async () => {
    setBusy(k);
    try {
      await fn();
    } catch {
      toast.error('Nem sikerült. Ellenőrizd a kapcsolatot.');
    } finally {
      setBusy(null);
    }
  };
  return (
    <Page title="Beállítások">
      <Card className="space-y-4">
        <h2 className="font-bold">Megjelenés</h2>
        <Segmented
          label="Téma"
          value={prefs.theme ?? 'system'}
          onChange={(theme) => void setPrefs({ theme })}
          options={[
            { value: 'system', label: 'Rendszer' },
            { value: 'light', label: 'Világos' },
            { value: 'dark', label: 'Sötét' },
          ]}
        />
        <div role="group" aria-label="Színpaletta" className="grid grid-cols-2 gap-2">
          {PALETTES.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={(prefs.palette ?? 'orange') === p.id}
              onClick={() => void setPrefs({ palette: p.id })}
              className={cn(
                'flex min-h-12 items-center gap-3 rounded-xl border px-3 text-left text-sm font-medium',
                (prefs.palette ?? 'orange') === p.id ? 'border-accent bg-raised' : 'border-line',
              )}
            >
              <span aria-hidden className="size-6 rounded-full" style={{ background: p.accent }} />
              {p.name}
            </button>
          ))}
        </div>
        <Toggle
          label="Nagy betűméret"
          checked={Boolean(prefs.large_text)}
          onChange={(large_text) => void setPrefs({ large_text })}
        />
      </Card>
      <Card className="space-y-4">
        <h2 className="font-bold">Ezen az eszközön</h2>
        <Field label="3D minőség" hint="Automatikus módban akadozáskor csökken a felbontás.">
          {(a) => (
            <Select
              {...a}
              value={q}
              onChange={(e) => {
                const v = e.target.value as typeof q;
                setQ(v);
                quality.set(v);
              }}
            >
              <option value="auto">Automatikus</option>
              <option value="low">Alacsony</option>
              <option value="medium">Közepes</option>
              <option value="high">Magas, árnyékokkal</option>
            </Select>
          )}
        </Field>
        <Segmented
          label="Lista nézet"
          value={s}
          onChange={(v) => {
            setS(v);
            listStyle.set(v);
          }}
          options={[
            { value: 'list', label: 'Lista' },
            { value: 'grid', label: 'Kártyák' },
          ]}
        />
        <Segmented
          label="Listasűrűség"
          value={d}
          onChange={(v) => {
            setD(v);
            density.set(v);
          }}
          options={[
            { value: 'comfortable', label: 'Kényelmes' },
            { value: 'compact', label: 'Tömör' },
          ]}
        />
      </Card>
      <Card>
        <h2 className="font-bold">Működés</h2>
        <Toggle
          label="Javaslatok"
          hint="Korábbi tárgyaid alapján ajánl kategóriát, címkét és helyet. Magától semmit nem ír be."
          checked={prefs.suggestions !== false}
          onChange={(suggestions) => void setPrefs({ suggestions })}
        />
        <Field label="Első gyorsgomb a kezdőlapon">
          {(a) => (
            <Select
              {...a}
              disabled={prefs.suggestions === false}
              value={prefs.quick_action ?? 'frequent'}
              onChange={(e) => void setPrefs({ quick_action: e.target.value })}
            >
              <option value="frequent">Leggyakoribb művelet</option>
              <option value="last">Utolsó művelet</option>
            </Select>
          )}
        </Field>
        <Toggle
          label="Hang beolvasáskor"
          checked={Boolean(prefs.sound)}
          onChange={(sound) => void setPrefs({ sound })}
        />
        <Toggle
          label="Rezgés"
          {...('vibrate' in navigator ? {} : { hint: 'Ez a böngésző nem támogatja' })}
          disabled={!('vibrate' in navigator)}
          checked={prefs.vibration !== false && 'vibrate' in navigator}
          onChange={(vibration) => void setPrefs({ vibration })}
        />
      </Card>
      {!isStandalone() && <InstallCard />}
      <Card className="space-y-3">
        <h2 className="font-bold">Alkalmazás</h2>
        <p className="text-sm text-muted">
          Verzió: {__APP_VERSION__} · build: {__BUILD_ID__}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            busy={busy === 'update'}
            onClick={() =>
              void wrap('update', async () => {
                if (await checkForUpdate()) await applyUpdate();
                else toast('Ez a legfrissebb verzió.');
              })()
            }
          >
            Frissítés keresése
          </Button>
          <Button
            busy={busy === 'offline'}
            onClick={() =>
              void wrap('offline', async () => {
                const r = await prepareOffline();
                if (r.ok) toast.success('Minden készen áll az offline használatra.');
                else
                  toast.error(
                    r.missing < 0
                      ? 'Az offline mód még nem aktív. Zárd be, és nyisd meg újra az alkalmazást.'
                      : `${r.missing} fájl még hiányzik. Próbáld újra.`,
                  );
              })()
            }
          >
            Offline előkészítés
          </Button>
          <Button onClick={() => navigate('/diagnosztika')}>Diagnosztika</Button>
        </div>
        <details>
          <summary className="min-h-11 cursor-pointer py-2 font-medium">Változások</summary>
          {CHANGELOG.map((c) => (
            <div key={c.version} className="py-2 text-sm">
              <b>{c.version}</b> <span className="text-muted">{fmtDate(c.date)}</span>
              <ul className="list-disc pl-5">
                {c.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </div>
          ))}
        </details>
      </Card>
    </Page>
  );
}
interface InstallEvent extends Event {
  prompt(): Promise<void>;
}
let deferred: InstallEvent | null = null;
if (typeof window !== 'undefined')
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallEvent;
  });
function InstallCard() {
  return (
    <Card className="space-y-3">
      <h2 className="font-bold">Telepítés</h2>
      {deferred ? (
        <Button variant="primary" onClick={() => void deferred?.prompt()}>
          Telepítés erre az eszközre
        </Button>
      ) : isIos() ? (
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>Nyisd meg az oldalt Safariban.</li>
          <li>Koppints a Megosztás gombra (négyzet felfelé nyíllal).</li>
          <li>Válaszd a „Főképernyőhöz adás” lehetőséget.</li>
          <li>Indítsd a Garage Pro ikonról, és lépj be ott is egyszer.</li>
        </ol>
      ) : (
        <p className="text-sm text-muted">
          Chrome-ban és Edge-ben a címsor végén lévő telepítés ikonra kattints. Macen, Safariban: Fájl ›
          Hozzáadás a Dockhoz.
        </p>
      )}
    </Card>
  );
}
/** Érzékeny adat (név, e-mail, tárgynév, azonosító) nélküli állapotjelentés. */
export function DiagnosticsPage() {
  const { inv, db } = useGarage();
  const { phase, identity } = useSession();
  const [info, setInfo] = useState<Record<string, string>>({});
  const meta = useQuery(async (x) => ({
    cursor: await x.getMeta('cursor'),
    at: await x.getMeta('lastSyncAt'),
    err: await x.getMeta('lastError'),
    box: await x.outbox.toArray(),
  }));
  useEffect(() => {
    void (async () => {
      const e = await navigator.storage?.estimate?.().catch(() => undefined);
      const persisted = await navigator.storage?.persisted?.().catch(() => false);
      const gl = document.createElement('canvas').getContext('webgl2');
      const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
      const keys = 'caches' in window ? await caches.keys() : [];
      setInfo({
        Kapcsolat: navigator.onLine ? 'online' : 'offline',
        'Telepített mód': isStandalone() ? 'igen' : 'nem',
        'Offline kiszolgáló': navigator.serviceWorker?.controller ? 'aktív' : 'nem aktív',
        Gyorsítótár: keys.join(', ') || 'nincs',
        Tárhely: e
          ? `${((e.usage ?? 0) / 1e6).toFixed(1)} MB / ${((e.quota ?? 0) / 1e9).toFixed(1)} GB`
          : 'ismeretlen',
        'Tartós tárhely': persisted ? 'igen' : 'nem garantált',
        WebGL2: gl ? String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'elérhető') : 'nem elérhető',
        Képernyő: `${innerWidth}×${innerHeight} @${devicePixelRatio}`,
        Böngésző: navigator.userAgent,
      });
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    })();
  }, []);
  const issues = checkData(inv);
  const all: Record<string, string> = {
    Verzió: `${__APP_VERSION__} (${__BUILD_ID__})`,
    ...info,
    Szinkron: phase,
    'Utolsó siker': meta?.at ? fmtDateTime(meta.at) : 'még nem volt',
    'Utolsó hibakód': meta?.err || 'nincs',
    Kurzor: String(meta?.cursor ?? '–'),
    'Függő műveletek': String(meta?.box.length ?? 0),
    Ütközések:
      (meta?.box ?? [])
        .filter((b) => ['conflict', 'rejected', 'blocked'].includes(b.status))
        .map((b) => b.code)
        .join(', ') || 'nincs',
    Rekordok: `${inv.data.items.length} tárgy, ${inv.data.locations.length} hely, ${inv.data.stock.length} készletsor`,
    'Adatbázis verzió': String(db.verno),
    Adatellenőrzés: `${issues.length} jelzés`,
  };
  const text = Object.entries(all)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');
  return (
    <Page title="Diagnosztika">
      <Card>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          {Object.entries(all).map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted">{k}</dt>
              <dd className="min-w-0 break-words">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <div className="flex flex-wrap gap-2">
        <Button
          onClick={() =>
            void navigator.clipboard.writeText(text).then(
              () => toast.success('Vágólapra másolva'),
              () => toast.error('Nem sikerült a másolás'),
            )
          }
        >
          Másolás
        </Button>
        <Button onClick={() => download(text, 'garage-pro-diagnosztika.txt')}>Mentés fájlba</Button>
      </div>
      <p className="text-sm text-muted">A jelentés nem tartalmaz nevet, e-mail-címet vagy tárgynevet.</p>
      <Card className="space-y-3">
        <h2 className="font-bold">Gyorsítótár javítása</h2>
        <p className="text-sm text-muted">
          Csak az alkalmazás letöltött fájljait frissíti. A készletadatokhoz és a {meta?.box.length ?? 0}{' '}
          függő művelethez nem nyúl.
        </p>
        <Button
          onClick={() =>
            void (async () => {
              if (!navigator.onLine) return void toast.error('Ehhez internetkapcsolat kell.');
              if (
                !(await confirmDialog({
                  title: 'Újratöltöd az alkalmazásfájlokat?',
                  text: 'Az adataid és a függő módosítások megmaradnak.',
                  confirm: 'Újratöltés',
                }))
              )
                return;
              for (const k of await caches.keys()) if (k.startsWith('gip-app-')) await caches.delete(k);
              for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
              location.reload();
            })()
          }
        >
          Alkalmazásfájlok újratöltése
        </Button>
      </Card>
      {issues.length > 0 && (
        <Card>
          <h2 className="mb-2 font-bold">
            Adatellenőrzés <Badge tone="warn">{issues.length}</Badge>
          </h2>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {issues.slice(0, 50).map((i, n) => (
              <li key={n}>{i.text}</li>
            ))}
          </ul>
        </Card>
      )}
      {identity && (
        <p className="text-sm text-muted">
          Offline használható eddig:{' '}
          {fmtDate(new Date(identity.lastOnlineAt + 30 * 86_400_000).toISOString())}
        </p>
      )}
    </Page>
  );
}
