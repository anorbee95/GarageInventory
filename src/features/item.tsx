import { ArrowRight, Handshake, MapPin, MoveRight, MoreVertical, Pencil, Star } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { NotFound } from '@/app/App';
import { Page } from '@/app/shell';
import { openDialog } from '@/app/ui-state';
import { useCanEdit, useGarage, useQuery, useRun } from '@/data/hooks';
import { t } from '@/domain/texts';
import type { HistoryEntry } from '@/domain/types';
import { cn, fmtDate, fmtDateTime, fmtNum } from '@/lib/util';
import { ItemIcon } from '@/ui/icons';
import { Badge, Button, Card, Row } from '@/ui/kit';
import { confirmDialog } from '@/ui/sheet';
import { ItemMenu } from './item-list';

export function ItemPage() {
  const { id = '' } = useParams();
  const { inv, members } = useGarage();
  const run = useRun();
  const canEdit = useCanEdit();
  const navigate = useNavigate();
  const [menu, setMenu] = useState(false);
  const [all, setAll] = useState(false);
  const history =
    useQuery(
      async (db) =>
        (await db.view('history').where('item_id').equals(id).toArray()).sort((a, b) =>
          b.at.localeCompare(a.at),
        ),
      [id],
    ) ?? [];
  const item = inv.item.get(id);
  if (!item) return <NotFound title="Ez a tárgy nem található" text="Lehet, hogy közben törölték." />;
  const who = (u: string | null) => members.find((m) => m.id === u)?.display_name ?? 'Törölt felhasználó';
  const stock = [...(inv.stockByItem.get(id) ?? [])].sort((a, b) => b.quantity - a.quantity);
  const open = inv.openByItem.get(id) ?? [];
  const available = inv.available(id);
  const total = available + inv.allocated(id);
  const fav = inv.data.favorites.has(id);
  const last = history.find((h) => !['archived', 'restored'].includes(h.kind));
  const adjust = (loc: string, delta: number) =>
    void run(
      { type: 'stock.adjust', payload: { item_id: id, location_id: loc, delta } },
      `${delta > 0 ? '+' : '−'}${Math.abs(delta)} db`,
    );
  const clear = async () => {
    if (
      await confirmDialog({
        title: 'Törlöd az előzményeket?',
        text: 'A tárgy és a készlete megmarad, de a korábbi változások listája véglegesen törlődik.',
        confirm: 'Előzmény törlése',
        danger: true,
      })
    )
      await run({ type: 'history.clear', payload: { item_id: id } }, 'Előzmény törölve');
  };
  const info: [string, string][] = [
    ['Kategória', inv.categoryName(item.category_id)],
    ...(item.condition ? [['Állapot', t.conditions[item.condition]] as [string, string]] : []),
    ...(item.purchase_date ? [['Vásárlás', fmtDate(item.purchase_date)] as [string, string]] : []),
    ...Object.entries(item.custom).flatMap(([k, v]) =>
      inv.field.has(k) ? [[inv.field.get(k)!.name, v] as [string, string]] : [],
    ),
    ['Létrehozta', `${who(item.created_by)}, ${fmtDateTime(item.created_at)}`],
    ...(last
      ? [['Utolsó készletváltozás', `${who(last.actor_id)}, ${fmtDateTime(last.at)}`] as [string, string]]
      : []),
  ];
  return (
    <Page
      title={item.name}
      actions={
        <>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Kedvenc"
            aria-pressed={fav}
            onClick={() => void run({ type: 'favorite.set', payload: { item_id: id, on: !fav } })}
          >
            <Star className={cn(fav && 'fill-accent text-accent')} aria-hidden />
          </Button>
          <Button size="icon" variant="ghost" aria-label="További műveletek" onClick={() => setMenu(true)}>
            <MoreVertical aria-hidden />
          </Button>
        </>
      }
    >
      <Card className="flex items-center gap-4">
        <ItemIcon name={inv.icon(item)} color={inv.color(item)} className="size-16" />
        <div className="flex-1">
          <p className="text-3xl font-bold tabular-nums">
            {fmtNum(available)} <span className="text-base font-medium text-muted">db elérhető</span>
          </p>
          {total !== available && (
            <p className="text-sm text-muted">
              Összesen {fmtNum(total)} db, ebből {fmtNum(total - available)} kiadva
            </p>
          )}
          {item.archived_at && <Badge>Archivált</Badge>}
        </div>
      </Card>
      <div className="flex flex-wrap gap-2">
        {available > 0 && (
          <Button variant="primary" onClick={() => navigate(`/?targy=${id}`)}>
            <MapPin aria-hidden />
            Megmutatás a garázsban
          </Button>
        )}
        {canEdit && (
          <>
            <Button disabled={!available} onClick={() => openDialog({ kind: 'move', itemId: id })}>
              <MoveRight aria-hidden />
              Mozgatás
            </Button>
            <Button disabled={!available} onClick={() => openDialog({ kind: 'allocate', itemId: id })}>
              <Handshake aria-hidden />
              Kiadás
            </Button>
            <Button onClick={() => openDialog({ kind: 'item', edit: item })}>
              <Pencil aria-hidden />
              Szerkesztés
            </Button>
          </>
        )}
      </div>
      <Card className="space-y-3">
        <h2 className="font-bold">Hol van?</h2>
        {stock.map((s) => (
          <div key={s.location_id} className="space-y-2 rounded-xl bg-bg p-3">
            <button
              type="button"
              className="flex min-h-11 w-full items-center gap-2 text-left"
              onClick={() => navigate(`/hely/${s.location_id}`)}
            >
              <MapPin className="size-5 text-muted" aria-hidden />
              <span className="min-w-0 flex-1">{inv.path(s.location_id)}</span>
              <b className="tabular-nums">{fmtNum(s.quantity)} db</b>
            </button>
            {canEdit && (
              <div className="flex gap-1.5">
                {[-10, -5, -1, 1, 5, 10].map((n) => (
                  <Button
                    key={n}
                    className="min-w-0 flex-1 px-0"
                    aria-label={`${n > 0 ? 'Hozzáadás' : 'Kivétel'}: ${Math.abs(n)} db`}
                    disabled={s.quantity + n < 0}
                    onClick={() => adjust(s.location_id, n)}
                  >
                    {n > 0 ? '+' : '−'}
                    {Math.abs(n)}
                  </Button>
                ))}
              </div>
            )}
            {canEdit && (
              <div className="flex gap-2">
                <Button
                  variant="ghost"
                  className="flex-1"
                  onClick={() => openDialog({ kind: 'stock', itemId: id, locationId: s.location_id })}
                >
                  Egyedi darabszám
                </Button>
                <Button
                  variant="ghost"
                  className="flex-1"
                  onClick={() =>
                    openDialog({ kind: 'stock', itemId: id, locationId: s.location_id, mode: 'correct' })
                  }
                >
                  Korrekció
                </Button>
              </div>
            )}
          </div>
        ))}
        {!stock.length && <p className="text-muted">Nincs megadott helye.</p>}
        {canEdit && (
          <Button block variant="outline" onClick={() => openDialog({ kind: 'stock', itemId: id })}>
            Betétel másik helyre
          </Button>
        )}
      </Card>
      {open.length > 0 && (
        <Card>
          <h2 className="mb-2 font-bold">Kiadva</h2>
          {open.map((a) => (
            <Row
              key={a.id}
              title={`${a.quantity} db · ${t.allocations[a.kind]}`}
              sub={[
                a.person,
                fmtDate(a.start_date),
                a.due_date && `határidő: ${fmtDate(a.due_date)}`,
                `innen: ${a.location_name}`,
              ]
                .filter(Boolean)
                .join(' · ')}
              right={
                canEdit && (
                  <Button onClick={() => openDialog({ kind: 'return', allocationId: a.id })}>Vissza</Button>
                )
              }
            />
          ))}
        </Card>
      )}
      <Card className="space-y-3">
        {item.tag_ids.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {item.tag_ids.map((x) => (
              <Badge key={x}>{inv.tag.get(x)?.name}</Badge>
            ))}
          </div>
        )}
        {item.note && <p className="whitespace-pre-wrap">{item.note}</p>}
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          {info.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted">{k}</dt>
              <dd className="min-w-0 break-words">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <Card>
        <div className="flex items-center">
          <h2 className="flex-1 font-bold">Előzmények</h2>
          {canEdit && history.length > 0 && (
            <Button variant="ghost" onClick={() => void clear()}>
              Törlés
            </Button>
          )}
        </div>
        <ol className="divide-y divide-line">
          {(all ? history : history.slice(0, 8)).map((h) => (
            <HistoryRow key={h.id} h={h} who={who(h.actor_id)} />
          ))}
        </ol>
        {!history.length && <p className="text-muted">Nincs előzmény.</p>}
        {!all && history.length > 8 && (
          <Button block variant="ghost" onClick={() => setAll(true)}>
            Mind a {history.length} bejegyzés
          </Button>
        )}
      </Card>
      {menu && <ItemMenu item={item} onClose={() => setMenu(false)} />}
    </Page>
  );
}
function HistoryRow({ h, who }: { h: HistoryEntry; who: string }) {
  const kind =
    h.kind === 'allocated' || h.kind === 'returned'
      ? `${t.history[h.kind]} (${t.allocations[h.detail as keyof typeof t.allocations] ?? h.detail})`
      : t.history[h.kind];
  return (
    <li className="flex gap-3 py-2.5 text-sm">
      <div className="min-w-0 flex-1">
        <p className="font-medium">
          {kind}
          {h.detail && ['corrected', 'stocktake'].includes(h.kind) && (
            <span className="text-muted"> · {h.detail}</span>
          )}
        </p>
        {h.location_name && (
          <p className="flex flex-wrap items-center gap-1 text-muted">
            {h.location_name}
            {h.to_location_name && (
              <>
                <ArrowRight className="size-3.5" aria-label="ide:" />
                {h.to_location_name}
              </>
            )}
          </p>
        )}
        <p className="text-muted">
          {who} · {fmtDateTime(h.at)}
          {h.id.startsWith('local:') && ' · még nincs szinkronizálva'}
        </p>
      </div>
      {h.delta !== null && (
        <div className="text-right">
          <b className="tabular-nums">
            {h.kind === 'moved' ? '' : h.delta > 0 ? '+' : ''}
            {h.delta}
          </b>
          {h.quantity_after !== null && <p className="text-muted">→ {h.quantity_after} db</p>}
        </div>
      )}
    </li>
  );
}
