import { compareHu } from '@/domain/collate';
import { Box, Check, MapPin, Plus, Search } from 'lucide-react';
import { lazy, Suspense, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useGarage, usePrefs, useRun } from '@/data/hooks';
import { fold } from '@/domain/search';
import { t } from '@/domain/texts';
import type { Location } from '@/domain/types';
import { cn, newId } from '@/lib/util';
import { COLORS, COLOR_NAMES, ItemIcon, searchIcons } from '@/ui/icons';
import { Badge, Button, Field, Input, Loading, Row, Segmented } from '@/ui/kit';
import { Sheet } from '@/ui/sheet';
import { Plan, useLayoutDraft } from './plan';

const Scanner = lazy(() => import('./scanner').then((m) => ({ default: m.Scanner })));

export function ColorPicker({
  label,
  value,
  onChange,
  clearable,
}: {
  label: string;
  value: string | null;
  onChange: (c: string) => void;
  clearable?: () => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium text-muted">{label}</legend>
      <div className="flex flex-wrap gap-1">
        {COLORS.map((c, i) => (
          <button
            key={c}
            type="button"
            aria-label={COLOR_NAMES[i]}
            aria-pressed={value?.toUpperCase() === c}
            onClick={() => onChange(c)}
            className="grid size-11 place-items-center rounded-full"
          >
            <span
              className="grid size-8 place-items-center rounded-full border border-line"
              style={{ background: c }}
            >
              {value?.toUpperCase() === c && (
                <Check className="size-5 rounded-full bg-black/60 p-0.5 text-white" aria-hidden />
              )}
            </span>
          </button>
        ))}
        {clearable && (
          <Button variant="ghost" onClick={clearable}>
            Alapértelmezett
          </Button>
        )}
      </div>
    </fieldset>
  );
}
export function IconPicker({
  label,
  value,
  color,
  onChange,
  onClear,
}: {
  label: string;
  value: string;
  color: string;
  onChange: (i: string) => void;
  onClear?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  return (
    <div>
      <span className="mb-1.5 block text-sm font-medium text-muted">{label}</span>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <ItemIcon name={value} color={color} className="size-8" />
        Ikon választása
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Ikon választása">
        <Input
          type="search"
          aria-label="Ikon keresése"
          placeholder="pl. csavar, kert, kábel"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(3.5rem,1fr))] gap-2">
          {searchIcons(q).map((i) => (
            <button
              key={i}
              type="button"
              aria-label={i}
              aria-pressed={i === value}
              onClick={() => {
                onChange(i);
                setOpen(false);
              }}
              className={cn(
                'grid place-items-center rounded-xl p-1',
                i === value && 'bg-raised outline-2 outline-accent',
              )}
            >
              <ItemIcon name={i} color={color} />
            </button>
          ))}
        </div>
        {onClear && (
          <Button
            className="mt-4"
            block
            onClick={() => {
              onClear();
              setOpen(false);
            }}
          >
            Kategória ikonja
          </Button>
        )}
      </Sheet>
    </div>
  );
}
export function CategorySelect({
  value,
  onChange,
  allLabel = 'Nincs kategória',
  ...a
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  allLabel?: string;
  id?: string;
  'aria-label'?: string;
}) {
  const { inv } = useGarage();
  return (
    <select
      {...a}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value || null)}
      className="min-h-11 w-full rounded-xl border border-line bg-bg px-3"
    >
      <option value="">{allLabel}</option>
      {inv.categoryTree().map(({ category: c, depth }) => (
        <option key={c.id} value={c.id}>
          {depth ? `\u2003${c.name}` : c.name}
        </option>
      ))}
    </select>
  );
}
export function TagPicker({
  value,
  onChange,
  suggested = [],
}: {
  value: string[];
  onChange: (ids: string[]) => void;
  suggested?: string[];
}) {
  const { inv } = useGarage();
  const run = useRun();
  const [q, setQ] = useState('');
  const all = inv.data.tags;
  const exact = all.find((x) => fold(x.name) === fold(q));
  const shown = [...all]
    .filter(
      (x) =>
        value.includes(x.id) ||
        (q ? fold(x.name).includes(fold(q)) : suggested.includes(x.id) || all.length <= 12),
    )
    .sort((a, b) => compareHu(a.name, b.name));
  const create = async () => {
    const id = newId();
    if (
      await run({
        type: 'tag.save',
        payload: { id, base_version: 0, name: q.trim(), color: COLORS[all.length % COLORS.length]! },
      })
    ) {
      onChange([...value, id]);
      setQ('');
    }
  };
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1.5 text-sm font-medium text-muted">Címkék</legend>
      <div className="flex gap-2">
        <Input
          aria-label="Címke keresése vagy létrehozása"
          placeholder="Címke keresése vagy új"
          maxLength={40}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (exact) onChange([...new Set([...value, exact.id])]);
              else if (q.trim()) void create();
            }
          }}
        />
        {q.trim() && !exact && (
          <Button onClick={() => void create()}>
            <Plus aria-hidden />
            Új
          </Button>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {shown.map((x) => {
          const on = value.includes(x.id);
          return (
            <button
              key={x.id}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((v) => v !== x.id) : [...value, x.id])}
              className={cn(
                'min-h-11 rounded-full border px-4 text-sm font-medium',
                on ? 'border-accent bg-accent text-on-accent' : 'border-line',
              )}
            >
              {x.name}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

interface LocationPickerProps {
  open: boolean;
  onClose: () => void;
  onPick: (l: Location) => void;
  title?: string;
  /** Nem választható helyek (pl. a mozgatott doboz saját tartalma). */
  exclude?: Set<string>;
  allowRacks?: boolean;
  suggested?: string[];
}
/** Helyválasztó: lista, alaprajz vagy QR. */
export function LocationPicker({
  open,
  onClose,
  onPick,
  title = 'Hely választása',
  exclude,
  allowRacks,
  suggested = [],
}: LocationPickerProps) {
  const { inv } = useGarage();
  const { prefs, setPrefs } = usePrefs();
  const [mode, setMode] = useState<'list' | 'map' | 'qr'>('list');
  const [q, setQ] = useState('');
  const [rack, setRack] = useState<string | null>(null);
  const draft = useLayoutDraft();
  const ok = (l: Location) => !exclude?.has(l.id) && (allowRacks || l.kind !== 'rack');
  const pick = (l: Location) => {
    if (!ok(l)) return void toast.error('Ez a hely most nem választható.');
    void setPrefs({ last_location_id: l.id });
    onPick(l);
    setQ('');
    setRack(null);
    onClose();
  };
  const all = useMemo(
    () =>
      open
        ? allowRacks
          ? [...inv.data.locations.filter((l) => l.kind === 'rack'), ...inv.storages()]
          : inv.storages()
        : [],
    [inv, open, allowRacks],
  );
  const list = all.filter((l) => ok(l) && fold(`${inv.path(l.id)} ${l.code}`).includes(fold(q)));
  const quick = [...new Set([prefs.last_location_id, ...suggested, inv.virtual?.id])]
    .flatMap((id) => {
      const l = id ? inv.location.get(id) : undefined;
      return l && ok(l) ? [l] : [];
    })
    .slice(0, 4);
  const inside = rack
    ? [...inv.subtree(rack)]
        .slice(allowRacks ? 0 : 1)
        .map((id) => inv.location.get(id)!)
        .filter(ok)
    : [];
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <Segmented
        label="Választás módja"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'list', label: 'Lista' },
          { value: 'map', label: 'Alaprajz' },
          { value: 'qr', label: 'QR' },
        ]}
      />
      <div className="mt-3">
        {mode === 'list' && (
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-3 size-5 text-muted" aria-hidden />
              <Input
                type="search"
                className="pl-10"
                aria-label="Hely keresése"
                placeholder="Név vagy azonosító, pl. B1-P3"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            {!q && quick.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2" aria-label="Gyors választás">
                {quick.map((l) => (
                  <Button key={l.id} variant="outline" onClick={() => pick(l)}>
                    <MapPin className="size-4" aria-hidden />
                    {l.kind === 'virtual' ? l.name : `${l.code} · ${l.name}`}
                  </Button>
                ))}
              </div>
            )}
            <ul className="mt-2">
              {list.slice(0, 150).map((l) => (
                <li key={l.id}>
                  <LocationRow l={l} onClick={() => pick(l)} />
                </li>
              ))}
            </ul>
            {!list.length && <p className="py-8 text-center text-muted">Nincs ilyen hely.</p>}
          </>
        )}
        {mode === 'map' && (
          <div className="space-y-3">
            <div className="mx-auto h-[42dvh] max-w-sm">
              <Plan
                draft={draft}
                selectedId={rack}
                onSelect={(o) => {
                  if (o.kind === 'rack') setRack(o.id);
                  else {
                    const l = inv.location.get(o.id);
                    if (l) pick(l);
                  }
                }}
              />
            </div>
            {rack ? (
              <ul>
                {inside.map((l) => (
                  <li key={l.id}>
                    <LocationRow l={l} onClick={() => pick(l)} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-center text-muted">Válassz egy állványt vagy más tárolót.</p>
            )}
          </div>
        )}
        {mode === 'qr' && open && (
          <Suspense fallback={<Loading />}>
            <Scanner compact onLocation={(l) => pick(l)} />
          </Suspense>
        )}
      </div>
    </Sheet>
  );
}
export function LocationRow({
  l,
  onClick,
  right,
}: {
  l: Location;
  onClick?: () => void;
  right?: React.ReactNode;
}) {
  const { inv } = useGarage();
  const s = inv.summary(l.id);
  return (
    <Row
      icon={
        l.kind === 'container' ? (
          <ItemIcon name={l.icon ?? 'package'} color={l.color ?? '#8D98A8'} />
        ) : (
          <span
            aria-hidden
            className="grid size-11 shrink-0 place-items-center rounded-xl bg-raised text-xs font-bold text-muted"
          >
            {l.code.slice(0, 6)}
          </span>
        )
      }
      title={l.name}
      sub={`${l.parent_id ? `${inv.path(l.parent_id)} · ` : ''}${l.kind === 'container' ? l.code : t.locations[l.kind]}`}
      right={right ?? <Badge>{s.types ? `${s.types} tárgy` : 'üres'}</Badge>}
      {...(onClick ? { onClick } : {})}
    />
  );
}
export function LocationField({
  label,
  value,
  onChange,
  error,
  ...p
}: {
  label: string;
  value: string | null | undefined;
  onChange: (id: string) => void;
  error?: string | undefined;
} & Pick<LocationPickerProps, 'exclude' | 'suggested' | 'allowRacks'>) {
  const { inv } = useGarage();
  const [open, setOpen] = useState(false);
  const l = value ? inv.location.get(value) : undefined;
  return (
    <>
      <Field label={label} error={error}>
        {(a) => (
          <button
            {...a}
            type="button"
            onClick={() => setOpen(true)}
            className="flex min-h-12 w-full items-center gap-2 rounded-xl border border-line bg-bg px-3 text-left aria-[invalid=true]:border-danger"
          >
            {l?.kind === 'container' ? (
              <Box className="size-5 text-muted" aria-hidden />
            ) : (
              <MapPin className="size-5 text-muted" aria-hidden />
            )}
            <span className={cn('min-w-0 flex-1 truncate', !l && 'text-muted')}>
              {l ? inv.path(l.id) : 'Válassz helyet'}
            </span>
          </button>
        )}
      </Field>
      <LocationPicker
        open={open}
        onClose={() => setOpen(false)}
        onPick={(x) => onChange(x.id)}
        title={label}
        {...p}
      />
    </>
  );
}
