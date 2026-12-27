import { RefreshCw, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Page } from '@/app/shell';
import type { OutboxEntry } from '@/data/db';
import { useGarage, useQuery } from '@/data/hooks';
import { inverse, fixKind, rebuild, type Fix } from '@/data/resolve';
import { syncNow, useSession } from '@/data/session';
import { errorText, toMessage } from '@/domain/errors';
import type { Inventory } from '@/domain/inventory';
import type { Operation } from '@/domain/operations';
import { t } from '@/domain/texts';
import { fmtDateTime } from '@/lib/util';
import { Badge, Button, Card, Empty, Field, Input, QuantityInput } from '@/ui/kit';
import { confirmDialog } from '@/ui/sheet';
import { LocationField } from './pickers';

const STATUS: Record<OutboxEntry['status'], [string, 'muted' | 'warn' | 'danger' | 'ok']> = {
  pending: ['Helyben mentve', 'muted'],
  sending: ['Küldés', 'muted'],
  retry: ['Újrapróbálás', 'warn'],
  applied: ['Elfogadva', 'ok'],
  conflict: ['Ütközés', 'danger'],
  rejected: ['Elutasítva', 'danger'],
  blocked: ['Várakozik', 'warn'],
};
export function describe(op: Operation, inv: Inventory): string {
  if (op.type === 'batch')
    return `${op.payload.label || t.operations.batch} (${op.payload.ops.length} művelet)`;
  const p = op.payload as Record<string, unknown>;
  const item = inv.item.get(String(p.item_id ?? p.id));
  const loc = inv.location.get(String(p.id));
  const name = (typeof p.name === 'string' ? p.name : undefined) ?? item?.name ?? loc?.name ?? '';
  const extra =
    op.type === 'stock.adjust'
      ? ` ${op.payload.delta > 0 ? '+' : ''}${op.payload.delta} db`
      : op.type === 'stock.move'
        ? ` ${op.payload.quantity} db → ${inv.path(op.payload.to)}`
        : op.type === 'stock.correct'
          ? ` → ${op.payload.quantity} db`
          : '';
  return `${t.operations[op.type]}${name ? `: ${name}` : ''}${extra}`;
}
export function SyncPage() {
  const { inv, repo } = useGarage();
  const { phase, nextTryAt } = useSession();
  const entries = useQuery((db) => db.outbox.orderBy('n').toArray());
  const last = useQuery((db) => db.getMeta('lastSyncAt'));
  if (!entries) return null;
  const problems = entries.filter((e) => e.status === 'conflict' || e.status === 'rejected');
  const waiting = entries.filter((e) => !problems.includes(e) && e.status !== 'applied');
  const undo = async (e: OutboxEntry) => {
    try {
      await repo.undo(e.id, e.op);
      toast('Visszavonva');
    } catch (x) {
      toast.error(toMessage(x));
    }
  };
  return (
    <Page
      title="Szinkronizálás"
      actions={
        <Button variant="primary" disabled={phase === 'offline' || phase === 'syncing'} onClick={syncNow}>
          <RefreshCw aria-hidden />
          Szinkron most
        </Button>
      }
    >
      <Card className="space-y-1">
        <p className="font-semibold" role="status">
          {phase === 'offline'
            ? 'Offline. A módosítások helyben mentve vannak, és kapcsolódáskor maguktól szinkronizálódnak.'
            : phase === 'auth'
              ? 'A munkameneted lejárt.'
              : phase === 'retry'
                ? `A szerver nem érhető el, újrapróbálás ${nextTryAt ? new Date(nextTryAt).toLocaleTimeString('hu-HU') : 'hamarosan'}.`
                : phase === 'syncing'
                  ? 'Szinkronizálás…'
                  : waiting.length
                    ? 'Küldésre vár'
                    : 'Minden szinkronizálva.'}
        </p>
        <p className="text-sm text-muted">
          Utolsó sikeres szinkron: {last ? fmtDateTime(last) : 'még nem volt'} · Függőben: {waiting.length}
        </p>
        {phase === 'auth' && (
          <Button
            variant="primary"
            onClick={() =>
              useSession.setState({
                stage: 'login',
                notice: 'Jelentkezz be újra ugyanazzal az e-mail-címmel. A függő módosításaid megmaradtak.',
              })
            }
          >
            Újra belépek
          </Button>
        )}
      </Card>
      {problems.length > 0 && (
        <section className="space-y-3" aria-label="Döntésre vár">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <TriangleAlert className="size-5 text-danger" aria-hidden />
            Döntésre vár ({problems.length})
          </h2>
          {problems.map((e) => (
            <Conflict key={e.id} e={e} blocked={entries.filter((x) => x.depends_on.includes(e.id)).length} />
          ))}
        </section>
      )}
      {waiting.length > 0 ? (
        <Card>
          <h2 className="mb-2 font-bold">Függő műveletek</h2>
          <ul className="divide-y divide-line">
            {waiting.map((e) => (
              <li key={e.id} className="flex items-center gap-2 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{describe(e.op, inv)}</span>
                  <span className="block text-sm text-muted">
                    {fmtDateTime(e.created_at)}
                    {e.status === 'blocked' && ' · korábbi ütközésre vár'}
                  </span>
                </span>
                <Badge tone={STATUS[e.status][1]}>{STATUS[e.status][0]}</Badge>
                {(!e.sent || inverse(e.op)) && e.status !== 'blocked' && (
                  <Button variant="ghost" onClick={() => void undo(e)}>
                    Visszavonás
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      ) : (
        !problems.length && <Empty title="Nincs függő művelet" />
      )}
    </Page>
  );
}
function show(inv: Inventory, field: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return 'üres';
  if (field === 'category_id') return inv.categoryName(String(v));
  if (field === 'condition') return t.conditions[v as keyof typeof t.conditions] ?? String(v);
  if (field === 'kind') return t.allocations[v as keyof typeof t.allocations] ?? String(v);
  if (typeof v === 'object')
    return (
      Object.entries(v)
        .map(([k, x]) => `${inv.field.get(k)?.name ?? ''}: ${String(x)}`)
        .join(', ') || 'üres'
    );
  return String(v);
}
function Conflict({ e, blocked }: { e: OutboxEntry; blocked: number }) {
  const { inv, repo } = useGarage();
  const d = e.detail ?? {};
  const kind = fixKind(e);
  const [fix, setFix] = useState<Fix>({ quantity: Math.max(1, Number(d.available ?? 1)) });
  const next = kind === 'impossible' ? null : rebuild(e, fix);
  const rows: [string, string, string][] =
    e.code === 'field_conflict'
      ? Object.entries(d.fields as Record<string, { server: unknown; mine: unknown }>).map(([k, v]) => [
          t.fields[k as keyof typeof t.fields] ?? k,
          show(inv, k, v.server),
          show(inv, k, v.mine),
        ])
      : e.code === 'quantity_conflict'
        ? [['Darabszám', `${String(d.server)} db`, `${String(d.mine)} db`]]
        : e.code === 'container_moved'
          ? [['Hely', String(d.server), String(d.mine)]]
          : e.code === 'stocktake_conflict'
            ? (
                d.lines as {
                  item_name: string;
                  location_name: string;
                  server: number | null;
                  counted: number;
                  expected: number;
                }[]
              ).map((l) => [
                `${l.item_name} (${l.location_name})`,
                l.server === null ? 'törölve' : `${l.server} db (volt: ${l.expected})`,
                `${l.counted} db számolva`,
              ])
            : [];
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast.success(ok);
    } catch (x) {
      toast.error(toMessage(x));
    }
  };
  const discard = async () => {
    if (
      await confirmDialog({
        title: 'Elveted a saját módosításodat?',
        text: `A szerveren lévő állapot marad.${blocked ? ` ${blocked} későbbi művelet épül rá: ami nélküle értelmetlen, az is törlődik, a többi elküldésre kerül.` : ''}`,
        confirm: 'Elvetés',
        danger: true,
      })
    )
      await act(() => repo.discard(e.id), 'Elvetve');
  };
  return (
    <Card className="space-y-3 border-danger">
      <div>
        <p className="font-semibold">{describe(e.op, inv)}</p>
        <p className="text-sm text-danger">{errorText(e.code)}</p>
        {e.code === 'insufficient_stock' && (
          <p className="text-sm text-muted">
            Kértél: {String(d.requested)} db, elérhető: {String(d.available)} db ·{' '}
            {inv.path(String(d.location_id))}
          </p>
        )}
        <p className="text-sm text-muted">
          {fmtDateTime(e.created_at)}
          {blocked > 0 && ` · ${blocked} művelet vár rá`}
        </p>
      </div>
      {rows.length > 0 && (
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="text-muted">
              <th className="py-1 pr-2 font-medium">Adat</th>
              <th className="py-1 pr-2 font-medium">Szerveren</th>
              <th className="py-1 font-medium">Nálad</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([k, s, m]) => (
              <tr key={k} className="border-t border-line align-top">
                <td className="py-1.5 pr-2">{k}</td>
                <td className="py-1.5 pr-2">{s}</td>
                <td className="py-1.5 font-semibold">{m}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {kind === 'quantity' && (
        <Field label="Új mennyiség">
          {(a) => (
            <QuantityInput
              {...a}
              label="Új mennyiség"
              min={1}
              max={Number(d.available)}
              value={fix.quantity ?? 1}
              onChange={(quantity) => setFix({ quantity })}
            />
          )}
        </Field>
      )}
      {kind === 'code' && (
        <Field label="Új azonosító">
          {(a) => (
            <Input
              {...a}
              maxLength={24}
              value={fix.code ?? ''}
              onChange={(x) => setFix({ code: x.target.value.trim() })}
            />
          )}
        </Field>
      )}
      {kind === 'location' && (
        <LocationField
          label="Másik hely"
          value={fix.locationId ?? null}
          onChange={(locationId) => setFix({ locationId })}
        />
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void discard()}>Szerveré marad</Button>
        {kind !== 'impossible' && (
          <Button
            variant="primary"
            disabled={!next}
            onClick={() => next && void act(() => repo.replace(e.id, next), 'Javítva, küldés folyamatban')}
          >
            {e.code === 'operation_expired'
              ? 'Újraküldés'
              : e.code === 'stocktake_conflict'
                ? 'A számolt érték legyen'
                : 'A sajátom legyen'}
          </Button>
        )}
      </div>
      {e.code === 'operation_expired' && (
        <p className="text-sm text-muted">
          Ez a művelet 90 napnál régebbi. Csak akkor küldd újra, ha biztosan nem került be korábban.
        </p>
      )}
    </Card>
  );
}
