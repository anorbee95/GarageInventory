import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, Box, PackagePlus, TriangleAlert, TrendingUp } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { closeDialog, openDialog, trackDirty, useUi, type Dialog } from '@/app/ui-state';
import { useGarage, usePrefs, useQuery, useRun } from '@/data/hooks';
import { suggestFor } from '@/domain/insights';
import type { OpPayload, SimpleOp } from '@/domain/operations';
import { nextCode } from '@/domain/reducer';
import { t } from '@/domain/texts';
import type { AllocationKind, Item } from '@/domain/types';
import { fmtNum, newId, today } from '@/lib/util';
import { ItemIcon } from '@/ui/icons';
import { Badge, Button, Field, Input, QuantityInput, Row, Segmented, Select, Textarea } from '@/ui/kit';
import { Sheet } from '@/ui/sheet';
import { CategorySelect, ColorPicker, IconPicker, LocationField, TagPicker } from './pickers';
import { MODEL_NAMES } from './three/models';

export function DialogHost() {
  const d = useUi((s) => s.dialog);
  if (!d) return null;
  switch (d.kind) {
    case 'plus':
      return <PlusMenu />;
    case 'item':
      return <ItemDialog key={d.edit?.id ?? d.copy?.id ?? 'new'} d={d} />;
    case 'container':
      return <ContainerDialog key={d.editId ?? d.copyId ?? 'new'} d={d} />;
    case 'stock':
      return <StockDialog d={d} />;
    case 'move':
      return <MoveDialog d={d} />;
    case 'moveContainer':
      return <MoveContainerDialog id={d.id} />;
    case 'allocate':
      return <AllocateDialog d={d} />;
    case 'return':
      return <ReturnDialog id={d.allocationId} />;
  }
}
type Of<K extends Dialog['kind']> = Extract<Dialog, { kind: K }>;

function PlusMenu() {
  return (
    <Sheet open onClose={closeDialog} title="Hozzáadás" snap="half">
      <div className="space-y-1">
        <Row
          icon={<PackagePlus className="size-7 text-accent-ink" aria-hidden />}
          title="Új tárgy"
          sub="Név és hely elég hozzá"
          onClick={() => openDialog({ kind: 'item' })}
        />
        <Row
          icon={<Box className="size-7 text-accent-ink" aria-hidden />}
          title="Új doboz"
          sub="Automatikus azonosítóval"
          onClick={() => openDialog({ kind: 'container' })}
        />
        <Row
          icon={<TrendingUp className="size-7 text-accent-ink" aria-hidden />}
          title="Készlet növelése"
          sub="Meglévő tárgyból érkezett több"
          onClick={() => openDialog({ kind: 'stock' })}
        />
      </div>
    </Sheet>
  );
}
function useDirtyTracking(dirty: boolean) {
  const [k] = useState(trackDirty);
  useEffect(() => k.set(dirty), [k, dirty]);
  useEffect(() => () => k.release(), [k]);
}

/* ── Tárgy ───────────────────────────────────────────── */
const itemForm = z.object({
  name: z.string().trim().min(1, 'Add meg a tárgy nevét').max(120, 'Legfeljebb 120 karakter'),
  quantity: z.number().int().min(0).max(1_000_000),
  location_id: z.string().min(1, 'Válassz helyet'),
  category_id: z.string().nullable(),
  note: z.string().max(4000, 'Legfeljebb 4000 karakter'),
  purchase_date: z.string(),
  condition: z.string(),
  icon_override: z.string().nullable(),
  color_override: z.string().nullable(),
  model_override: z.string(),
  size_hint: z.enum(['S', 'M', 'L']),
  tag_ids: z.array(z.string()),
  custom: z.record(z.string(), z.string().max(500, 'Legfeljebb 500 karakter')),
});
type ItemForm = z.infer<typeof itemForm>;
const toFields = (f: ItemForm) => ({
  name: f.name.trim(),
  category_id: f.category_id,
  note: f.note,
  purchase_date: f.purchase_date || null,
  condition: (f.condition || null) as Item['condition'],
  icon_override: f.icon_override,
  color_override: f.color_override,
  model_override: f.model_override || null,
  size_hint: f.size_hint,
  custom: Object.fromEntries(Object.entries(f.custom).filter(([, v]) => v.trim())),
});

