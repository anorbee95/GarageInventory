import { compareHu } from '@/domain/collate';
import { FileDown, FileUp, Sparkles, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Page } from '@/app/shell';
import { useSession } from '@/data/session';
import { useCanEdit, useGarage, useQuery, useRun } from '@/data/hooks';
import { demoOperations, removeDemo } from '@/domain/demo';
import {
  COLUMNS,
  exportRows,
  guessMapping,
  importOperations,
  parseCsv,
  readImport,
  templateRows,
  toCsv,
  validateRow,
  type Column,
  type ImportRow,
  type Mapping,
} from '@/domain/transfer';
import { cn, download, newId, today } from '@/lib/util';
import { Badge, Button, Card, Field, Input, Select, Toggle } from '@/ui/kit';
import { confirmDialog } from '@/ui/sheet';
import { CategorySelect, LocationField } from './pickers';
import { fromXlsx, toXlsx } from './xlsx';

const MAX_ROWS = 10_000;
export function TransferPage() {
  if (useCanEdit()) return <Transfer />;
  return (
    <Page title="Import és export">
      <Card>
        <p className="text-muted">
          A készletet csak tulajdonos vagy szerkesztő exportálhatja és importálhatja.
        </p>
      </Card>
    </Page>
  );
}
function Transfer() {
  const { inv } = useGarage();
  const run = useRun();
  const pending = useQuery((db) => db.outbox.where('status').notEqual('applied').count()) ?? 0;
  const phase = useSession((s) => s.phase);
  const [filter, setFilter] = useState<{ categoryId: string | null; locationId: string | null }>({
    categoryId: null,
    locationId: null,
  });
  const [perLocation, setPer] = useState(true);
  const [hidden, setHidden] = useState(true);
  const items = useMemo(
    () =>
      inv.data.items
        .filter((i) =>
          inv.matches(i, {
            includeZero: hidden,
            includeArchived: hidden,
            ...(filter.categoryId ? { categoryId: filter.categoryId } : {}),
            ...(filter.locationId ? { locationId: filter.locationId } : {}),
          }),
        )
        .sort((a, b) => compareHu(a.name, b.name)),
    [inv, filter, hidden],
  );
  const save = async (kind: 'csv' | 'xlsx') => {
    const rows = exportRows(inv, items, perLocation);
    const name = `garage-pro-keszlet-${today()}.${kind}`;
    if (kind === 'csv') download(toCsv(rows), name, 'text/csv;charset=utf-8');
    else download(await toXlsx(rows), name);
  };
  const demo = removeDemo(inv);
  const demoCount = inv.data.items.filter((i) => i.is_demo).length;
  const dropDemo = async () => {
    if (
      await confirmDialog({
        title: 'Törlöd a demókészletet?',
        text: `${demoCount} demó tárgy törlődik véglegesen. A saját tárgyaidhoz nem nyúl.${demo.keptBoxes ? ` ${demo.keptBoxes} demódoboz megmarad, mert saját tárgy van benne.` : ''}${demo.loans ? ` ${demo.loans} tárgy megmarad, mert kölcsönben van.` : ''}`,
        confirm: 'Törlés',
        danger: true,
      })
    )
      await run(
        { type: 'batch', payload: { label: 'Demókészlet törlése', ops: demo.ops } },
        'Demókészlet törölve',
      );
  };
  return (
    <Page title="Import és export" wide>
      <Card className="space-y-3">
        <h2 className="font-bold">Export</h2>
        {(pending > 0 || phase !== 'synced') && (
          <p className="rounded-xl bg-raised p-3 text-sm">
            {pending
              ? `A fájl a helyi állapotot tartalmazza, ${pending} módosítás még nincs szinkronizálva.`
              : 'A fájl az utolsó szinkronizált helyi állapotot tartalmazza.'}
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Kategória">
            {(a) => (
              <CategorySelect
                id={a.id}
                allLabel="Minden kategória"
                value={filter.categoryId}
                onChange={(categoryId) => setFilter({ ...filter, categoryId })}
              />
            )}
          </Field>
          <LocationField
            label="Hely (üresen: minden)"
            allowRacks
            value={filter.locationId}
            onChange={(locationId) => setFilter({ ...filter, locationId })}
          />
        </div>
        {(filter.categoryId || filter.locationId) && (
          <Button variant="ghost" onClick={() => setFilter({ categoryId: null, locationId: null })}>
            Szűrés törlése
          </Button>
        )}
        <Toggle
          label="Helyenként külön sor"
          hint="Kikapcsolva tárgyanként egy összesített sor készül"
          checked={perLocation}
          onChange={setPer}
        />
        <Toggle label="Elfogyott és archivált tárgyak is" checked={hidden} onChange={setHidden} />
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" disabled={!items.length} onClick={() => void save('xlsx')}>
            <FileDown aria-hidden />
            Excel ({items.length} tárgy)
          </Button>
          <Button disabled={!items.length} onClick={() => void save('csv')}>
            <FileDown aria-hidden />
            CSV
          </Button>
        </div>
      </Card>
      <ImportCard />
      <Card className="space-y-3">
        <h2 className="font-bold">Demókészlet</h2>
        <p className="text-sm text-muted">
          Kitalált tárgyak a kipróbáláshoz. Mindegyiket „Demó” megjegyzés jelöli, és egy mozdulattal
          törölhetők.
        </p>
        {demoCount ? (
          <Button onClick={() => void dropDemo()}>
            <Trash2 aria-hidden />
            Demókészlet törlése ({demoCount})
          </Button>
        ) : (
          <Button
            onClick={() =>
              void run(
                { type: 'batch', payload: { label: 'Demókészlet', ops: demoOperations(inv, newId) } },
                'Demókészlet betöltve',
              )
            }
          >
            <Sparkles aria-hidden />
            Demókészlet betöltése
          </Button>
        )}
      </Card>
    </Page>
  );
}
function ImportCard() {
  const { inv } = useGarage();
  const run = useRun();
  const [raw, setRaw] = useState<{ name: string; header: string[]; rows: string[][] } | null>(null);
  const [map, setMap] = useState<Mapping>({});
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [onlyBad, setOnlyBad] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bulkPlace, setBulk] = useState<string | null>(null);
  const load = async (f: File) => {
    try {
      const all = /\.xlsx$/i.test(f.name)
        ? await fromXlsx(f)
        : parseCsv(new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer()));
      const [header, ...body] = all;
      if (!header || !body.length) return void toast.error('A fájl üres, vagy nincs benne fejléc.');
      if (body.length > MAX_ROWS)
        return void toast.error(`Egyszerre legfeljebb ${MAX_ROWS} sor importálható.`);
      setRaw({ name: f.name, header, rows: body });
      setMap(guessMapping(header));
      setRows(null);
    } catch (e) {
      if (e instanceof TypeError && !/\.xlsx$/i.test(f.name)) {
        // Régi Excel által mentett, nem UTF-8 magyar CSV.
        const all = parseCsv(new TextDecoder('windows-1250').decode(await f.arrayBuffer()));
        const [header, ...body] = all;
        if (header && body.length) {
          setRaw({ name: f.name, header, rows: body.slice(0, MAX_ROWS) });
          setMap(guessMapping(header));
          return setRows(null);
        }
      }
      toast.error('A fájl nem olvasható. CSV vagy XLSX fájlt válassz.');
    }
  };
  const update = (line: number, p: Partial<ImportRow>) =>
    setRows((r) => r && r.map((x) => (x.line === line ? validateRow({ ...x, ...p }) : x)));
  const active = rows?.filter((r) => r.action !== 'skip') ?? [];
  const bad = active.filter((r) => r.errors.length);
  const noPlace = active.filter((r) => !r.locationId).length;
  const go = async () => {
    if (!rows || bad.length) return;
    const n = {
      create: active.filter((r) => r.action === 'create').length,
      inc: active.filter((r) => r.action === 'increase').length,
    };
    if (
      !(await confirmDialog({
        title: 'Indulhat az importálás?',
        text: `${n.create} új tárgy, ${n.inc} készletnövelés, ${rows.length - active.length} kihagyott sor. Offline is elindítható, a szinkron később megtörténik.`,
        confirm: 'Importálás',
      }))
    )
      return;
    setBusy(true);
    let ok = true;
    for (const ops of importOperations(rows, inv, newId))
      if (ok)
        ok = await run({ type: 'batch', payload: { label: `Import: ${raw?.name ?? ''}`.slice(0, 80), ops } });
    setBusy(false);
    if (!ok) return;
    toast.success(`${active.length} sor importálva`);
    setRaw(null);
    setRows(null);
  };
  const shown = (onlyBad ? rows?.filter((r) => r.errors.length && r.action !== 'skip') : rows) ?? [];
  return (
    <Card className="space-y-3">
      <h2 className="font-bold">Import</h2>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" asChild>
          <label>
            <FileUp aria-hidden />
            Fájl kiválasztása
            <input
              type="file"
              className="sr-only"
              accept=".csv,.xlsx,text/csv"
              aria-label="CSV vagy Excel fájl kiválasztása"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void load(f);
              }}
            />
          </label>
        </Button>
        <Button
          onClick={() => download(toCsv(templateRows()), 'garage-pro-sablon.csv', 'text/csv;charset=utf-8')}
        >
          CSV-sablon
        </Button>
        <Button
          onClick={() => void toXlsx(templateRows()).then((b) => download(b, 'garage-pro-sablon.xlsx'))}
        >
          Excel-sablon
        </Button>
      </div>
      {raw && !rows && (
        <>
          <p className="text-sm text-muted">
            {raw.name} · {raw.rows.length} sor. Ellenőrizd, melyik oszlop mit jelent.
          </p>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            {COLUMNS.map((c) => (
              <Field key={c} label={c === 'Név' ? 'Név (kötelező)' : c}>
                {(a) => (
                  <Select
                    {...a}
                    value={map[c] ?? ''}
                    onChange={(e) => {
                      const n: Mapping = { ...map };
                      if (e.target.value === '') delete n[c as Column];
                      else n[c as Column] = Number(e.target.value);
                      setMap(n);
                    }}
                  >
                    <option value="">Nincs a fájlban</option>
                    {raw.header.map((h, i) => (
                      <option key={i} value={i}>
                        {h || `${i + 1}. oszlop`}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            ))}
          </div>
          <Button
            variant="primary"
            disabled={map['Név'] === undefined}
            onClick={() => setRows(readImport(raw.rows, map, inv))}
          >
            Előnézet
          </Button>
        </>
      )}
      {rows && (
        <>
          <div className="flex flex-wrap items-center gap-2" role="status">
            <Badge tone="ok">{active.length - bad.length} rendben</Badge>
            <Badge tone={bad.length ? 'danger' : 'muted'}>{bad.length} hibás</Badge>
            <Badge>{rows.length - active.length} kihagyva</Badge>
            <Badge tone="warn">{rows.filter((r) => r.duplicateOf).length} már létező név</Badge>
          </div>
          {noPlace > 0 && (
            <div className="flex items-end gap-2 rounded-xl bg-raised p-3">
              <LocationField
                label={`${noPlace} sornak nincs ismert helye. Legyen mind itt:`}
                value={bulkPlace}
                onChange={(id) => {
                  setBulk(id);
                  setRows(rows.map((r) => (r.locationId ? r : validateRow({ ...r, locationId: id }))));
                }}
              />
            </div>
          )}
          <Toggle label="Csak a hibás sorok" checked={onlyBad} onChange={setOnlyBad} />
          <ul className="max-h-[60dvh] space-y-2 overflow-y-auto">
            {shown.slice(0, 200).map((r) => (
              <li
                key={r.line}
                className={cn(
                  'space-y-2 rounded-xl border border-line p-3',
                  r.errors.length > 0 && r.action !== 'skip' && 'border-danger',
                  r.action === 'skip' && 'opacity-60',
                )}
              >
                <div className="grid grid-cols-[1fr_5.5rem] gap-2">
                  <Input
                    aria-label={`${r.line}. sor: név`}
                    value={r.name}
                    onChange={(e) => update(r.line, { name: e.target.value })}
                  />
                  <Input
                    aria-label={`${r.line}. sor: darab`}
                    inputMode="numeric"
                    value={Number.isNaN(r.quantity) ? '' : r.quantity}
                    onChange={(e) =>
                      update(r.line, { quantity: e.target.value === '' ? NaN : Number(e.target.value) })
                    }
                  />
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <LocationField
                    label={r.locationText && !r.locationId ? `Hely (a fájlban: ${r.locationText})` : 'Hely'}
                    value={r.locationId}
                    onChange={(locationId) => update(r.line, { locationId })}
                  />
                  <Field label={r.duplicateOf ? 'Van már ilyen nevű tárgy' : 'Művelet'}>
                    {(a) => (
                      <Select
                        {...a}
                        value={r.action}
                        onChange={(e) => update(r.line, { action: e.target.value as ImportRow['action'] })}
                      >
                        <option value="create">Új tárgy</option>
                        {r.duplicateOf && <option value="increase">Meglévő növelése</option>}
                        <option value="skip">Kihagyás</option>
                      </Select>
                    )}
                  </Field>
                </div>
                {r.errors.length > 0 && r.action !== 'skip' && (
                  <p role="alert" className="text-sm text-danger">
                    {r.line}. sor: {r.errors.join(', ')}
                  </p>
                )}
              </li>
            ))}
          </ul>
          {shown.length > 200 && (
            <p className="text-sm text-muted">
              Az első 200 sor látszik. Javítás után a „Csak a hibás sorok” szűrővel léphetsz tovább.
            </p>
          )}
          <div className="flex gap-2">
            <Button onClick={() => setRows(null)}>Vissza</Button>
            <Button
              variant="primary"
              className="flex-1"
              disabled={!active.length || bad.length > 0}
              busy={busy}
              onClick={() => void go()}
            >
              {bad.length ? 'Előbb javítsd a hibás sorokat' : `${active.length} sor importálása`}
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}
