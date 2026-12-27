import { Handshake } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Page } from '@/app/shell';
import { openDialog } from '@/app/ui-state';
import { useCanEdit, useGarage, useRun } from '@/data/hooks';
import { fold } from '@/domain/search';
import { t } from '@/domain/texts';
import type { Allocation, AllocationKind } from '@/domain/types';
import { fmtDate, today } from '@/lib/util';
import { ItemIcon } from '@/ui/icons';
import { Badge, Button, Card, Empty, Field, Input, Segmented, Select, Textarea, Toggle } from '@/ui/kit';
import { Sheet } from '@/ui/sheet';

export function AllocationsPage() {
  const { inv } = useGarage();
  const canEdit = useCanEdit();
  const navigate = useNavigate();
  const [kind, setKind] = useState<'all' | AllocationKind>('all');
  const [closed, setClosed] = useState(false);
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Allocation | null>(null);
  const now = today();
  const rows = inv.data.allocations
    .filter(
      (a) =>
        (closed || !a.closed_at) &&
        (kind === 'all' || a.kind === kind) &&
        fold(`${inv.item.get(a.item_id)?.name ?? ''} ${a.person} ${a.note}`).includes(fold(q)),
    )
    .sort(
      (a, b) =>
        Number(Boolean(a.closed_at)) - Number(Boolean(b.closed_at)) ||
        (a.due_date ?? '9').localeCompare(b.due_date ?? '9') ||
        b.start_date.localeCompare(a.start_date),
    );
  return (
    <Page title="Kölcsön és hiány">
      <Segmented
        label="Szűrés"
        value={kind}
        onChange={setKind}
        options={[
          { value: 'all', label: 'Mind' },
          { value: 'loan', label: 'Kölcsön' },
          { value: 'in_use', label: 'Használt' },
          { value: 'missing', label: 'Hiányzik' },
        ]}
      />
      <Input
        type="search"
        aria-label="Keresés"
        placeholder="Tárgy vagy személy"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <Toggle label="Lezártak is" checked={closed} onChange={setClosed} />
      {rows.map((a) => {
        const i = inv.item.get(a.item_id);
        const late = !a.closed_at && a.due_date !== null && a.due_date < now;
        return (
          <Card key={a.id} className="space-y-2">
            <button
              type="button"
              className="flex min-h-11 w-full items-center gap-3 text-left"
              onClick={() => navigate(`/targy/${a.item_id}`)}
            >
              {i && <ItemIcon name={inv.icon(i)} color={inv.color(i)} />}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{i?.name}</span>
                <span className="block text-sm text-muted">
                  {[a.person, `${fmtDate(a.start_date)} óta`, `innen: ${a.location_name}`]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
              <Badge tone={a.closed_at ? 'ok' : a.kind === 'missing' ? 'danger' : 'warn'}>
                {a.closed_at
                  ? `${a.original_quantity} db visszavéve`
                  : `${a.quantity} db · ${t.allocations[a.kind]}`}
              </Badge>
            </button>
            {a.due_date && !a.closed_at && (
              <p className={late ? 'text-sm font-semibold text-danger' : 'text-sm text-muted'}>
                Határidő: {fmtDate(a.due_date)}
                {late && ' (lejárt)'}
              </p>
            )}
            {a.note && <p className="text-sm text-muted">{a.note}</p>}
            {canEdit && !a.closed_at && (
              <div className="flex gap-2">
                <Button variant="primary" onClick={() => openDialog({ kind: 'return', allocationId: a.id })}>
                  {a.kind === 'missing' ? 'Előkerült' : 'Visszavétel'}
                </Button>
                <Button onClick={() => setEdit(a)}>Módosítás</Button>
              </div>
            )}
          </Card>
        );
      })}
      {!rows.length && (
        <Empty title="Nincs kiadott tárgy" icon={<Handshake />}>
          <p>
            Tárgyat az adatlapján, a Kiadás gombbal jelölhetsz kölcsönadottnak, használatban lévőnek vagy
            hiányzónak.
          </p>
        </Empty>
      )}
      {edit && <EditSheet key={edit.id} a={edit} onClose={() => setEdit(null)} />}
    </Page>
  );
}
function EditSheet({ a, onClose }: { a: Allocation; onClose: () => void }) {
  const run = useRun();
  const [v, setV] = useState({ kind: a.kind, person: a.person, note: a.note, due_date: a.due_date });
  const changed = (Object.keys(v) as (keyof typeof v)[]).filter((k) => v[k] !== a[k]);
  const bad = (v.kind === 'loan' && !v.person.trim()) || (v.due_date !== null && v.due_date < a.start_date);
  const save = async () => {
    const pick = (o: typeof v) => Object.fromEntries(changed.map((k) => [k, o[k]]));
    if (
      !changed.length ||
      (await run(
        { type: 'allocation.update', payload: { id: a.id, base: pick(a), patch: pick(v) } },
        'Mentve',
      ))
    )
      onClose();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title="Kiadás módosítása"
      snap="half"
      footer={
        <Button block variant="primary" disabled={bad} onClick={() => void save()}>
          Mentés
        </Button>
      }
    >
      <div className="space-y-4">
        <Field label="Állapot">
          {(x) => (
            <Select
              {...x}
              value={v.kind}
              onChange={(e) => setV({ ...v, kind: e.target.value as AllocationKind })}
            >
              {Object.entries(t.allocations).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Személy">
          {(x) => (
            <Input
              {...x}
              maxLength={80}
              value={v.person}
              onChange={(e) => setV({ ...v, person: e.target.value })}
            />
          )}
        </Field>
        <Field label="Határidő">
          {(x) => (
            <Input
              {...x}
              type="date"
              min={a.start_date}
              value={v.due_date ?? ''}
              onChange={(e) => setV({ ...v, due_date: e.target.value || null })}
            />
          )}
        </Field>
        <Field label="Megjegyzés">
          {(x) => (
            <Textarea
              {...x}
              maxLength={1000}
              value={v.note}
              onChange={(e) => setV({ ...v, note: e.target.value })}
            />
          )}
        </Field>
      </div>
    </Sheet>
  );
}