function ItemDialog({ d }: { d: Of<'item'> }) {
  const { inv, search } = useGarage();
  const { prefs, setPrefs } = usePrefs();
  const run = useRun();
  const src = d.edit ?? d.copy;
  const [more, setMore] = useState(Boolean(src));
  const defaults: ItemForm = {
    name: d.copy ? `${d.copy.name} másolat`.slice(0, 120) : (src?.name ?? ''),
    quantity: d.quantity ?? 1,
    location_id:
      d.locationId ??
      (d.copy
        ? (inv.stockByItem.get(d.copy.id)?.[0]?.location_id ?? '')
        : d.edit
          ? 'x'
          : inv.location.has(prefs.last_location_id ?? '')
            ? prefs.last_location_id!
            : ''),
    category_id: src?.category_id ?? null,
    note: src?.note ?? '',
    purchase_date: src?.purchase_date ?? '',
    condition: src?.condition ?? '',
    icon_override: src?.icon_override ?? null,
    color_override: src?.color_override ?? null,
    model_override: src?.model_override ?? '',
    size_hint: src?.size_hint ?? 'M',
    tag_ids: src?.tag_ids ?? [],
    custom: src?.custom ?? {},
  };
  const f = useForm<ItemForm>({ resolver: zodResolver(itemForm), defaultValues: defaults });
  const {
    register,
    control,
    watch,
    setValue,
    formState: { errors, isDirty, isSubmitting },
  } = f;
  useDirtyTracking(isDirty);
  const [name, category] = [watch('name'), watch('category_id')];
  const similar = useMemo(() => (d.edit ? [] : search.similar(name)), [search, name, d.edit]);
  const hints = useMemo(
    () => (prefs.suggestions === false || name.trim().length < 3 ? null : suggestFor(inv, name, category)),
    [inv, name, category, prefs.suggestions],
  );
  const names = useMemo(
    () => (d.edit || !isDirty ? [] : search.suggest(name).filter((x) => x !== name)),
    [search, name, d.edit, isDirty],
  );
  const fields = inv.data.fields
    .filter(
      (x) =>
        !x.category_id ||
        x.category_id === category ||
        x.category_id === inv.category.get(category ?? '')?.parent_id,
    )
    .sort((a, b) => a.position - b.position);

  const save = (next: boolean) =>
    f.handleSubmit(async (v) => {
      const allowed = new Set(fields.map((x) => x.id));
      const values = toFields({
        ...v,
        custom: Object.fromEntries(
          Object.entries(v.custom).filter(([k]) => allowed.has(k) || !inv.field.has(k)),
        ),
      });
      if (d.edit) {
        const old = d.edit as unknown as Record<string, unknown>;
        const changed = Object.entries(values).filter(
          ([k, x]) => JSON.stringify(x) !== JSON.stringify(old[k]),
        );
        const [add, remove] = [
          v.tag_ids.filter((x) => !d.edit!.tag_ids.includes(x)),
          d.edit.tag_ids.filter((x) => !v.tag_ids.includes(x)),
        ];
        const ops: SimpleOp[] = [];
        if (changed.length)
          ops.push({
            type: 'item.update',
            payload: {
              id: d.edit.id,
              base: Object.fromEntries(changed.map(([k]) => [k, old[k]])),
              patch: Object.fromEntries(changed),
            },
          });
        if (add.length || remove.length)
          ops.push({ type: 'item.tags', payload: { id: d.edit.id, add, remove } });
        // Külön műveletek, hogy egy mezőütközés ne tartsa vissza a címkék mentését.
        for (const op of ops) if (!(await run(op, op === ops.at(-1) ? 'Mentve' : undefined))) return;
        closeDialog();
        return;
      }
      const id = newId();
      const create: SimpleOp = {
        type: 'item.create',
        payload: {
          ...values,
          id,
          tag_ids: v.tag_ids,
          stock: [{ location_id: v.location_id, quantity: v.quantity }],
        },
      };
      const line = d.stocktakeId ? newId() : null;
      const ok = await run(
        d.stocktakeId && line
          ? {
              type: 'batch',
              payload: {
                label: 'Leltárban talált tárgy',
                ops: [
                  {
                    ...create,
                    payload: { ...create.payload, stock: [{ location_id: v.location_id, quantity: 0 }] },
                  } as SimpleOp,
                  {
                    type: 'stocktake.line',
                    payload: {
                      id: line,
                      stocktake_id: d.stocktakeId,
                      item_id: id,
                      location_id: v.location_id,
                      expected: 0,
                      counted: v.quantity,
                    },
                  },
                ],
              },
            }
          : create,
        `${values.name} elmentve`,
      );
      if (!ok) return;
      void setPrefs({
        last_location_id: v.location_id,
        ...(v.category_id ? { last_category_id: v.category_id } : {}),
      });
      if (next) {
        f.reset({
          ...defaults,
          name: '',
          note: '',
          quantity: 1,
          custom: {},
          location_id: v.location_id,
          category_id: v.category_id,
        });
        setTimeout(() => f.setFocus('name'), 50);
      } else closeDialog();
    });
  return (
    <Sheet
      open
      onClose={closeDialog}
      dirty={isDirty}
      title={d.edit ? 'Tárgy szerkesztése' : d.copy ? 'Tárgy másolása' : 'Új tárgy'}
      footer={
        <div className="flex gap-3">
          {!d.edit && !d.stocktakeId && (
            <Button block onClick={() => void save(true)()} busy={isSubmitting}>
              Mentés és következő
            </Button>
          )}
          <Button block variant="primary" onClick={() => void save(false)()} busy={isSubmitting}>
            Mentés
          </Button>
        </div>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          void save(false)(e);
        }}
      >
        <Field label="Név" error={errors.name?.message}>
          {(a) => (
            <Input
              {...a}
              {...register('name')}
              autoFocus={!d.edit}
              autoComplete="off"
              enterKeyHint="done"
              maxLength={120}
            />
          )}
        </Field>
        {names.length > 0 && (
          <div className="flex flex-wrap gap-2" aria-label="Névjavaslatok">
            {names.map((x) => (
              <Button key={x} variant="outline" onClick={() => setValue('name', x, { shouldDirty: true })}>
                {x}
              </Button>
            ))}
          </div>
        )}
        {similar.length > 0 && (
          <div role="status" className="space-y-2 rounded-xl border border-line bg-raised p-3 text-sm">
            <p className="flex items-center gap-2 font-semibold text-warn">
              <TriangleAlert className="size-4" aria-hidden />
              Van már hasonló nevű tárgy
            </p>
            {similar.map((i) => (
              <button
                key={i.id}
                type="button"
                className="flex min-h-11 w-full items-center justify-between gap-2 text-left"
                onClick={() =>
                  openDialog({
                    kind: 'stock',
                    itemId: i.id,
                    ...(d.locationId ? { locationId: d.locationId } : {}),
                  })
                }
              >
                <span className="truncate">{i.name}</span>
                <Badge tone="accent">Készlet növelése</Badge>
              </button>
            ))}
          </div>
        )}
        {!d.edit && (
          <>
            <Controller
              control={control}
              name="location_id"
              render={({ field }) => (
                <LocationField
                  label="Hely"
                  value={field.value}
                  onChange={(x) => setValue('location_id', x, { shouldDirty: true, shouldValidate: true })}
                  error={errors.location_id?.message}
                  suggested={hints?.locations ?? []}
                />
              )}
            />
            <Controller
              control={control}
              name="quantity"
              render={({ field }) => (
                <Field label={d.stocktakeId ? 'Talált darabszám' : 'Darab'} error={errors.quantity?.message}>
                  {(a) => (
                    <QuantityInput {...a} label="Darab" value={field.value} onChange={field.onChange} />
                  )}
                </Field>
              )}
            />
          </>
        )}
        <Controller
          control={control}
          name="category_id"
          render={({ field }) => (
            <Field label="Kategória">
              {(a) => <CategorySelect id={a.id} value={field.value} onChange={field.onChange} />}
            </Field>
          )}
        />
        {hints && hints.categories.length > 0 && !category && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted">Javaslat:</span>
            {hints.categories.map((id) => (
              <Button
                key={id}
                variant="outline"
                onClick={() => setValue('category_id', id, { shouldDirty: true })}
              >
                {inv.categoryName(id)}
              </Button>
            ))}
          </div>
        )}
        {!more && (
          <Button block variant="ghost" onClick={() => setMore(true)}>
            További adatok
          </Button>
        )}
        {more && (
          <>
            <Controller
              control={control}
              name="tag_ids"
              render={({ field }) => (
                <TagPicker value={field.value} onChange={field.onChange} suggested={hints?.tags ?? []} />
              )}
            />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Állapot">
                {(a) => (
                  <Select {...a} {...register('condition')}>
                    <option value="">Nincs megadva</option>
                    {Object.entries(t.conditions).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Vásárlás dátuma">
                {(a) => <Input {...a} type="date" {...register('purchase_date')} />}
              </Field>
            </div>
            {fields.map((x) => (
              <Field key={x.id} label={x.name} error={errors.custom?.[x.id]?.message}>
                {(a) => <Input {...a} maxLength={500} {...register(`custom.${x.id}`)} />}
              </Field>
            ))}
            <Field label="Megjegyzés" error={errors.note?.message}>
              {(a) => <Textarea {...a} {...register('note')} />}
            </Field>
            <Controller
              control={control}
              name="icon_override"
              render={({ field }) => (
                <IconPicker
                  label="Ikon"
                  value={field.value ?? inv.category.get(category ?? '')?.icon ?? 'package'}
                  color={watch('color_override') ?? inv.category.get(category ?? '')?.color ?? '#8D98A8'}
                  onChange={field.onChange}
                  onClear={() => field.onChange(null)}
                />
              )}
            />
            <Controller
              control={control}
              name="color_override"
              render={({ field }) => (
                <ColorPicker
                  label="Szín"
                  value={field.value}
                  onChange={field.onChange}
                  clearable={() => field.onChange(null)}
                />
              )}
            />
            <div className="grid grid-cols-2 gap-3">
              <Field label="3D modell">
                {(a) => (
                  <Select {...a} {...register('model_override')}>
                    <option value="">Kategória szerint</option>
                    {Object.entries(MODEL_NAMES).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Méret a 3D nézetben">
                {(a) => (
                  <Select {...a} {...register('size_hint')}>
                    {Object.entries(t.sizes).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </div>
          </>
        )}
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}

/* ── Doboz ───────────────────────────────────────────── */
const containerForm = z.object({
  name: z.string().trim().min(1, 'Add meg a doboz nevét').max(80),
  code: z.string().trim().min(1, 'Add meg az azonosítót').max(24),
  parent_id: z.string().min(1, 'Válassz helyet'),
  container_type: z.enum(['plastic', 'cardboard', 'toolbox', 'organizer', 'other']),
  color: z.string(),
  icon: z.string(),
  note: z.string().max(2000),
});
function ContainerDialog({ d }: { d: Of<'container'> }) {
  const { inv } = useGarage();
  const run = useRun();
  const src = inv.location.get(d.editId ?? d.copyId ?? '');
  const [auto] = useState(() => nextCode(inv.data.locations.map((l) => l.code)));
  const editing = Boolean(d.editId && src);
  const f = useForm({
    resolver: zodResolver(containerForm),
    defaultValues: {
      name: src ? (editing ? src.name : `${src.name} másolat`.slice(0, 80)) : '',
      code: editing ? src!.code : auto,
      parent_id: d.parentId ?? src?.parent_id ?? '',
      container_type: src?.container_type ?? ('plastic' as const),
      color: src?.color ?? '#F59E0B',
      icon: src?.icon ?? 'package',
      note: src?.note ?? '',
    },
  });
  const {
    register,
    control,
    watch,
    formState: { errors, isDirty, isSubmitting },
  } = f;
  useDirtyTracking(isDirty);
  const deep = useMemo(
    () =>
      new Set(
        inv.data.locations
          .filter(
            (l) =>
              l.kind === 'container' && inv.ancestors(l.id).filter((x) => x.kind === 'container').length >= 2,
          )
          .map((l) => l.id),
      ),
    [inv],
  );
  const save = f.handleSubmit(async (v) => {
    const { parent_id, ...rest } = v;
    const taken = inv.data.locations.some(
      (l) => l.id !== d.editId && l.code.toLowerCase() === v.code.trim().toLowerCase(),
    );
    if (taken) return f.setError('code', { message: t.errors.code_taken });
    if (editing) {
      const old = src as unknown as Record<string, unknown>;
      const changed = Object.entries(rest).filter(([k, x]) => x !== old[k]);
      if (
        changed.length &&
        !(await run(
          {
            type: 'container.update',
            payload: {
              id: src!.id,
              base: Object.fromEntries(changed.map(([k]) => [k, old[k]])),
              patch: Object.fromEntries(changed),
            },
          },
          'Doboz mentve',
        ))
      )
        return;
    } else if (
      !(await run(
        {
          type: 'container.create',
          payload: { ...rest, id: newId(), parent_id, auto_code: v.code === auto },
        },
        `${v.name} létrehozva`,
      ))
    )
      return;
    closeDialog();
  });
  return (
    <Sheet
      open
      onClose={closeDialog}
      dirty={isDirty}
      title={editing ? 'Doboz szerkesztése' : d.copyId ? 'Üres doboz másolása' : 'Új doboz'}
      footer={
        <Button block variant="primary" busy={isSubmitting} onClick={() => void save()}>
          Mentés
        </Button>
      }
    >
      <form className="space-y-4" onSubmit={(e) => void save(e)}>
        {d.copyId && <p className="text-sm text-muted">A másolat üres lesz, a tartalmat nem viszi át.</p>}
        <Field label="Név" error={errors.name?.message}>
          {(a) => <Input {...a} {...register('name')} autoComplete="off" autoFocus={!editing} />}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Azonosító" error={errors.code?.message}>
            {(a) => <Input {...a} {...register('code')} autoCapitalize="characters" autoComplete="off" />}
          </Field>
          <Field label="Típus">
            {(a) => (
              <Select {...a} {...register('container_type')}>
                {Object.entries(t.containers).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        {!editing && (
          <Controller
            control={control}
            name="parent_id"
            render={({ field }) => (
              <LocationField
                label="Hol van?"
                value={field.value}
                onChange={field.onChange}
                error={errors.parent_id?.message}
                exclude={deep}
              />
            )}
          />
        )}
        <Controller
          control={control}
          name="color"
          render={({ field }) => <ColorPicker label="Szín" value={field.value} onChange={field.onChange} />}
        />
        <Controller
          control={control}
          name="icon"
          render={({ field }) => (
            <IconPicker label="Ikon" value={field.value} color={watch('color')} onChange={field.onChange} />
          )}
        />
        <Field label="Megjegyzés">{(a) => <Textarea {...a} {...register('note')} />}</Field>
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}

/* ── Készlet ─────────────────────────────────────────── */
export function ItemSelect({ onPick, locationId }: { onPick: (i: Item) => void; locationId?: string }) {
  const { search, inv } = useGarage();
  const [q, setQ] = useState('');
  const list = search.search(q, { includeZero: true, ...(locationId ? { locationId } : {}) }).slice(0, 40);
  return (
    <div>
      <Input
        type="search"
        autoFocus
        aria-label="Tárgy keresése"
        placeholder="Melyik tárgy?"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <ul className="mt-2">
        {list.map((i) => (
          <li key={i.id}>
            <Row
              icon={<ItemIcon name={inv.icon(i)} color={inv.color(i)} />}
              title={i.name}
              sub={inv.categoryName(i.category_id)}
              right={<Badge>{fmtNum(inv.available(i.id))} db</Badge>}
              onClick={() => onPick(i)}
            />
          </li>
        ))}
      </ul>
      {!list.length && <p className="py-8 text-center text-muted">Nincs találat.</p>}
    </div>
  );
}
function StockPick({
  itemId,
  value,
  onChange,
  label,
}: {
  itemId: string;
  value: string;
  onChange: (id: string) => void;
  label: string;
}) {
  const { inv } = useGarage();
  const rows = (inv.stockByItem.get(itemId) ?? []).filter((s) => s.quantity > 0);
  return (
    <Field label={label}>
      {(a) => (
        <Select {...a} value={value} onChange={(e) => onChange(e.target.value)}>
          {rows.map((s) => (
            <option key={s.location_id} value={s.location_id}>
              {inv.path(s.location_id)} ({s.quantity} db)
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}
function StockDialog({ d }: { d: Of<'stock'> }) {
  const { inv } = useGarage();
  const { prefs } = usePrefs();
  const run = useRun();
  const [itemId, setItem] = useState(d.itemId);
  const [mode, setMode] = useState(d.mode ?? 'adjust');
  const [loc, setLoc] = useState(d.locationId ?? '');
  const [dir, setDir] = useState<'in' | 'out'>('in');
  const [qty, setQty] = useState(1);
  const [reason, setReason] = useState('');
  const item = inv.item.get(itemId ?? '');
  const rows = inv.stockByItem.get(itemId ?? '') ?? [];
  const place = loc || rows[0]?.location_id || prefs.last_location_id || inv.virtual?.id || '';
  const now = rows.find((s) => s.location_id === place)?.quantity ?? 0;
  const [seen] = useState(now);
  const switchMode = (m: 'adjust' | 'correct') => {
    setMode(m);
    setQty(m === 'correct' ? now : 1);
  };
  const save = async () => {
    if (!item) return;
    const ok =
      mode === 'correct'
        ? await run(
            {
              type: 'stock.correct',
              payload: {
                item_id: item.id,
                location_id: place,
                expected: now,
                quantity: qty,
                reason: reason.trim() || null,
              },
            },
            `${item.name}: ${qty} db`,
          )
        : await run(
            {
              type: 'stock.adjust',
              payload: { item_id: item.id, location_id: place, delta: dir === 'in' ? qty : -qty },
            },
            `${item.name}: ${dir === 'in' ? '+' : '−'}${qty} db`,
          );
    if (ok) closeDialog();
  };
  const bad = mode === 'adjust' && (qty < 1 || (dir === 'out' && qty > now));
  return (
    <Sheet
      open
      onClose={closeDialog}
      title={item ? item.name : 'Készlet növelése'}
      snap={item ? 'half' : 'full'}
      footer={
        item && (
          <Button
            block
            variant="primary"
            size="lg"
            disabled={bad || (mode === 'correct' && qty === now)}
            onClick={() => void save()}
          >
            {mode === 'correct'
              ? 'Korrekció mentése'
              : dir === 'in'
                ? `Hozzáadás: ${qty} db`
                : `Kivétel: ${qty} db`}
          </Button>
        )
      }
    >
      {!item ? (
        <ItemSelect onPick={(i) => setItem(i.id)} />
      ) : (
        <div className="space-y-4">
          <Segmented
            label="Művelet"
            value={mode}
            onChange={switchMode}
            options={[
              { value: 'adjust', label: 'Be / ki' },
              { value: 'correct', label: 'Korrekció' },
            ]}
          />
          <LocationField label="Hely" value={place} onChange={setLoc} />
          <p className="text-muted">
            Itt most <b className="text-fg">{fmtNum(now)} db</b> van.
            {seen !== now && ' A készlet közben megváltozott.'}
          </p>
          {mode === 'adjust' ? (
            <>
              <Segmented
                label="Irány"
                value={dir}
                onChange={setDir}
                options={[
                  { value: 'in', label: 'Betétel' },
                  { value: 'out', label: 'Kivétel' },
                ]}
              />
              <div className="grid grid-cols-3 gap-2">
                {[1, 5, 10].map((n) => (
                  <Button key={n} variant={qty === n ? 'primary' : 'outline'} onClick={() => setQty(n)}>
                    {dir === 'in' ? '+' : '−'}
                    {n}
                  </Button>
                ))}
              </div>
              <Field
                label="Darab"
                error={dir === 'out' && qty > now ? t.errors.insufficient_stock : undefined}
              >
                {(a) => <QuantityInput {...a} label="Darab" min={1} value={qty} onChange={setQty} />}
              </Field>
            </>
          ) : (
            <>
              <Field
                label="Tényleges darabszám"
                hint="A megszámolt mennyiség. A különbség bekerül az előzménybe."
              >
                {(a) => <QuantityInput {...a} label="Tényleges darabszám" value={qty} onChange={setQty} />}
              </Field>
              <Field label="Ok (nem kötelező)">
                {(a) => (
                  <Input {...a} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
                )}
              </Field>
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}

/* ── Mozgatás ────────────────────────────────────────── */
function MoveDialog({ d }: { d: Of<'move'> }) {
  const { inv } = useGarage();
  const run = useRun();
  const [itemId, setItem] = useState(d.itemId);
  const rows = (inv.stockByItem.get(itemId ?? '') ?? []).filter((s) => s.quantity > 0);
  const [from, setFrom] = useState(d.from ?? '');
  const src = rows.find((s) => s.location_id === from) ?? rows[0];
  const [to, setTo] = useState<string | null>(d.to ?? null);
  const [qty, setQty] = useState<number | null>(null);
  const item = inv.item.get(itemId ?? '');
  const max = src?.quantity ?? 0;
  const n = Math.min(qty ?? max, max);
  const target = to ? rows.find((s) => s.location_id === to) : undefined;
  const save = async () => {
    if (
      item &&
      src &&
      to &&
      (await run(
        { type: 'stock.move', payload: { item_id: item.id, from: src.location_id, to, quantity: n } },
        `${n} db áthelyezve`,
      ))
    )
      closeDialog();
  };
  return (
    <Sheet
      open
      onClose={closeDialog}
      title={item ? `Mozgatás: ${item.name}` : 'Mit mozgatsz?'}
      footer={
        item && (
          <Button
            block
            variant="primary"
            size="lg"
            disabled={!src || !to || to === src.location_id || n < 1}
            onClick={() => void save()}
          >
            {n} db áthelyezése
          </Button>
        )
      }
    >
      {!item ? (
        <ItemSelect onPick={(i) => setItem(i.id)} {...(d.from ? { locationId: d.from } : {})} />
      ) : !src ? (
        <p className="py-6 text-muted">Ebből a tárgyból most nincs elérhető darab.</p>
      ) : (
        <div className="space-y-4">
          <StockPick
            itemId={item.id}
            label="Honnan"
            value={src.location_id}
            onChange={(x) => {
              setFrom(x);
              setQty(null);
            }}
          />
          <LocationField label="Hova" value={to} onChange={setTo} exclude={new Set([src.location_id])} />
          <Field label="Mennyit" hint={`Elérhető: ${max} db`}>
            {(a) => <QuantityInput {...a} label="Mennyit" min={1} max={max} value={n} onChange={setQty} />}
          </Field>
          {to && to !== src.location_id && (
            <p
              className="flex flex-wrap items-center gap-2 rounded-xl bg-raised p-3 text-sm"
              aria-live="polite"
            >
              <span>
                {inv.path(src.location_id)}: {max} → <b>{max - n}</b>
              </span>
              <ArrowRight className="size-4" aria-hidden />
              <span>
                {inv.path(to)}: {target?.quantity ?? 0} → <b>{(target?.quantity ?? 0) + n}</b>
              </span>
            </p>
          )}
        </div>
      )}
    </Sheet>
  );
}
function MoveContainerDialog({ id }: { id: string }) {
  const { inv } = useGarage();
  const run = useRun();
  const [to, setTo] = useState<string | null>(null);
  const box = inv.location.get(id);
  if (!box) return null;
  const s = inv.summary(id);
  return (
    <Sheet
      open
      onClose={closeDialog}
      title={`Mozgatás: ${box.name}`}
      snap="half"
      footer={
        <Button
          block
          variant="primary"
          size="lg"
          disabled={!to || to === box.parent_id}
          onClick={async () => {
            if (
              to &&
              box.parent_id &&
              (await run(
                { type: 'container.move', payload: { id, base_parent: box.parent_id, to } },
                `${box.name} áthelyezve`,
              ))
            )
              closeDialog();
          }}
        >
          Doboz áthelyezése
        </Button>
      }
    >
      <div className="space-y-4">
        <p className="text-muted">
          Most itt van: <b className="text-fg">{box.parent_id ? inv.path(box.parent_id) : ''}</b>. A teljes
          tartalma vele megy ({s.types} tárgy, {fmtNum(s.pieces)} db
          {s.containers ? `, ${s.containers} belső doboz` : ''}).
        </p>
        <LocationField label="Hova" value={to} onChange={setTo} exclude={inv.subtree(id)} />
      </div>
    </Sheet>
  );
}

/* ── Kölcsön, használatban, hiányzik ─────────────────── */
const KINDS = (Object.keys(t.allocations) as AllocationKind[]).map((value) => ({
  value,
  label: { loan: 'Kölcsön', in_use: 'Használatban', missing: 'Hiányzik' }[value],
}));
function AllocateDialog({ d }: { d: Of<'allocate'> }) {
  const { inv } = useGarage();
  const run = useRun();
  const item = inv.item.get(d.itemId);
  const rows = (inv.stockByItem.get(d.itemId) ?? []).filter((s) => s.quantity > 0);
  const [kind, setKind] = useState<AllocationKind>(d.allocation ?? 'loan');
  const [from, setFrom] = useState('');
  const src = rows.find((s) => s.location_id === from) ?? rows[0];
  const [qty, setQty] = useState(1);
  const [v, setV] = useState({ person: '', start: today(), due: '', note: '' });
  const people =
    useQuery(async (db) =>
      [...new Set((await db.view('allocation').toArray()).map((a) => a.person).filter(Boolean))].sort(),
    ) ?? [];
  const n = Math.min(qty, src?.quantity ?? 0);
  const dueBad = v.due !== '' && v.due < v.start;
  const save = async () => {
    if (!item || !src) return;
    const payload: OpPayload<'allocation.create'> = {
      id: newId(),
      item_id: item.id,
      location_id: src.location_id,
      kind,
      quantity: n,
      person: kind === 'missing' ? '' : v.person,
      note: v.note,
      start_date: v.start,
      due_date: v.due || null,
    };
    if (await run({ type: 'allocation.create', payload }, `${n} db: ${t.allocations[kind].toLowerCase()}`))
      closeDialog();
  };
  return (
    <Sheet
      open
      onClose={closeDialog}
      title={item?.name ?? ''}
      footer={
        <Button
          block
          variant="primary"
          size="lg"
          disabled={!src || n < 1 || dueBad || !v.start || (kind === 'loan' && !v.person.trim())}
          onClick={() => void save()}
        >
          Mentés
        </Button>
      }
    >
      {!src ? (
        <p className="py-6 text-muted">Nincs elérhető darab.</p>
      ) : (
        <div className="space-y-4">
          <Segmented label="Állapot" value={kind} onChange={setKind} options={KINDS} />
          <StockPick itemId={d.itemId} label="Honnan" value={src.location_id} onChange={setFrom} />
          <Field label="Darab" hint={`Elérhető: ${src.quantity} db. Ennyivel csökken az elérhető készlet.`}>
            {(a) => (
              <QuantityInput {...a} label="Darab" min={1} max={src.quantity} value={n} onChange={setQty} />
            )}
          </Field>
          {kind !== 'missing' && (
            <Field label={kind === 'loan' ? 'Kinek' : 'Kinél (nem kötelező)'}>
              {(a) => (
                <>
                  <Input
                    {...a}
                    list="people"
                    maxLength={80}
                    value={v.person}
                    onChange={(e) => setV({ ...v, person: e.target.value })}
                  />
                  <datalist id="people">
                    {people.map((p) => (
                      <option key={p} value={p} />
                    ))}
                  </datalist>
                </>
              )}
            </Field>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Mikortól">
              {(a) => (
                <Input
                  {...a}
                  type="date"
                  value={v.start}
                  onChange={(e) => setV({ ...v, start: e.target.value })}
                />
              )}
            </Field>
            {kind === 'loan' && (
              <Field label="Határidő (nem kötelező)" error={dueBad ? 'Nem lehet a kezdet előtt' : undefined}>
                {(a) => (
                  <Input
                    {...a}
                    type="date"
                    value={v.due}
                    min={v.start}
                    onChange={(e) => setV({ ...v, due: e.target.value })}
                  />
                )}
              </Field>
            )}
          </div>
          <Field label="Megjegyzés">
            {(a) => (
              <Textarea
                {...a}
                maxLength={1000}
                value={v.note}
                onChange={(e) => setV({ ...v, note: e.target.value })}
              />
            )}
          </Field>
        </div>
      )}
    </Sheet>
  );
}
function ReturnDialog({ id }: { id: string }) {
  const { inv } = useGarage();
  const run = useRun();
  const a = inv.data.allocations.find((x) => x.id === id);
  const [qty, setQty] = useState<number | null>(null);
  const [to, setTo] = useState<string | null>(null);
  if (!a || a.closed_at) return null;
  const n = Math.min(qty ?? a.quantity, a.quantity);
  const target = to ?? a.location_id;
  return (
    <Sheet
      open
      onClose={closeDialog}
      title={a.kind === 'missing' ? 'Előkerült' : 'Visszavétel'}
      snap="half"
      footer={
        <Button
          block
          variant="primary"
          size="lg"
          disabled={!target || n < 1}
          onClick={async () => {
            if (!target) return void toast.error(t.errors.location_required);
            if (
              await run(
                { type: 'allocation.return', payload: { id, quantity: n, to: target } },
                `${n} db visszavéve`,
              )
            )
              closeDialog();
          }}
        >
          {n} db visszavétele
        </Button>
      }
    >
      <div className="space-y-4">
        <p>
          <b>{inv.item.get(a.item_id)?.name}</b>{' '}
          <span className="text-muted">
            · {t.allocations[a.kind]}
            {a.person && ` · ${a.person}`}
          </span>
        </p>
        <Field label="Darab" hint={`Kint van: ${a.quantity} db`}>
          {(x) => <QuantityInput {...x} label="Darab" min={1} max={a.quantity} value={n} onChange={setQty} />}
        </Field>
        <LocationField label="Hova kerül vissza" value={target} onChange={setTo} />
      </div>
    </Sheet>
  );
}
