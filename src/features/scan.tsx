import { ArrowRight, MapPin } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { openDialog } from '@/app/ui-state';
import { useCanEdit, useGarage, useRun } from '@/data/hooks';
import type { SimpleOp } from '@/domain/operations';
import type { Location } from '@/domain/types';
import { deviceSetting } from '@/lib/util';
import { ItemIcon } from '@/ui/icons';
import { Button, Card, QuantityInput, Segmented, Toggle } from '@/ui/kit';
import { Sheet } from '@/ui/sheet';
import { LocationSummary } from './garage-view';
import { ContentsList } from './location';
import { LocationRow } from './pickers';
import { Scanner } from './scanner';

export const recentScans = deviceSetting<string[]>('recent-scans', []);
export const rememberScan = (id: string) =>
  recentScans.set([id, ...recentScans.get().filter((x) => x !== id)].slice(0, 10));

export function ScanPage() {
  const { inv } = useGarage();
  const canEdit = useCanEdit();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'open' | 'move' | 'series'>('open');
  const [found, setFound] = useState<Location | null>(null);
  const [recent, setRecent] = useState(recentScans.get);
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [packing, setPacking] = useState(false);
  const [packTo, setPackTo] = useState<string | null>(null);
  const waiting = inv.virtual ? inv.contents(inv.virtual.id).length : 0;
  const seen = (l: Location) => {
    rememberScan(l.id);
    setRecent(recentScans.get());
  };
  const onLocation = (l: Location) => {
    seen(l);
    if (mode === 'move') {
      if (!from) {
        if (l.kind === 'rack') return void toast.error('Polcot vagy dobozt olvass be forrásnak.');
        setFrom(l.id);
        toast(`Forrás: ${inv.path(l.id)}. Most olvasd be a célt.`);
      } else if (l.id === from) toast.error('A cél ugyanaz, mint a forrás.');
      else if (l.kind === 'rack') toast.error('Célnak polcot vagy dobozt olvass be.');
      else setTo(l.id);
      return;
    }
    if (mode === 'series') {
      if (packing && waiting && l.kind !== 'rack' && l.id !== inv.virtual?.id) setPackTo(l.id);
      else toast.success(`${l.name} · ${l.code}`);
      return;
    }
    setFound(l);
  };
  const live = found ? inv.location.get(found.id) : undefined;
  return (
    <div className="px-safe mx-auto flex min-h-full max-w-3xl flex-col gap-3 py-3">
      <h1 className="sr-only">QR beolvasás</h1>
      <Segmented
        label="Mód"
        value={mode}
        onChange={(m) => {
          setMode(m);
          setFrom(null);
          setTo(null);
        }}
        options={[
          { value: 'open', label: 'Megnyitás' },
          ...(canEdit ? [{ value: 'move' as const, label: 'Mozgatás' }] : []),
          { value: 'series', label: 'Sorozat' },
        ]}
      />
      {mode === 'move' && (
        <p role="status" className="flex flex-wrap items-center gap-2 rounded-xl bg-raised p-3 text-sm">
          <b>{from ? inv.path(from) : '1. Olvasd be a forrást'}</b>
          <ArrowRight className="size-4" aria-hidden />
          <span>{to ? inv.path(to) : '2. Olvasd be a célt'}</span>
          {from && (
            <Button
              variant="ghost"
              onClick={() => {
                setFrom(null);
                setTo(null);
              }}
            >
              Újrakezdés
            </Button>
          )}
        </p>
      )}
      {mode === 'series' && canEdit && (
        <Toggle
          label="Pakolás"
          hint={
            waiting
              ? `Beolvasás után kiválaszthatod, mi kerül oda az elhelyezésre váró ${waiting} tárgyból`
              : 'Nincs elhelyezésre váró tárgy'
          }
          disabled={!waiting}
          checked={packing && waiting > 0}
          onChange={setPacking}
        />
      )}
      {/* A mód vagy a lépés váltása új beolvasót indít. */}
      <Scanner
        key={`${mode}-${from ?? ''}`}
        continuous={mode === 'series'}
        onLocation={onLocation}
        compact={recent.length > 0}
      />
      {recent.length > 0 && (
        <Card className="p-2">
          <h2 className="px-3 pt-2 text-sm font-semibold text-muted">Utoljára beolvasott helyek</h2>
          {recent.flatMap((id) => {
            const l = inv.location.get(id);
            return l
              ? [
                  <LocationRow
                    key={id}
                    l={l}
                    onClick={() => (mode === 'move' ? onLocation(l) : setFound(l))}
                  />,
                ]
              : [];
          })}
        </Card>
      )}
      <Sheet
        open={Boolean(live)}
        onClose={() => setFound(null)}
        title={live ? `${live.name} · ${live.code}` : ''}
        snap="half"
      >
        {live && (
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-muted">
              <MapPin className="size-4" aria-hidden />
              {inv.path(live.id)}
            </p>
            <LocationSummary id={live.id} />
            <div className="flex flex-wrap gap-2">
              {canEdit && live.kind !== 'rack' && (
                <>
                  <Button variant="primary" onClick={() => openDialog({ kind: 'item', locationId: live.id })}>
                    Tárgy ide
                  </Button>
                  <Button onClick={() => openDialog({ kind: 'stock', locationId: live.id })}>
                    Készlet növelése
                  </Button>
                  <Button
                    onClick={() => {
                      setFound(null);
                      setMode('move');
                      setFrom(live.id);
                    }}
                  >
                    Mozgatás innen
                  </Button>
                </>
              )}
              {canEdit && live.kind === 'container' && (
                <Button onClick={() => openDialog({ kind: 'moveContainer', id: live.id })}>
                  Doboz mozgatása
                </Button>
              )}
              <Button onClick={() => navigate(`/hely/${live.id}`)}>Megnyitás</Button>
              <Button onClick={() => navigate(`/?hely=${live.id}`)}>Mutasd a garázsban</Button>
            </div>
            {live.kind === 'rack' ? (
              (inv.children.get(live.id) ?? []).map((s) => (
                <LocationRow key={s.id} l={s} onClick={() => setFound(s)} />
              ))
            ) : (
              <ContentsList id={live.id} onContainer={(id) => setFound(inv.location.get(id) ?? null)} />
            )}
          </div>
        )}
      </Sheet>
      {packTo && inv.virtual && (
        <TransferSheet from={inv.virtual.id} to={packTo} onClose={() => setPackTo(null)} />
      )}
      {from && to && (
        <TransferSheet
          from={from}
          to={to}
          onClose={(done) => {
            setTo(null);
            if (done) setFrom(null);
          }}
        />
      )}
    </div>
  );
}
/** Két QR közötti mozgatás: tárgyanként mennyiség, vagy az egész doboz. */
export function TransferSheet({
  from,
  to,
  onClose,
}: {
  from: string;
  to: string;
  onClose: (done: boolean) => void;
}) {
  const { inv } = useGarage();
  const run = useRun();
  const [qty, setQty] = useState<Record<string, number>>({});
  const src = inv.location.get(from);
  const contents = inv.contents(from);
  const picked = contents.filter((c) => (qty[c.item.id] ?? 0) > 0);
  const save = async () => {
    const ops = picked.map((c): SimpleOp => ({
      type: 'stock.move',
      payload: { item_id: c.item.id, from, to, quantity: Math.min(qty[c.item.id]!, c.quantity) },
    }));
    if (
      await run(
        ops.length === 1 ? ops[0]! : { type: 'batch', payload: { label: 'Mozgatás QR-rel', ops } },
        `${picked.length} tárgy áthelyezve`,
      )
    )
      onClose(true);
  };
  const whole = async () => {
    if (
      src?.parent_id &&
      (await run(
        { type: 'container.move', payload: { id: from, base_parent: src.parent_id, to } },
        `${src.name} áthelyezve`,
      ))
    )
      onClose(true);
  };
  return (
    <Sheet
      open
      onClose={() => onClose(false)}
      title="Mit viszünk át?"
      footer={
        <Button block variant="primary" size="lg" disabled={!picked.length} onClick={() => void save()}>
          {picked.length} tárgy áthelyezése
        </Button>
      }
    >
      <p className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-raised p-3 text-sm">
        {inv.path(from)}
        <ArrowRight className="size-4" aria-hidden />
        {inv.path(to)}
      </p>
      {src?.kind === 'container' && (
        <Button block className="mb-3" onClick={() => void whole()}>
          Az egész doboz áthelyezése
        </Button>
      )}
      {contents.length > 1 && (
        <Button
          variant="ghost"
          onClick={() => setQty(Object.fromEntries(contents.map((c) => [c.item.id, c.quantity])))}
        >
          Mindent kijelölök
        </Button>
      )}
      <ul className="space-y-2">
        {contents.map((c) => (
          <li key={c.item.id} className="flex items-center gap-3">
            <ItemIcon name={inv.icon(c.item)} color={inv.color(c.item)} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{c.item.name}</span>
              <span className="text-sm text-muted">{c.quantity} db van itt</span>
            </span>
            <div className="w-40">
              <QuantityInput
                label={c.item.name}
                max={c.quantity}
                value={qty[c.item.id] ?? 0}
                onChange={(n) => setQty({ ...qty, [c.item.id]: n })}
              />
            </div>
          </li>
        ))}
      </ul>
      {!contents.length && <p className="py-6 text-center text-muted">A forráson közvetlenül nincs tárgy.</p>}
    </Sheet>
  );
}
