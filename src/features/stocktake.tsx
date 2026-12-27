import { compareHu } from '@/domain/collate';
import { Check, ListChecks, QrCode } from 'lucide-react';
import { lazy, Suspense, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { NotFound } from '@/app/App';
import { Page } from '@/app/shell';
import { openDialog } from '@/app/ui-state';
import { useCanEdit, useGarage, useQuery, useRun } from '@/data/hooks';
import type { StocktakeLine } from '@/domain/types';
import { cn, fmtDateTime, newId } from '@/lib/util';
import { Badge, Button, Card, Empty, Field, Input, Loading, QuantityInput, Row, Toggle } from '@/ui/kit';
import { confirmDialog, Sheet } from '@/ui/sheet';
import { LocationPicker } from './pickers';

const Scanner = lazy(() => import('./scanner').then((m) => ({ default: m.Scanner })));
const STATUS = { open: 'Folyamatban', finished: 'Lezárva', cancelled: 'Megszakítva' } as const;

export function StocktakesPage() {
  const { inv } = useGarage();
  const run = useRun();
  const canEdit = useCanEdit();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [picker, setPicker] = useState(false);
  const [scope, setScope] = useState<string[]>([]);
  const [name, setName] = useState('');
  const takes = useQuery(async (db) =>
    (await db.view('stocktake').toArray()).sort((a, b) => b.started_at.localeCompare(a.started_at)),
  );
  const ids = useMemo(() => {
    const s = new Set<string>();
    if (!scope.length) for (const l of inv.data.locations) s.add(l.id);
    for (const id of scope) for (const x of inv.subtree(id)) s.add(x);
    return s;
  }, [scope, inv]);
  const lines = useMemo(
    () =>
      [...ids].flatMap((id) =>
        (inv.stockByLocation.get(id) ?? []).filter(
          (r) => inv.item.has(r.item_id) && !inv.item.get(r.item_id)!.archived_at,
        ),
      ),
    [ids, inv],
  );
  const label = scope.length ? scope.map((id) => inv.location.get(id)?.name).join(', ') : 'Teljes garázs';
  const start = async () => {
    const id = newId();
    const roots = scope.length ? scope : inv.data.locations.filter((l) => !l.parent_id).map((l) => l.id);
    if (
      await run(
        {
          type: 'stocktake.start',
          payload: {
            id,
            name: name.trim() || `${label}, ${new Date().toLocaleDateString('hu-HU')}`.slice(0, 120),
            scope_location_ids: roots,
            lines: lines.map((r) => ({
              id: newId(),
              item_id: r.item_id,
              location_id: r.location_id,
              expected: r.quantity,
            })),
          },
        },
        'Leltár elindítva',
      )
    )
      navigate(`/leltar/${id}`);
  };
  if (!takes) return <Loading />;
  return (
    <Page
      title="Leltár"
      actions={
        canEdit && (
          <Button variant="primary" onClick={() => setOpen(true)}>
            Új leltár
          </Button>
        )
      }
    >
      {takes.map((x) => (
        <Card key={x.id} className="p-2">
          <Row
            icon={<ListChecks className="size-6 text-accent-ink" aria-hidden />}
            title={x.name}
            sub={`${fmtDateTime(x.started_at)}${x.summary ? ` · ${x.summary.corrected} korrekció` : ''}`}
            right={
              <Badge tone={x.status === 'open' ? 'warn' : x.status === 'finished' ? 'ok' : 'muted'}>
                {STATUS[x.status]}
              </Badge>
            }
            onClick={() => navigate(`/leltar/${x.id}`)}
          />
        </Card>
      ))}
      {!takes.length && (
        <Empty title="Még nem volt leltár" icon={<ListChecks />}>
          <p>
            Számold végig a garázst, egy állványt vagy csak egy polcot. Bármikor félbehagyhatod, offline is
            folytatható.
          </p>
        </Empty>
      )}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Új leltár"
        snap="half"
        footer={
          <Button
            block
            variant="primary"
            size="lg"
            disabled={!lines.length && !scope.length}
            onClick={() => void start()}
          >
            Indítás: {lines.length} tétel
          </Button>
        }
      >
        <div className="space-y-4">
          <div>
            <p className="mb-1.5 text-sm font-medium text-muted">Mit számolunk?</p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant={scope.length ? 'outline' : 'primary'}
                aria-pressed={!scope.length}
                onClick={() => setScope([])}
              >
                Teljes garázs
              </Button>
              {scope.map((id) => (
                <Button
                  key={id}
                  variant="primary"
                  aria-label={`${inv.path(id)} eltávolítása`}
                  onClick={() => setScope(scope.filter((x) => x !== id))}
                >
                  {inv.path(id)} ×
                </Button>
              ))}
              <Button variant="outline" onClick={() => setPicker(true)}>
                <QrCode className="size-4" aria-hidden />
                Állvány, polc vagy QR
              </Button>
            </div>
          </div>
          <Field label="Név (nem kötelező)">
            {(a) => (
              <Input
                {...a}
                maxLength={120}
                placeholder={label}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            )}
          </Field>
        </div>
        <LocationPicker
          open={picker}
          allowRacks
          onClose={() => setPicker(false)}
          onPick={(l) => setScope([...new Set([...scope, l.id])])}
        />
      </Sheet>
    </Page>
  );
}
export function StocktakePage() {
  const { id = '' } = useParams();
  const { inv } = useGarage();
  const run = useRun();
  const canEdit = useCanEdit();
  const navigate = useNavigate();
  const take = useQuery(
    (db) =>
      db
        .view('stocktake')
        .get(id)
        .then((x) => x ?? null),
    [id],
  );
  const lines = useQuery((db) => db.view('stocktake_line').where('stocktake_id').equals(id).toArray(), [id]);
  const [at, setAt] = useState<string | null>(null);
  const [scan, setScan] = useState(false);
  const [review, setReview] = useState(false);
  const [todo, setTodo] = useState(false);
  const groups = useMemo(() => {
    const m = new Map<string, StocktakeLine[]>();
    for (const l of lines ?? []) m.set(l.location_id, [...(m.get(l.location_id) ?? []), l]);
    return [...m].sort((a, b) => compareHu(a[1][0]?.location_name ?? '', b[1][0]?.location_name ?? ''));
  }, [lines]);
  if (take === undefined || !lines) return <Loading />;
  if (take === null) return <NotFound title="Ez a leltár nem található" />;
  const done = lines.filter((l) => l.counted !== null);
  const diff = done.filter((l) => l.counted !== l.expected);
  const editable = canEdit && take.status === 'open';
  const count = (l: StocktakeLine, counted: number | null) =>
    void run({ type: 'stocktake.count', payload: { id: l.id, counted } });
  const scoped = new Set(take.scope_location_ids.flatMap((x) => [...inv.subtree(x)]));
  const finish = async () => {
    if (await run({ type: 'stocktake.finish', payload: { id } }, 'Leltár lezárva')) setReview(false);
  };
  const cancel = async () => {
    if (
      await confirmDialog({
        title: 'Megszakítod a leltárt?',
        text: 'A készlet nem változik. A már megszámolt értékek nem kerülnek be.',
        confirm: 'Megszakítás',
        danger: true,
      })
    )
      if (await run({ type: 'stocktake.cancel', payload: { id } }, 'Leltár megszakítva')) navigate('/leltar');
  };
  const visible = groups.filter(
    ([loc, ls]) => (!at || at === loc) && (!todo || ls.some((l) => l.counted === null)),
  );
  return (
    <Page
      title={take.name}
      actions={<Badge tone={take.status === 'open' ? 'warn' : 'ok'}>{STATUS[take.status]}</Badge>}
    >
      <Card className="space-y-3">
        <div
          role="progressbar"
          aria-label="Leltár haladása"
          aria-valuemin={0}
          aria-valuemax={lines.length}
          aria-valuenow={done.length}
          className="h-3 overflow-hidden rounded-full bg-raised"
        >
          <div
            className="h-full bg-accent transition-[width]"
            style={{ width: `${lines.length ? (done.length / lines.length) * 100 : 0}%` }}
          />
        </div>
        <p className="text-sm text-muted">
          {done.length} / {lines.length} tétel megszámolva · {diff.length} eltérés
        </p>
        {take.summary && (
          <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
            {(
              [
                ['Egyezik', take.summary.matching],
                ['Korrigálva', take.summary.corrected],
                ['Többlet', take.summary.surplus],
                ['Hiány', take.summary.shortage],
                ['Nem számolt', take.summary.uncounted],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="rounded-xl bg-bg p-3">
                <dt className="text-muted">{k}</dt>
                <dd className="text-xl font-bold">{v}</dd>
              </div>
            ))}
          </dl>
        )}
        {editable && (
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => setReview(true)} disabled={!done.length}>
              Áttekintés és lezárás
            </Button>
            <Button onClick={() => setScan(true)}>
              <QrCode aria-hidden />
              Polc beolvasása
            </Button>
            <Button variant="ghost" onClick={() => void cancel()}>
              Megszakítás
            </Button>
          </div>
        )}
        {editable && <Toggle label="Csak a hátralévők" checked={todo} onChange={setTodo} />}
        {at && (
          <Button variant="outline" onClick={() => setAt(null)}>
            Minden hely mutatása
          </Button>
        )}
      </Card>
      {visible.map(([loc, ls]) => (
        <Card key={loc} className="space-y-1">
          <h2 className="font-bold">{ls[0]!.location_name}</h2>
          {ls
            .sort((a, b) => compareHu(a.item_name, b.item_name))
            .map((l) => (
              <div
                key={l.id}
                className={cn(
                  'flex flex-wrap items-center gap-2 rounded-xl p-2',
                  l.counted !== null && 'bg-bg',
                )}
              >
                <div className="min-w-40 flex-1">
                  <p className="font-medium">{l.item_name}</p>
                  <p className="text-sm text-muted">
                    Nyilvántartás: {l.expected} db
                    {l.counted !== null && l.counted !== l.expected && (
                      <b className={l.counted < l.expected ? 'text-danger' : 'text-warn'}>
                        {' '}
                        · {l.counted > l.expected ? 'többlet' : 'hiány'}: {Math.abs(l.counted - l.expected)}
                      </b>
                    )}
                  </p>
                </div>
                {editable ? (
                  l.counted === null ? (
                    <div className="flex gap-2">
                      <Button
                        variant="primary"
                        onClick={() => count(l, l.expected)}
                        aria-label={`${l.item_name}: egyezik`}
                      >
                        <Check aria-hidden />
                        Egyezik
                      </Button>
                      <Button onClick={() => count(l, 0)} aria-label={`${l.item_name}: hiányzik`}>
                        Nincs meg
                      </Button>
                      <Button
                        onClick={() => count(l, Math.max(0, l.expected - 1))}
                        aria-label={`${l.item_name}: más darabszám`}
                      >
                        Más
                      </Button>
                    </div>
                  ) : (
                    <div className="w-44">
                      <QuantityInput
                        label={`${l.item_name} megszámolva`}
                        value={l.counted}
                        onChange={(v) => count(l, v)}
                      />
                    </div>
                  )
                ) : (
                  <b>{l.counted ?? '–'} db</b>
                )}
              </div>
            ))}
          {editable && (
            <Button
              variant="ghost"
              onClick={() => openDialog({ kind: 'item', locationId: loc, stocktakeId: id })}
            >
              Itt talált új tárgy
            </Button>
          )}
        </Card>
      ))}
      {!visible.length && (
        <Empty title={lines.length ? 'Itt minden kész' : 'Nincs számolandó tétel'}>
          {editable && at && scoped.has(at) && (
            <Button onClick={() => openDialog({ kind: 'item', locationId: at, stocktakeId: id })}>
              Itt talált új tárgy
            </Button>
          )}
        </Empty>
      )}
      <Sheet open={scan} onClose={() => setScan(false)} title="Polc vagy doboz beolvasása">
        {scan && (
          <Suspense fallback={<Loading />}>
            <Scanner
              compact
              onLocation={(l) => {
                if (!scoped.has(l.id)) return void toast.error('Ez a hely nincs benne a leltárban.');
                setAt(l.id);
                setScan(false);
              }}
            />
          </Suspense>
        )}
      </Sheet>
      <Sheet
        open={review}
        onClose={() => setReview(false)}
        title="Leltár lezárása"
        footer={
          <Button block variant="primary" size="lg" onClick={() => void finish()}>
            Lezárás és {diff.length} korrekció
          </Button>
        }
      >
        <p className="text-muted">
          A korrekciók egyszerre kerülnek be. Ha egy készlet a leltár közben megváltozott, semmi nem módosul,
          és a Szinkronizálás oldalon dönthetsz.
        </p>
        {lines.length > done.length && (
          <p className="mt-3 rounded-xl bg-raised p-3 text-sm text-warn">
            {lines.length - done.length} tétel nincs megszámolva. Ezek készlete nem változik.
          </p>
        )}
        <ul className="mt-3 divide-y divide-line">
          {diff.map((l) => (
            <li key={l.id} className="flex items-center gap-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{l.item_name}</span>
                <span className="block text-sm text-muted">{l.location_name}</span>
              </span>
              <span className="tabular-nums">
                {l.expected} → <b>{l.counted}</b>
              </span>
            </li>
          ))}
        </ul>
        {!diff.length && <p className="mt-4 font-semibold text-ok">Minden megszámolt tétel egyezik.</p>}
      </Sheet>
    </Page>
  );
}
