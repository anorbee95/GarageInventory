import { Copy, Eye, Grid3x3, Plus, Redo2, RotateCw, Save, Trash2, Undo2 } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useBlocker, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Page } from '@/app/shell';
import { trackDirty } from '@/app/ui-state';
import { useCanEdit, useGarage, useRun } from '@/data/hooks';
import { errorText } from '@/domain/errors';
import { footprint, GRID_MM, overlaps, snap, validateLayout } from '@/domain/geometry';
import type { LayoutDraft, LayoutDraftObject } from '@/domain/operations';
import { duplicateObject, freeCode, newRack } from '@/domain/templates';
import { t } from '@/domain/texts';
import { newId } from '@/lib/util';
import { Badge, Button, Card, Field, Input, Loading, Select } from '@/ui/kit';
import { confirmDialog } from '@/ui/sheet';
import { ColorPicker } from './pickers';
import { Plan, useLayoutDraft } from './plan';

const Scene = lazy(() => import('./three/scene'));
const NO = { top: null, surface: null, container: null };

/** Vázlat + visszavonási verem. A közös alaprajz csak mentéskor változik. */
function useDraft(initial: LayoutDraft) {
  const [h, setH] = useState({ past: [] as LayoutDraft[], now: initial, next: [] as LayoutDraft[] });
  return {
    draft: h.now,
    set: (d: LayoutDraft, merge = false) =>
      setH((x) => ({ past: merge ? x.past : [...x.past.slice(-60), x.now], now: d, next: [] })),
    undo: () =>
      setH((x) =>
        x.past.length ? { past: x.past.slice(0, -1), now: x.past.at(-1)!, next: [x.now, ...x.next] } : x,
      ),
    redo: () =>
      setH((x) => (x.next.length ? { past: [...x.past, x.now], now: x.next[0]!, next: x.next.slice(1) } : x)),
    canUndo: h.past.length > 0,
    canRedo: h.next.length > 0,
  };
}
function Num({
  label,
  value,
  onChange,
  min = 0,
  max = 50_000,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
}) {
  const [text, setText] = useState<string | null>(null);
  // A felület cm-ben kér be, a modell egész mm.
  const commit = () => {
    if (text === null) return;
    const v = Math.round(Number(text.replace(',', '.')) * 10);
    if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v)));
    setText(null);
  };
  return (
    <Field label={`${label} (cm)`}>
      {(a) => (
        <Input
          {...a}
          inputMode="decimal"
          value={text ?? String(value / 10).replace('.', ',')}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && commit()}
        />
      )}
    </Field>
  );
}
export function EditorPage() {
  const canEdit = useCanEdit();
  if (!canEdit)
    return (
      <Page title="Garázs alaprajza">
        <Card>
          <p className="text-muted">Az alaprajzot csak tulajdonos vagy szerkesztő módosíthatja.</p>
        </Card>
      </Page>
    );
  return <Editor />;
}
function Editor() {
  const { garage, inv } = useGarage();
  const run = useRun();
  const navigate = useNavigate();
  const live = useLayoutDraft();
  const [base, setBase] = useState({ version: garage.layout_version, json: JSON.stringify(live) });
  const { draft, set, undo, redo, canUndo, canRedo } = useDraft(live);
  const [sel, setSel] = useState<string | null>(null);
  const [grid, setGrid] = useState(true);
  const [preview, setPreview] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; dx: number; dy: number; moved: boolean; start: LayoutDraft } | null>(
    null,
  );
  const dirty = JSON.stringify(draft) !== base.json;
  const saving = useRef(false);
  const [tracker] = useState(trackDirty);
  useEffect(() => tracker.set(dirty), [tracker, dirty]);
  useEffect(() => () => tracker.release(), [tracker]);
  const blocker = useBlocker(() => dirty && !saving.current);
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    void confirmDialog({
      title: 'Elveted az alaprajz módosításait?',
      text: 'A vázlat nincs elmentve.',
      confirm: 'Elvetés',
      danger: true,
    }).then((ok) => (ok ? blocker.proceed() : blocker.reset()));
  }, [blocker]);
  const problems = useMemo(() => validateLayout(draft), [draft]);
  const invalid = useMemo(() => new Set(problems.flatMap((p) => p.ids)), [problems]);
  const o = draft.objects.find((x) => x.id === sel);
  const { room } = draft;
  const patch = (id: string, p: Partial<LayoutDraftObject>, merge = false) =>
    set({ ...draft, objects: draft.objects.map((x) => (x.id === id ? { ...x, ...p } : x)) }, merge);
  const patchRoom = (p: Partial<LayoutDraft['room']>) => set({ ...draft, room: { ...room, ...p } });
  const codes = () => [
    ...inv.data.locations.map((l) => l.code),
    ...draft.objects.flatMap((x) => [x.code, ...x.shelves.map((s) => s.code)]),
  ];
  /** Az első szabad, átfedésmentes hely a rácson. */
  const place = (n: LayoutDraftObject): LayoutDraftObject => {
    const r = footprint(n);
    const solid = draft.objects.filter((x) => x.kind !== 'door').map(footprint);
    for (let y = 0; y + r.d <= room.length_mm; y += GRID_MM)
      for (let x = 0; x + r.w <= room.width_mm; x += GRID_MM)
        if (!solid.some((s) => overlaps(s, { ...r, x, y }))) return { ...n, x_mm: x, y_mm: y };
    toast('Nincs szabad hely, ezért átfedésben került be. Mozgasd el, vagy növeld a szobát.');
    return n;
  };
  const add = (kind: LayoutDraftObject['kind']) => {
    const common = { wall: null, x_mm: 0, y_mm: 0, rotation: 0 as const, shelves: [] };
    const n: LayoutDraftObject =
      kind === 'rack'
        ? newRack(newId, freeCode('A', codes()), 'Új állvány')
        : kind === 'door'
          ? {
              ...common,
              id: newId(),
              kind,
              code: '',
              name: 'Ajtó',
              wall: 'bottom',
              x_mm: Math.max(0, snap((room.width_mm - 800) / 2, GRID_MM)),
              width_mm: 800,
              depth_mm: 60,
              height_mm: 2000,
            }
          : {
              ...common,
              id: newId(),
              kind,
              name: t.layoutKinds[kind],
              ...{
                workbench: { code: freeCode('M', codes()), width_mm: 1200, depth_mm: 600, height_mm: 900 },
                cabinet: { code: freeCode('S', codes()), width_mm: 800, depth_mm: 500, height_mm: 1800 },
                floor: { code: freeCode('F', codes()), width_mm: 800, depth_mm: 800, height_mm: 0 },
              }[kind],
            };
    set({ ...draft, objects: [...draft.objects, kind === 'door' ? n : place(n)] });
    setSel(n.id);
  };
  const occupied = (ids: string[]) =>
    ids.some(
      (id) =>
        inv.location.has(id) &&
        (!inv.isEmpty(id) ||
          (inv.children.get(id) ?? []).some((c) => c.kind === 'container') ||
          inv.data.allocations.some((a) => !a.closed_at && a.location_id === id)),
    );
  const remove = () => {
    if (!o) return;
    if (occupied([o.id, ...o.shelves.map((s) => s.id)]))
      return void toast.error(`${o.name} nem üres, ezért nem törölhető. Előbb helyezd át a tartalmát.`);
    set({ ...draft, objects: draft.objects.filter((x) => x.id !== o.id) });
    setSel(null);
  };
  const point = (e: React.PointerEvent) => {
    const m = svg.current?.getScreenCTM()?.inverse();
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    return { x: p.x, y: p.y };
  };
  const nudge = (x: LayoutDraftObject, x_mm: number, y_mm: number): Partial<LayoutDraftObject> => {
    const g = grid ? GRID_MM : null;
    if (x.kind === 'door') {
      const side = x.wall === 'left' || x.wall === 'right';
      return side
        ? { y_mm: Math.max(0, Math.min(room.length_mm - x.width_mm, snap(y_mm, g))) }
        : { x_mm: Math.max(0, Math.min(room.width_mm - x.width_mm, snap(x_mm, g))) };
    }
    const r = footprint(x);
    return {
      x_mm: Math.max(0, Math.min(room.width_mm - r.w, snap(x_mm, g))),
      y_mm: Math.max(0, Math.min(room.length_mm - r.d, snap(y_mm, g))),
    };
  };
  const shelfCount = (n: number) => {
    if (!o) return;
    const s = [...o.shelves];
    if (n < s.length && occupied(s.slice(n).map((x) => x.id)))
      return void toast.error('A felső polcok nem üresek, ezért nem vehetők le.');
    while (s.length > n) s.pop();
    while (s.length < n) {
      const level = s.length + 1;
      s.push({
        id: newId(),
        level,
        height_mm: Math.min(o.height_mm, (s.at(-1)?.height_mm ?? -200) + 400),
        code: `${o.code}-P${level}`,
        name: `${level}. polc`,
      });
    }
    patch(o.id, { shelves: s });
  };
  const recode = (code: string) => {
    if (!o) return;
    // A polckódok követik az állvány kódját, ha nem egyediek. Az azonosító (és a QR) nem változik.
    patch(o.id, {
      code,
      shelves: o.shelves.map((s) =>
        s.code === `${o.code}-P${s.level}` ? { ...s, code: `${code}-P${s.level}` } : s,
      ),
    });
  };
  const save = async () => {
    if (problems.length) return void toast.error(errorText(problems[0]!.code));
    if (
      await run(
        { type: 'layout.save', payload: { ...draft, base_layout_version: base.version } },
        'Alaprajz mentve',
      )
    ) {
      saving.current = true;
      navigate('/');
    }
  };
  return (
    <Page
      title="Garázs alaprajza"
      wide
      actions={
        <>
          <Button size="icon" aria-label="Visszavonás" disabled={!canUndo} onClick={undo}>
            <Undo2 aria-hidden />
          </Button>
          <Button size="icon" aria-label="Mégis" disabled={!canRedo} onClick={redo}>
            <Redo2 aria-hidden />
          </Button>
          <Button variant="primary" disabled={!dirty || problems.length > 0} onClick={() => void save()}>
            <Save aria-hidden />
            Mentés
          </Button>
        </>
      }
    >
      {garage.layout_version !== base.version && dirty && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl bg-raised p-3 text-sm">
          <span className="flex-1">Közben másik eszközről is mentettek alaprajzot.</span>
          <Button
            onClick={() => {
              set(live);
              setBase({ version: garage.layout_version, json: JSON.stringify(live) });
            }}
          >
            Friss alaprajz betöltése
          </Button>
          <Button onClick={() => setBase({ ...base, version: garage.layout_version })}>
            A sajátom maradjon
          </Button>
        </div>
      )}
      {problems.length > 0 && (
        <p role="alert" className="rounded-xl bg-raised p-3 text-sm text-danger">
          {[...new Set(problems.map((p) => errorText(p.code)))].join(' ')}
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-[1fr_22rem] [&>*]:min-w-0">
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {(['rack', 'cabinet', 'workbench', 'floor', 'door'] as const).map((k) => (
              <Button key={k} variant="outline" onClick={() => add(k)}>
                <Plus className="size-4" aria-hidden />
                {t.layoutKinds[k]}
              </Button>
            ))}
            <Button
              aria-pressed={grid}
              variant={grid ? 'primary' : 'secondary'}
              onClick={() => setGrid(!grid)}
            >
              <Grid3x3 className="size-4" aria-hidden />5 cm rács
            </Button>
            <Button
              aria-pressed={preview}
              variant={preview ? 'primary' : 'secondary'}
              onClick={() => setPreview(!preview)}
            >
              <Eye className="size-4" aria-hidden />
              3D előnézet
            </Button>
          </div>
          <Card
            className="h-[58dvh] p-1"
            onPointerMove={(e) => {
              const d = drag.current;
              const x = d && draft.objects.find((q) => q.id === d.id);
              if (!d || !x) return;
              const p = point(e);
              const n = nudge(x, p.x - d.dx, p.y - d.dy);
              if (Object.entries(n).every(([k, v]) => x[k as 'x_mm'] === v)) return;
              patch(d.id, n, d.moved);
              d.moved = true;
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
          >
            <Plan
              draft={draft}
              selectedId={sel}
              invalid={invalid}
              grid={grid}
              svgRef={svg}
              className="touch-none"
              onSelect={(x) => setSel(x.id)}
              onObjectPointerDown={(x, e) => {
                const p = point(e);
                setSel(x.id);
                drag.current = { id: x.id, dx: p.x - x.x_mm, dy: p.y - x.y_mm, moved: false, start: draft };
              }}
            />
          </Card>
          {preview && (
            <Card className="relative h-[46dvh] overflow-hidden p-0">
              <Suspense fallback={<Loading />}>
                <Scene
                  draft={draft}
                  inv={inv}
                  focus={NO}
                  onFocus={(f) => f.top && setSel(f.top)}
                  mode="iso"
                  resetKey={0}
                  quality="medium"
                />
              </Suspense>
            </Card>
          )}
        </div>
        <div className="space-y-4">
          {o ? (
            <Card className="space-y-3">
              <div className="flex items-center gap-2">
                <h2 className="flex-1 font-bold">{t.layoutKinds[o.kind]}</h2>
                {o.kind !== 'door' && <Badge>{o.code}</Badge>}
              </div>
              <Field label="Név">
                {(a) => (
                  <Input
                    {...a}
                    maxLength={80}
                    value={o.name}
                    onChange={(e) => patch(o.id, { name: e.target.value }, true)}
                  />
                )}
              </Field>
              {o.kind !== 'door' && (
                <Field label="Azonosító" hint="A nyomtatott QR-kód átnevezés után is működik.">
                  {(a) => (
                    <Input {...a} maxLength={16} value={o.code} onChange={(e) => recode(e.target.value)} />
                  )}
                </Field>
              )}
              {o.kind === 'door' && (
                <Field label="Melyik falon">
                  {(a) => (
                    <Select
                      {...a}
                      value={o.wall ?? 'left'}
                      onChange={(e) => patch(o.id, { wall: e.target.value as 'left', x_mm: 0, y_mm: 0 })}
                    >
                      <option value="left">Bal</option>
                      <option value="right">Jobb</option>
                      <option value="top">Hátsó</option>
                      <option value="bottom">Első</option>
                    </Select>
                  )}
                </Field>
              )}
              <div className="grid grid-cols-2 gap-2">
                <Num
                  key={`${o.id}w`}
                  label="Szélesség"
                  min={50}
                  max={20000}
                  value={o.width_mm}
                  onChange={(width_mm) => patch(o.id, { width_mm })}
                />
                {o.kind !== 'door' && (
                  <Num
                    key={`${o.id}d`}
                    label="Mélység"
                    min={10}
                    max={20000}
                    value={o.depth_mm}
                    onChange={(depth_mm) => patch(o.id, { depth_mm })}
                  />
                )}
                {o.kind !== 'floor' && (
                  <Num
                    key={`${o.id}h`}
                    label="Magasság"
                    max={10000}
                    value={o.height_mm}
                    onChange={(height_mm) => patch(o.id, { height_mm })}
                  />
                )}
                {!(o.kind === 'door' && (o.wall === 'left' || o.wall === 'right')) && (
                  <Num
                    key={`${o.id}x`}
                    label="Balról"
                    value={o.x_mm}
                    onChange={(x_mm) => patch(o.id, { x_mm })}
                  />
                )}
                {!(o.kind === 'door' && (o.wall === 'top' || o.wall === 'bottom')) && (
                  <Num
                    key={`${o.id}y`}
                    label="Fentről"
                    value={o.y_mm}
                    onChange={(y_mm) => patch(o.id, { y_mm })}
                  />
                )}
              </div>
              {o.kind === 'rack' && (
                <>
                  <Field label="Polcok száma">
                    {(a) => (
                      <Select
                        {...a}
                        value={o.shelves.length}
                        onChange={(e) => shelfCount(Number(e.target.value))}
                      >
                        {Array.from({ length: 20 }, (_, i) => (
                          <option key={i} value={i + 1}>
                            {i + 1}
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>
                  <details>
                    <summary className="min-h-11 cursor-pointer py-2 font-medium">
                      Polcok neve és magassága
                    </summary>
                    <div className="space-y-2">
                      {[...o.shelves].reverse().map((s) => {
                        const upd = (p: Partial<typeof s>, merge = false) =>
                          patch(
                            o.id,
                            { shelves: o.shelves.map((x) => (x.id === s.id ? { ...x, ...p } : x)) },
                            merge,
                          );
                        return (
                          <div key={s.id} className="grid grid-cols-[1fr_7rem] items-end gap-2">
                            <Field label={`${s.level}. szint · ${s.code}`}>
                              {(a) => (
                                <Input
                                  {...a}
                                  maxLength={80}
                                  value={s.name}
                                  onChange={(e) => upd({ name: e.target.value }, true)}
                                />
                              )}
                            </Field>
                            <Num
                              label="Magasság"
                              max={o.height_mm}
                              value={s.height_mm}
                              onChange={(height_mm) => upd({ height_mm })}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </details>
                </>
              )}
              <div className="flex flex-wrap gap-2">
                {o.kind !== 'door' && (
                  <Button onClick={() => patch(o.id, { rotation: ((o.rotation + 90) % 360) as 0 })}>
                    <RotateCw aria-hidden />
                    Forgatás
                  </Button>
                )}
                {o.kind !== 'door' && (
                  <Button
                    onClick={() => {
                      const n = place(
                        duplicateObject(o, newId, freeCode(o.code.replace(/\d+$/, '') || 'A', codes())),
                      );
                      set({ ...draft, objects: [...draft.objects, n] });
                      setSel(n.id);
                    }}
                  >
                    <Copy aria-hidden />
                    Üres másolat
                  </Button>
                )}
                <Button onClick={remove}>
                  <Trash2 className="text-danger" aria-hidden />
                  Törlés
                </Button>
              </div>
            </Card>
          ) : (
            <Card>
              <p className="text-muted">Koppints egy objektumra a szerkesztéséhez, vagy húzd arrébb.</p>
            </Card>
          )}
          <Card className="space-y-3">
            <h2 className="font-bold">Szoba</h2>
            <Field label="Garázs neve">
              {(a) => (
                <Input
                  {...a}
                  maxLength={80}
                  value={room.name}
                  onChange={(e) => set({ ...draft, room: { ...room, name: e.target.value } }, true)}
                />
              )}
            </Field>
            <div className="grid grid-cols-3 gap-2">
              <Num
                label="Szélesség"
                min={1000}
                value={room.width_mm}
                onChange={(width_mm) => patchRoom({ width_mm })}
              />
              <Num
                label="Hosszúság"
                min={1000}
                value={room.length_mm}
                onChange={(length_mm) => patchRoom({ length_mm })}
              />
              <Num
                label="Magasság"
                min={1500}
                max={10000}
                value={room.height_mm}
                onChange={(height_mm) => patchRoom({ height_mm })}
              />
            </div>
            <Field label="Padló">
              {(a) => (
                <Select
                  {...a}
                  value={room.floor_material}
                  onChange={(e) => patchRoom({ floor_material: e.target.value as 'concrete' })}
                >
                  {Object.entries(t.floors).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <ColorPicker
              label="Fal színe"
              value={room.wall_color}
              onChange={(wall_color) => patchRoom({ wall_color })}
              clearable={() => patchRoom({ wall_color: '#2A323D' })}
            />
            <p className="text-sm text-muted">
              Az alapsablon ajtómérete, állványköze és állványmagassága becsült érték. Mérd le, és írd át.
            </p>
          </Card>
        </div>
      </div>
    </Page>
  );
}
