import {
  Archive,
  ArchiveRestore,
  Copy,
  Minus,
  MoreVertical,
  MoveRight,
  Pencil,
  Plus,
  Star,
  Trash2,
  Handshake,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { openDialog } from '@/app/ui-state';
import { useCanEdit, useGarage, useRun } from '@/data/hooks';
import { MAX_BATCH, type SimpleOp } from '@/domain/operations';
import type { Item } from '@/domain/types';
import { cn, deviceSetting, fmtNum } from '@/lib/util';
import { ItemIcon } from '@/ui/icons';
import { Badge, Button, Row } from '@/ui/kit';
import { confirmDialog, Sheet } from '@/ui/sheet';
import { CategorySelect, LocationPicker, TagPicker } from './pickers';

export const density = deviceSetting<'comfortable' | 'compact'>('density', 'comfortable');
export const listStyle = deviceSetting<'list' | 'grid'>('list-style', 'list');

export async function deleteItem(run: ReturnType<typeof useRun>, i: Item, qty: number): Promise<boolean> {
  const ok = await confirmDialog({
    title: 'Végleg törlöd?',
    text: (
      <>
        A(z) <b>{i.name}</b> tárgy{qty ? ` és mind a ${qty} darabja` : ''} az előzményeivel együtt véglegesen
        törlődik. Ez nem vonható vissza, lomtár nincs.
      </>
    ),
    confirm: 'Végleges törlés',
    danger: true,
  });
  return ok && run({ type: 'item.delete', payload: { id: i.id } }, `${i.name} törölve`);
}
export function ItemMenu({ item, onClose }: { item: Item; onClose: () => void }) {
  const { inv } = useGarage();
  const run = useRun();
  const fav = inv.data.favorites.has(item.id);
  const canEdit = useCanEdit();
  const go = (fn: () => unknown) => () => {
    onClose();
    void fn();
  };
  return (
    <Sheet open onClose={onClose} title={item.name} snap="half">
      <Row
        icon={<Star className={cn('size-5', fav && 'fill-accent text-accent')} aria-hidden />}
        title={fav ? 'Kivétel a kedvencekből' : 'Kedvenc'}
        onClick={go(() =>
          run(
            { type: 'favorite.set', payload: { item_id: item.id, on: !fav } },
            fav ? 'Kivéve a kedvencekből' : 'Kedvenc lett',
          ),
        )}
      />
      {canEdit && (
        <>
          <Row
            icon={<Pencil className="size-5" aria-hidden />}
            title="Szerkesztés"
            onClick={go(() => openDialog({ kind: 'item', edit: item }))}
          />
          <Row
            icon={<MoveRight className="size-5" aria-hidden />}
            title="Mozgatás"
            onClick={go(() => openDialog({ kind: 'move', itemId: item.id }))}
          />
          <Row
            icon={<Handshake className="size-5" aria-hidden />}
            title="Kölcsön, használatban, hiányzik"
            onClick={go(() => openDialog({ kind: 'allocate', itemId: item.id }))}
          />
          <Row
            icon={<Copy className="size-5" aria-hidden />}
            title="Másolat készítése"
            onClick={go(() => openDialog({ kind: 'item', copy: item }))}
          />
          <Row
            icon={
              item.archived_at ? (
                <ArchiveRestore className="size-5" aria-hidden />
              ) : (
                <Archive className="size-5" aria-hidden />
              )
            }
            title={item.archived_at ? 'Visszaaktiválás' : 'Archiválás'}
            onClick={go(() =>
              run(
                { type: 'item.archive', payload: { id: item.id, archived: !item.archived_at } },
                item.archived_at ? 'Visszaaktiválva' : 'Archiválva',
              ),
            )}
          />
          <Row
            icon={<Trash2 className="size-5 text-danger" aria-hidden />}
            title={<span className="text-danger">Végleges törlés</span>}
            onClick={go(() => deleteItem(run, item, inv.available(item.id)))}
          />
        </>
      )}
    </Sheet>
  );
}

interface ItemRowProps {
  item: Item;
  /** Ha meg van adva, a +/− erre a helyre vonatkozik. */
  locationId?: string;
  selected?: boolean;
  selecting?: boolean;
  onSelect?: () => void;
  onMenu: () => void;
  grid?: boolean;
  compact?: boolean;
}
export function ItemRow({
  item,
  locationId,
  selected,
  selecting,
  onSelect,
  onMenu,
  grid,
  compact,
}: ItemRowProps) {
  const { inv } = useGarage();
  const run = useRun();
  const canEdit = useCanEdit();
  const navigate = useNavigate();
  const press = useRef<{ x: number; y: number; t: ReturnType<typeof setTimeout>; long: boolean } | null>(
    null,
  );
  const [dx, setDx] = useState(0);
  const rows = inv.stockByItem.get(item.id) ?? [];
  const live = rows.filter((s) => s.quantity > 0);
  const qty = locationId
    ? (rows.find((s) => s.location_id === locationId)?.quantity ?? 0)
    : inv.available(item.id);
  const place = locationId ?? (rows.length === 1 ? rows[0]!.location_id : null);
  const out = inv.openByItem.get(item.id) ?? [];
  const adjust = (delta: number) =>
    place
      ? void run(
          { type: 'stock.adjust', payload: { item_id: item.id, location_id: place, delta } },
          `${item.name}: ${delta > 0 ? '+1' : '−1'} db`,
        )
      : openDialog({ kind: 'stock', itemId: item.id });
  const end = () => {
    if (press.current) clearTimeout(press.current.t);
    if (dx > 72 && canEdit) openDialog({ kind: 'move', itemId: item.id, ...(place ? { from: place } : {}) });
    if (dx < -72) onMenu();
    setDx(0);
    setTimeout(() => (press.current = null), 0);
  };
  const click = () => {
    if (press.current?.long) return;
    if (selecting) onSelect?.();
    else navigate(`/targy/${item.id}`);
  };
  const sub = [
    inv.categoryName(item.category_id),
    live.length === 1 ? inv.path(live[0]!.location_id) : live.length > 1 ? `${live.length} helyen` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className="relative overflow-hidden rounded-xl">
      {dx !== 0 && (
        <div
          aria-hidden
          className={cn(
            'absolute inset-0 flex items-center px-4 text-sm font-bold text-on-accent',
            dx > 0 ? 'justify-start bg-accent' : 'justify-end bg-muted',
          )}
        >
          {dx > 0 ? 'Mozgatás' : 'Műveletek'}
        </div>
      )}
      <div
        draggable={canEdit && matchMedia('(pointer: fine)').matches}
        onDragStart={(e) => e.dataTransfer.setData('application/x-gip-item', item.id)}
        style={{ transform: dx ? `translateX(${dx}px)` : undefined, touchAction: 'pan-y' }}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse') return;
          press.current = {
            x: e.clientX,
            y: e.clientY,
            long: false,
            t: setTimeout(() => {
              if (press.current) press.current.long = true;
              navigator.vibrate?.(15);
              onMenu();
            }, 500),
          };
        }}
        onPointerMove={(e) => {
          const p = press.current;
          if (!p || p.long) return;
          const [x, y] = [e.clientX - p.x, e.clientY - p.y];
          if (Math.hypot(x, y) > 10) clearTimeout(p.t);
          if (Math.abs(x) > Math.abs(y) * 1.5 && Math.abs(x) > 12) setDx(Math.max(-110, Math.min(110, x)));
        }}
        onPointerUp={end}
        onPointerCancel={end}
        onContextMenu={(e) => {
          e.preventDefault();
          onMenu();
        }}
        className={cn(
          'flex items-center gap-1 rounded-xl bg-surface',
          grid && 'h-full flex-col items-stretch border border-line p-2',
          selected && 'outline-2 -outline-offset-2 outline-accent',
        )}
      >
        <button
          type="button"
          onClick={click}
          aria-pressed={selecting ? Boolean(selected) : undefined}
          className={cn(
            'flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 text-left',
            compact ? 'min-h-12' : 'min-h-16',
            grid && 'flex-col items-center py-2 text-center',
          )}
        >
          <ItemIcon
            name={inv.icon(item)}
            color={inv.color(item)}
            {...(compact ? { className: 'size-9' } : {})}
          />
          <span className="min-w-0 max-w-full flex-1">
            <span className={cn('flex items-center gap-1.5 font-semibold', grid && 'justify-center')}>
              <span className="truncate">{item.name}</span>
              {inv.data.favorites.has(item.id) && (
                <Star aria-label="Kedvenc" className="size-3.5 shrink-0 fill-accent text-accent" />
              )}
            </span>
            {!compact && <span className="block truncate text-sm text-muted">{sub}</span>}
            <span className="flex flex-wrap gap-1">
              {item.archived_at && <Badge>Archivált</Badge>}
              {out.length > 0 && (
                <Badge tone="warn">{out.reduce((n, a) => n + a.quantity, 0)} db kiadva</Badge>
              )}
            </span>
          </span>
        </button>
        <div className={cn('flex shrink-0 items-center', grid && 'justify-between')}>
          {canEdit && !selecting && (
            <Button
              size="icon"
              variant="ghost"
              aria-label={`${item.name}: eggyel kevesebb`}
              disabled={qty < 1}
              onClick={() => adjust(-1)}
            >
              <Minus className="size-4" aria-hidden />
            </Button>
          )}
          <span className="min-w-8 text-center font-bold tabular-nums" aria-label={`${qty} darab`}>
            {fmtNum(qty)}
          </span>
          {canEdit && !selecting && (
            <Button
              size="icon"
              variant="ghost"
              aria-label={`${item.name}: eggyel több`}
              onClick={() => adjust(1)}
            >
              <Plus className="size-4" aria-hidden />
            </Button>
          )}
          {!selecting && (
            <Button size="icon" variant="ghost" aria-label={`${item.name}: műveletek`} onClick={onMenu}>
              <MoreVertical className="size-4" aria-hidden />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
/** Lista vagy kártyarács, többes kijelöléssel és tömeges műveletekkel. */
export function ItemList({
  items,
  locationId,
  limit = 60,
}: {
  items: Item[];
  locationId?: string;
  limit?: number;
}) {
  const [menu, setMenu] = useState<Item | null>(null);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [n, setN] = useState(limit);
  const canEdit = useCanEdit();
  const [grid, compact] = [listStyle.get() === 'grid', density.get() === 'compact'];
  const toggle = (id: string) =>
    setPicked((p) => {
      const s = new Set(p);
      if (s.has(id)) s.delete(id);
      else s.add(id);
      return s;
    });
  const chosen = items.filter((i) => picked?.has(i.id));
  return (
    <div>
      {canEdit && items.length > 1 && (
        <div className="flex min-h-11 items-center gap-2 text-sm">
          <span className="flex-1 text-muted" aria-live="polite">
            {picked ? `${chosen.length} kijelölve` : `${fmtNum(items.length)} tárgy`}
          </span>
          {picked && (
            <Button variant="ghost" onClick={() => setPicked(new Set(items.map((i) => i.id)))}>
              Mind
            </Button>
          )}
          <Button variant="ghost" onClick={() => setPicked(picked ? null : new Set())}>
            {picked ? 'Kész' : 'Kijelölés'}
          </Button>
        </div>
      )}
      <ul
        className={
          grid
            ? 'grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4'
            : cn(compact ? 'space-y-0' : 'space-y-1')
        }
      >
        {items.slice(0, n).map((i) => (
          <li key={i.id}>
            <ItemRow
              item={i}
              grid={grid}
              compact={compact}
              selecting={picked !== null}
              selected={picked?.has(i.id) ?? false}
              onSelect={() => toggle(i.id)}
              onMenu={() => setMenu(i)}
              {...(locationId ? { locationId } : {})}
            />
          </li>
        ))}
      </ul>
      {items.length > n && (
        <Button block variant="ghost" className="mt-2" onClick={() => setN(n + 100)}>
          További {fmtNum(items.length - n)} tárgy
        </Button>
      )}
      {menu && <ItemMenu item={menu} onClose={() => setMenu(null)} />}
      {picked && chosen.length > 0 && (
        <BulkBar items={chosen} {...(locationId ? { locationId } : {})} onDone={() => setPicked(null)} />
      )}
    </div>
  );
}
function BulkBar({ items, locationId, onDone }: { items: Item[]; locationId?: string; onDone: () => void }) {
  const { inv } = useGarage();
  const run = useRun();
  const [mode, setMode] = useState<'move' | 'category' | 'tags' | null>(null);
  const [cat, setCat] = useState<string | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const apply = async (label: string, ops: SimpleOp[], danger?: string) => {
    if (!ops.length) return;
    if (ops.length > MAX_BATCH)
      return void (await confirmDialog({
        title: 'Túl sok elem',
        text: `Egyszerre legfeljebb ${MAX_BATCH} módosítás végezhető.`,
      }));
    if (
      !(await confirmDialog({
        title: `${label}: ${items.length} tárgy`,
        text: danger ?? 'A módosítás egyszerre történik meg, vagy egyáltalán nem.',
        confirm: label,
        danger: Boolean(danger),
      }))
    )
      return;
    if (await run({ type: 'batch', payload: { label, ops } }, `${label}: ${items.length} tárgy`)) onDone();
  };
  const move = (to: string) =>
    apply(
      'Mozgatás',
      items.flatMap((i) =>
        (inv.stockByItem.get(i.id) ?? [])
          .filter(
            (s) => s.quantity > 0 && s.location_id !== to && (!locationId || s.location_id === locationId),
          )
          .map((s): SimpleOp => ({
            type: 'stock.move',
            payload: { item_id: i.id, from: s.location_id, to, quantity: s.quantity },
          })),
      ),
    );
  const archived = items.every((i) => i.archived_at);
  return (
    <div
      role="toolbar"
      aria-label="Tömeges műveletek"
      className="glass no-scrollbar sticky bottom-2 z-10 mt-3 flex gap-2 overflow-x-auto rounded-2xl border border-line p-2 shadow-xl"
    >
      <Button onClick={() => setMode('move')}>Mozgatás</Button>
      <Button onClick={() => setMode('category')}>Kategória</Button>
      <Button onClick={() => setMode('tags')}>Címke</Button>
      <Button
        onClick={() =>
          void apply(
            archived ? 'Visszaaktiválás' : 'Archiválás',
            items.map((i) => ({ type: 'item.archive', payload: { id: i.id, archived: !archived } })),
          )
        }
      >
        {archived ? 'Visszaaktiválás' : 'Archiválás'}
      </Button>
      <Button
        variant="danger"
        onClick={() =>
          void apply(
            'Végleges törlés',
            items.map((i) => ({ type: 'item.delete', payload: { id: i.id } })),
            'A kijelölt tárgyak minden darabjukkal és előzményükkel együtt véglegesen törlődnek. Ez nem vonható vissza.',
          )
        }
      >
        Törlés
      </Button>
      <LocationPicker
        open={mode === 'move'}
        onClose={() => setMode(null)}
        title="Hova kerüljenek?"
        onPick={(l) => void move(l.id)}
      />
      <Sheet
        open={mode === 'category'}
        onClose={() => setMode(null)}
        title="Kategória beállítása"
        snap="half"
        footer={
          <Button
            block
            variant="primary"
            onClick={() => {
              setMode(null);
              void apply(
                'Kategória',
                items
                  .filter((i) => i.category_id !== cat)
                  .map((i) => ({
                    type: 'item.update',
                    payload: { id: i.id, base: { category_id: i.category_id }, patch: { category_id: cat } },
                  })),
              );
            }}
          >
            Alkalmazás
          </Button>
        }
      >
        <CategorySelect aria-label="Kategória" value={cat} onChange={setCat} />
      </Sheet>
      <Sheet
        open={mode === 'tags'}
        onClose={() => setMode(null)}
        title="Címkék hozzáadása"
        snap="half"
        footer={
          <Button
            block
            variant="primary"
            disabled={!tags.length}
            onClick={() => {
              setMode(null);
              void apply(
                'Címkézés',
                items.map((i) => ({ type: 'item.tags', payload: { id: i.id, add: tags, remove: [] } })),
              );
            }}
          >
            Hozzáadás
          </Button>
        }
      >
        <TagPicker value={tags} onChange={setTags} />
      </Sheet>
    </div>
  );
}
