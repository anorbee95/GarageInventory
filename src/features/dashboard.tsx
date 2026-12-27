import { compareHu } from '@/domain/collate';
import { AlertTriangle, Star } from 'lucide-react';
import { useMemo } from 'react';
import { useNavigate } from 'react-router';
import { Bar, BarChart, Cell, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { Page } from '@/app/shell';
import { openDialog } from '@/app/ui-state';
import { useCanEdit, useGarage, useQuery } from '@/data/hooks';
import { checkData, dashboard, frequentItems } from '@/domain/insights';
import type { Item } from '@/domain/types';
import { fmtDateTime, fmtNum } from '@/lib/util';
import { ItemIcon } from '@/ui/icons';
import { Badge, Button, Card, Row } from '@/ui/kit';

export function DashboardPage() {
  const { inv } = useGarage();
  const canEdit = useCanEdit();
  const navigate = useNavigate();
  const history = useQuery((db) => db.view('history').toArray());
  const s = useMemo(() => dashboard(inv), [inv]);
  const issues = useMemo(() => checkData(inv), [inv]);
  const frequent = useMemo(() => frequentItems(inv, history ?? []), [inv, history]);
  const active = inv.data.items.filter((i) => !i.archived_at);
  const recent = [...active].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 7);
  const favorites = active
    .filter((i) => inv.data.favorites.has(i.id))
    .sort((a, b) => compareHu(a.name, b.name));
  const waiting = inv.virtual ? inv.contents(inv.virtual.id) : [];
  const chart = s.byCategory.slice(0, 10);
  const open = (id: string | null) =>
    id && navigate(`/kereses?f=${encodeURIComponent(JSON.stringify({ categoryId: id }))}`);
  const row = (i: Item, sub: string, right?: React.ReactNode) => (
    <Row
      key={i.id}
      icon={<ItemIcon name={inv.icon(i)} color={inv.color(i)} />}
      title={i.name}
      sub={sub}
      {...(right ? { right } : {})}
      onClick={() => navigate(`/targy/${i.id}`)}
    />
  );
  return (
    <Page title="Áttekintés" wide>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {(
          [
            ['Tárgytípus', s.types],
            ['Darab', s.pieces],
            ['Doboz', s.containers],
            ['Foglalt polc', s.shelvesUsed],
            ['Üres polc', s.shelvesFree],
          ] as const
        ).map(([k, v]) => (
          <Card key={k}>
            <p className="text-sm text-muted">{k}</p>
            <p className="text-3xl font-bold tabular-nums">{fmtNum(v)}</p>
          </Card>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <Card>
          <h2 className="mb-2 font-bold">Tárgytípusok kategóriánként</h2>
          {chart.length ? (
            <>
              <div aria-hidden style={{ height: chart.length * 36 + 8 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    accessibilityLayer={false}
                    data={chart}
                    layout="vertical"
                    margin={{ left: 0, right: 36, top: 0, bottom: 0 }}
                  >
                    <XAxis type="number" hide />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={104}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fill: 'var(--fg)', fontSize: 13 }}
                    />
                    <Bar
                      dataKey="types"
                      radius={[0, 6, 6, 0]}
                      isAnimationActive={false}
                      label={{ position: 'right', fill: 'var(--fg)', fontSize: 13 }}
                      onClick={(d) => open((d as unknown as { payload: { id: string | null } }).payload.id)}
                      className="cursor-pointer"
                    >
                      {chart.map((c) => (
                        <Cell key={c.id ?? 'x'} fill={c.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <ul className="mt-3 flex flex-wrap gap-2">
                {chart.map((c) => (
                  <li key={c.id ?? 'x'}>
                    <Button
                      variant="outline"
                      disabled={!c.id}
                      onClick={() => open(c.id)}
                      aria-label={`${c.name}: ${c.types} tárgytípus, ${c.pieces} darab. Szűrés`}
                    >
                      <span aria-hidden className="size-3 rounded-full" style={{ background: c.color }} />
                      {c.name}
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-muted">Még nincs tárgy.</p>
          )}
        </Card>
        <Card>
          <h2 className="mb-2 font-bold">Állványok</h2>
          {s.racks.map((r) => (
            <Row
              key={r.id}
              title={r.name}
              sub={`${r.types} tárgytípus`}
              right={
                <span className="flex items-center gap-2">
                  <span aria-hidden className="flex gap-0.5">
                    {Array.from({ length: r.total }, (_, i) => (
                      <span
                        key={i}
                        className={i < r.used ? 'h-5 w-2 rounded-sm bg-accent' : 'h-5 w-2 rounded-sm bg-line'}
                      />
                    ))}
                  </span>
                  <span className="text-sm text-muted">
                    {r.used}/{r.total} polc
                  </span>
                </span>
              }
              onClick={() => navigate(`/hely/${r.id}`)}
            />
          ))}
          {!s.racks.length && <p className="text-muted">Nincs állvány.</p>}
        </Card>
        <Card>
          <h2 className="mb-2 font-bold">Elhelyezésre vár</h2>
          {waiting.length ? (
            waiting.slice(0, 10).map(({ item, quantity }) =>
              row(
                item,
                `${quantity} db`,
                canEdit && (
                  <Button
                    onClick={(e) => {
                      e.stopPropagation();
                      openDialog({ kind: 'move', itemId: item.id, from: inv.virtual!.id });
                    }}
                    asChild
                  >
                    <span role="button" tabIndex={0}>
                      Elhelyezés
                    </span>
                  </Button>
                ),
              ),
            )
          ) : (
            <p className="text-muted">Mindennek megvan a helye.</p>
          )}
        </Card>
        <Card>
          <h2 className="mb-2 flex items-center gap-2 font-bold">
            <Star className="size-4 text-accent-ink" aria-hidden />
            Kedvencek
          </h2>
          {favorites.length ? (
            favorites
              .slice(0, 10)
              .map((i) => row(i, inv.categoryName(i.category_id), <Badge>{inv.available(i.id)} db</Badge>))
          ) : (
            <p className="text-muted">Jelölj meg kedvenceket a tárgy adatlapján.</p>
          )}
        </Card>
        <Card>
          <h2 className="mb-2 font-bold">Legutóbb felvett</h2>
          {recent.map((i) => row(i, fmtDateTime(i.created_at)))}
          {!recent.length && <p className="text-muted">Még nincs tárgy.</p>}
        </Card>
        <Card>
          <h2 className="mb-2 font-bold">Gyakran használt</h2>
          {frequent.map((f) => row(f.item, `${f.count} készletművelet`))}
          {!frequent.length && <p className="text-muted">Még nincs elég készletmozgás.</p>}
        </Card>
        {issues.length > 0 && (
          <Card className="lg:col-span-2">
            <h2 className="mb-2 flex items-center gap-2 font-bold">
              <AlertTriangle className="size-4 text-warn" aria-hidden />
              Ellenőrizendő adatok ({issues.length})
            </h2>
            <p className="text-sm text-muted">Az alkalmazás semmit nem javít magától.</p>
            {issues.slice(0, 20).map((x, i) => (
              <Row
                key={i}
                title={x.text}
                onClick={() =>
                  navigate(
                    x.itemId
                      ? x.kind === 'duplicate'
                        ? `/kereses?q=${encodeURIComponent(inv.item.get(x.itemId)?.name ?? '')}`
                        : `/targy/${x.itemId}`
                      : `/hely/${x.locationId}`,
                  )
                }
              />
            ))}
          </Card>
        )}
      </div>
    </Page>
  );
}
