import { compareHu } from '@/domain/collate';
import { FileDown, Printer } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { Page } from '@/app/shell';
import { useGarage } from '@/data/hooks';
import { qrUrl } from '@/domain/qr';
import { fold } from '@/domain/search';
import { t } from '@/domain/texts';
import type { Location } from '@/domain/types';
import { cn, deviceSetting, download } from '@/lib/util';
import { Badge, Button, Card, Field, Input, QuantityInput, Segmented, Select, Toggle } from '@/ui/kit';
import {
  DEFAULT_DESIGN,
  isTooSmall,
  labelPng,
  labelsPdf,
  labelSvg,
  loadFonts,
  sheetCapacity,
  SIZES,
  type LabelData,
  type LabelDesign,
} from './label-render';

export const publicOrigin = import.meta.env.VITE_PUBLIC_ORIGIN || location.origin;
const saved = deviceSetting<LabelDesign>('label-design', DEFAULT_DESIGN);
const savedSheet = deviceSetting('label-sheet', { margin: 10, gap: 2, copies: 1 });

export function LabelsPage() {
  const { inv } = useGarage();
  const [params] = useSearchParams();
  const [picked, setPicked] = useState<Set<string>>(
    () => new Set(params.get('hely') ? [params.get('hely')!] : []),
  );
  const [design, setDesignState] = useState(saved.get);
  const [sheet, setSheetState] = useState(savedSheet.get);
  const [mode, setMode] = useState<'a4' | 'single'>('a4');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const setDesign = (p: Partial<LabelDesign>) => {
    const n = { ...design, ...p };
    setDesignState(n);
    saved.set(n);
  };
  const setSheet = (p: Partial<typeof sheet>) => {
    const n = { ...sheet, ...p };
    setSheetState(n);
    savedSheet.set(n);
  };
  const all = useMemo(
    () => inv.data.locations.filter((l) => l.kind !== 'virtual').sort((a, b) => compareHu(a.code, b.code)),
    [inv],
  );
  const racks = all.filter((l) => l.kind === 'rack');
  const shown = all.filter((l) => fold(`${l.code} ${l.name} ${inv.path(l.id)}`).includes(fold(q)));
  const data = (l: Location): LabelData => ({
    url: qrUrl(publicOrigin, l.id),
    code: l.code,
    name: l.kind === 'shelf' ? inv.path(l.id) : l.name,
    type: l.kind === 'container' && l.container_type ? t.containers[l.container_type] : t.locations[l.kind],
  });
  const labels = all.filter((l) => picked.has(l.id)).map(data);
  const sample = labels[0] ?? (all[0] ? data(all[0]) : null);
  const custom = !SIZES.some((s) => s.width === design.width && s.height === design.height);
  const cap = sheetCapacity(design, sheet);
  const per = cap.cols * cap.rows;
  const add = (ids: string[]) => setPicked(new Set([...picked, ...ids]));
  const toggle = (id: string) => {
    const n = new Set(picked);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setPicked(n);
  };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch {
      toast.error('A címke nem készült el. Ellenőrizd a méreteket.');
    } finally {
      setBusy(false);
    }
  };
  const pdf = () =>
    run(async () =>
      download(
        new Blob(
          [(await labelsPdf(labels, design, mode === 'a4' ? sheet : null, await loadFonts())) as BlobPart],
          { type: 'application/pdf' },
        ),
        'garage-pro-cimkek.pdf',
      ),
    );
  const small = sample && isTooSmall(design, sample);
  return (
    <Page
      title="QR-címkék"
      wide
      actions={
        <Button
          variant="primary"
          disabled={!labels.length || (mode === 'a4' && per < 1)}
          busy={busy}
          onClick={() => void pdf()}
        >
          <Printer aria-hidden />
          PDF ({labels.length * (mode === 'a4' ? sheet.copies : 1)})
        </Button>
      }
    >
      <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <Card className="space-y-3">
          <h2 className="font-bold">Mihez készüljön?</h2>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => add(all.map((l) => l.id))}>Teljes garázs</Button>
            <Button onClick={() => add(all.filter((l) => l.kind === 'container').map((l) => l.id))}>
              Minden doboz
            </Button>
            <Button variant="ghost" disabled={!picked.size} onClick={() => setPicked(new Set())}>
              Kijelölés törlése
            </Button>
          </div>
          <Field label="Egy teljes állvány">
            {(a) => (
              <Select
                {...a}
                value=""
                onChange={(e) => e.target.value && add([...inv.subtree(e.target.value)])}
              >
                <option value="">Válassz állványt</option>
                {racks.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Input
            type="search"
            aria-label="Hely keresése"
            placeholder="Szűrés"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <ul className="max-h-80 overflow-y-auto">
            {shown.map((l) => (
              <li key={l.id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-raised">
                  <input
                    type="checkbox"
                    className="size-5 accent-(--accent)"
                    checked={picked.has(l.id)}
                    onChange={() => toggle(l.id)}
                  />
                  <b className="w-16">{l.code}</b>
                  <span className="min-w-0 flex-1 truncate">{inv.path(l.id)}</span>
                </label>
              </li>
            ))}
          </ul>
        </Card>
        <div className="space-y-4">
          <Card className="space-y-3">
            <h2 className="font-bold">Előnézet</h2>
            {sample && (
              <div className="flex justify-center rounded-xl bg-[#d8dce2] p-6">
                <img
                  alt={`Címke előnézete: ${sample.code}`}
                  className="max-h-56 max-w-full shadow-lg"
                  style={{ width: `${design.width * 1.4}mm` }}
                  src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(labelSvg(design, sample))}`}
                />
              </div>
            )}
            {small && (
              <p role="alert" className="text-sm text-warn">
                Ekkora méretben a kód pontjai nagyon aprók, nehezen olvasható lehet. Válassz nagyobb címkét
                vagy kevesebb szöveget.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={!sample}
                onClick={() =>
                  sample && download(labelSvg(design, sample), `${sample.code}.svg`, 'image/svg+xml')
                }
              >
                <FileDown aria-hidden />
                SVG
              </Button>
              <Button
                disabled={!sample}
                busy={busy}
                onClick={() =>
                  sample &&
                  void run(async () => download(await labelPng(design, sample), `${sample.code}.png`))
                }
              >
                <FileDown aria-hidden />
                PNG
              </Button>
              <Badge>
                {design.width} × {design.height} mm
              </Badge>
            </div>
          </Card>
          <Card className="space-y-3">
            <h2 className="font-bold">Kinézet</h2>
            <div className="flex flex-wrap gap-2">
              {SIZES.map((s) => (
                <Button
                  key={s.id}
                  variant={s.width === design.width && s.height === design.height ? 'primary' : 'outline'}
                  onClick={() => setDesign({ width: s.width, height: s.height })}
                >
                  {s.width}×{s.height}
                </Button>
              ))}
            </div>
            <div className={cn('grid grid-cols-3 gap-2', custom && 'rounded-xl')}>
              <Field label="Szélesség (mm)">
                {(a) => (
                  <Input
                    {...a}
                    type="number"
                    min={20}
                    max={190}
                    value={design.width}
                    onChange={(e) =>
                      setDesign({ width: Math.min(190, Math.max(0, Math.round(Number(e.target.value)))) })
                    }
                  />
                )}
              </Field>
              <Field label="Magasság (mm)">
                {(a) => (
                  <Input
                    {...a}
                    type="number"
                    min={20}
                    max={270}
                    value={design.height}
                    onChange={(e) =>
                      setDesign({ height: Math.min(270, Math.max(0, Math.round(Number(e.target.value)))) })
                    }
                  />
                )}
              </Field>
              <Field label="Betű (pt)">
                {(a) => (
                  <Input
                    {...a}
                    type="number"
                    min={5}
                    max={24}
                    value={design.fontPt}
                    onChange={(e) => setDesign({ fontPt: Math.min(24, Math.max(4, Number(e.target.value))) })}
                  />
                )}
              </Field>
            </div>
            <Toggle
              label="Azonosító"
              checked={design.showCode}
              onChange={(showCode) => setDesign({ showCode })}
            />
            <Toggle label="Név" checked={design.showName} onChange={(showName) => setDesign({ showName })} />
            <Toggle
              label="Típus"
              checked={design.showType}
              onChange={(showType) => setDesign({ showType })}
            />
            <Toggle
              label="Garage Pro felirat"
              checked={design.showBrand}
              onChange={(showBrand) => setDesign({ showBrand })}
            />
          </Card>
          <Card className="space-y-3">
            <h2 className="font-bold">Nyomtatás</h2>
            <Segmented
              label="PDF típusa"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'a4', label: 'A4 ív' },
                { value: 'single', label: 'Címkénként egy oldal' },
              ]}
            />
            {mode === 'a4' && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Margó (mm)">
                    {(a) => (
                      <Input
                        {...a}
                        type="number"
                        min={0}
                        max={40}
                        value={sheet.margin}
                        onChange={(e) =>
                          setSheet({ margin: Math.min(40, Math.max(0, Number(e.target.value))) })
                        }
                      />
                    )}
                  </Field>
                  <Field label="Köz (mm)">
                    {(a) => (
                      <Input
                        {...a}
                        type="number"
                        min={0}
                        max={20}
                        value={sheet.gap}
                        onChange={(e) => setSheet({ gap: Math.min(20, Math.max(0, Number(e.target.value))) })}
                      />
                    )}
                  </Field>
                </div>
                <Field label="Példányszám">
                  {(a) => (
                    <QuantityInput
                      {...a}
                      label="Példányszám"
                      min={1}
                      max={20}
                      value={sheet.copies}
                      onChange={(copies) => setSheet({ copies })}
                    />
                  )}
                </Field>
                <p className="text-sm text-muted">
                  {per > 0
                    ? `${cap.cols} × ${cap.rows} címke fér egy lapra, összesen ${Math.max(1, Math.ceil((labels.length * sheet.copies) / per))} lap.`
                    : 'Ekkora címke nem fér a lapra ezzel a margóval.'}
                </p>
              </>
            )}
            <p className="rounded-xl bg-raised p-3 text-sm">
              Nyomtatáskor válaszd a <b>100%</b> vagy „Tényleges méret” beállítást. „Laphoz igazítás” mellett
              a címkék mérete eltér.
            </p>
          </Card>
        </div>
      </div>
    </Page>
  );
}
