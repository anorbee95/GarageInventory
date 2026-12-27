import { compareHu } from '@/domain/collate';
import {
  Box,
  ChevronDown,
  ChevronUp,
  Copy,
  LayoutGrid,
  MapPin,
  MoveRight,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { NotFound } from '@/app/App';
import { Page } from '@/app/shell';
import { openDialog } from '@/app/ui-state';
import { useCanEdit, useGarage, useRun } from '@/data/hooks';
import { fold } from '@/domain/search';
import { t } from '@/domain/texts';
import type { Location } from '@/domain/types';
import { Badge, Button, Card, Empty, Input } from '@/ui/kit';
import { confirmDialog } from '@/ui/sheet';
import { LocationSummary } from './garage-view';
import { ItemList } from './item-list';
import { LocationRow } from './pickers';

/** Egy hely közvetlen tartalma: dobozok, majd tárgyak. */
export function ContentsList({ id, onContainer }: { id: string; onContainer?: (id: string) => void }) {
  const { inv } = useGarage();
  const navigate = useNavigate();
  const canEdit = useCanEdit();
  const boxes = (inv.children.get(id) ?? []).filter((l) => l.kind === 'container');
  const items = inv.contents(id).map((x) => x.item);
  if (!boxes.length && !items.length)
    return (
      <Empty title="Ez a hely üres" icon={<Box />}>
        {canEdit && (
          <Button variant="primary" onClick={() => openDialog({ kind: 'item', locationId: id })}>
            <Plus aria-hidden />
            Tárgy hozzáadása
          </Button>
        )}
      </Empty>
    );
  return (
    <div className="space-y-2">
      {boxes.length > 0 && (
        <ul>
          {boxes.map((b) => (
            <li key={b.id}>
              <LocationRow
                l={b}
                onClick={() => (onContainer ? onContainer(b.id) : navigate(`/hely/${b.id}`))}
              />
            </li>
          ))}
        </ul>
      )}
      {items.length > 0 && <ItemList items={items} locationId={id} />}
    </div>
  );
}
export function Breadcrumbs({ id }: { id: string }) {
  const { inv } = useGarage();
  const navigate = useNavigate();
  return (
    <nav aria-label="Helyhierarchia" className="flex flex-wrap items-center text-sm text-muted">
      <Button variant="ghost" className="px-2 text-sm" onClick={() => navigate('/')}>
        Garázs
      </Button>
      {inv
        .ancestors(id)
        .slice(0, -1)
        .map((l) => (
          <span key={l.id} className="flex items-center">
            <span aria-hidden>›</span>
            <Button variant="ghost" className="px-2 text-sm" onClick={() => navigate(`/hely/${l.id}`)}>
              {l.name}
            </Button>
          </span>
        ))}
    </nav>
  );
}
export function LocationPage() {
  const { id = '' } = useParams();
  const { inv } = useGarage();
  const run = useRun();
  const canEdit = useCanEdit();
  const navigate = useNavigate();
  const l = inv.location.get(id);
  if (!l) return <NotFound title="Ez a hely nem található" text="Lehet, hogy közben törölték." />;
  const shelves = (inv.children.get(l.id) ?? []).filter((x) => x.kind === 'shelf');
  const sib: Location[] =
    l.kind === 'shelf' ? (inv.children.get(l.parent_id!) ?? []).filter((x) => x.kind === 'shelf') : [];
  const at = sib.findIndex((x) => x.id === l.id);
  const [up, down] = [sib[at + 1], sib[at - 1]];
  const remove = async () => {
    if (!inv.isEmpty(l.id))
      return void confirmDialog({
        title: 'A doboz nem üres',
        text: 'Előbb helyezd át vagy vedd ki a tartalmát. Foglalt doboz nem törölhető.',
      });
    if (
      await confirmDialog({
        title: `Törlöd: ${l.name}?`,
        text: 'Az üres doboz véglegesen törlődik. A ráragasztott QR-címke többé nem fog működni.',
        confirm: 'Törlés',
        danger: true,
      })
    ) {
      if (await run({ type: 'container.delete', payload: { id: l.id } }, 'Doboz törölve'))
        navigate(`/hely/${l.parent_id}`, { replace: true });
    }
  };
  return (
    <Page
      title={l.name}
      actions={
        l.kind !== 'virtual' && (
          <Button onClick={() => navigate(`/?hely=${l.id}`)}>
            <MapPin aria-hidden />
            Mutasd
          </Button>
        )
      }
    >
      <Breadcrumbs id={l.id} />
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="accent">{l.code}</Badge>
          <Badge>
            {l.kind === 'container' && l.container_type
              ? t.containers[l.container_type]
              : t.locations[l.kind]}
          </Badge>
          <LocationSummary id={l.id} />
        </div>
        {l.note && <p className="whitespace-pre-wrap text-muted">{l.note}</p>}
        <div className="flex flex-wrap gap-2">
          {canEdit && l.kind !== 'rack' && (
            <Button variant="primary" onClick={() => openDialog({ kind: 'item', locationId: l.id })}>
              <Plus aria-hidden />
              Tárgy
            </Button>
          )}
          {canEdit && l.kind !== 'rack' && (
            <Button onClick={() => openDialog({ kind: 'container', parentId: l.id })}>
              <Box aria-hidden />
              Doboz
            </Button>
          )}
          {l.kind !== 'virtual' && (
            <Button onClick={() => navigate(`/cimkek?hely=${l.id}`)}>
              <LayoutGrid aria-hidden />
              Címke
            </Button>
          )}
          {canEdit && l.kind === 'container' && (
            <>
              <Button onClick={() => openDialog({ kind: 'moveContainer', id: l.id })}>
                <MoveRight aria-hidden />
                Mozgatás
              </Button>
              <Button onClick={() => openDialog({ kind: 'container', editId: l.id })}>
                <Pencil aria-hidden />
                Szerkesztés
              </Button>
              <Button onClick={() => openDialog({ kind: 'container', copyId: l.id })}>
                <Copy aria-hidden />
                Üres másolat
              </Button>
              <Button onClick={() => void remove()}>
                <Trash2 className="text-danger" aria-hidden />
                Törlés
              </Button>
            </>
          )}
          {sib.length > 1 && (
            <>
              <Button disabled={!up} onClick={() => up && navigate(`/hely/${up.id}`, { replace: true })}>
                <ChevronUp aria-hidden />
                Felső polc
              </Button>
              <Button
                disabled={!down}
                onClick={() => down && navigate(`/hely/${down.id}`, { replace: true })}
              >
                <ChevronDown aria-hidden />
                Alsó polc
              </Button>
            </>
          )}
        </div>
      </Card>
      {l.kind === 'rack' ? (
        <Card>
          <ul>
            {[...shelves].reverse().map((s) => (
              <li key={s.id}>
                <LocationRow l={s} onClick={() => navigate(`/hely/${s.id}`)} />
              </li>
            ))}
          </ul>
        </Card>
      ) : (
        <Card>
          <ContentsList id={l.id} />
        </Card>
      )}
    </Page>
  );
}
export function BoxesPage() {
  const { inv } = useGarage();
  const canEdit = useCanEdit();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [empty, setEmpty] = useState(false);
  const boxes = inv.data.locations
    .filter(
      (l) =>
        l.kind === 'container' &&
        (!empty || inv.isEmpty(l.id)) &&
        fold(`${l.name} ${l.code} ${inv.path(l.id)} ${l.note ?? ''}`).includes(fold(q)),
    )
    .sort((a, b) => compareHu(a.code, b.code));
  return (
    <Page
      title="Dobozok"
      actions={
        canEdit && (
          <Button variant="primary" onClick={() => openDialog({ kind: 'container' })}>
            <Plus aria-hidden />
            Új doboz
          </Button>
        )
      }
    >
      <div className="flex gap-2">
        <Input
          type="search"
          aria-label="Doboz keresése"
          placeholder="Név, azonosító vagy hely"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Button
          aria-pressed={empty}
          variant={empty ? 'primary' : 'secondary'}
          onClick={() => setEmpty(!empty)}
        >
          Üresek
        </Button>
      </div>
      {boxes.length ? (
        <Card>
          <ul>
            {boxes.map((b) => (
              <li key={b.id}>
                <LocationRow l={b} onClick={() => navigate(`/hely/${b.id}`)} />
              </li>
            ))}
          </ul>
        </Card>
      ) : (
        <Empty title={q || empty ? 'Nincs ilyen doboz' : 'Még nincs doboz'} icon={<Box />} />
      )}
    </Page>
  );
}
