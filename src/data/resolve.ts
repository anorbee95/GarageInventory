import type { Operation, SimpleOp } from '@/domain/operations';
import type { OutboxEntry } from './db';

/** Ellenművelet a biztonságosan visszafordítható műveletekhez. A végleges törlés szándékosan nem ilyen. */
export function inverse(op: Operation): Operation | null {
  switch (op.type) {
    case 'stock.adjust':
      return { type: op.type, payload: { ...op.payload, delta: -op.payload.delta } };
    case 'stock.move':
      return { type: op.type, payload: { ...op.payload, from: op.payload.to, to: op.payload.from } };
    case 'item.archive':
      return { type: op.type, payload: { ...op.payload, archived: !op.payload.archived } };
    case 'item.tags':
      return {
        type: op.type,
        payload: { id: op.payload.id, add: op.payload.remove, remove: op.payload.add },
      };
    case 'item.update':
      return {
        type: op.type,
        payload: { id: op.payload.id, base: op.payload.patch, patch: op.payload.base },
      };
    case 'container.move':
      return {
        type: op.type,
        payload: { id: op.payload.id, base_parent: op.payload.to, to: op.payload.base_parent },
      };
    case 'favorite.set':
      return { type: op.type, payload: { ...op.payload, on: !op.payload.on } };
    case 'batch': {
      const back = op.payload.ops.map(inverse);
      return back.every((b) => b !== null)
        ? { type: 'batch', payload: { label: op.payload.label, ops: back.reverse() as SimpleOp[] } }
        : null;
    }
    default:
      return null;
  }
}

export interface Fix {
  quantity?: number;
  code?: string;
  locationId?: string;
}
/** „Saját megtartása”: ugyanaz a szándék a friss szerverállapotra építve. Null, ha ehhez nincs értelmes javítás. */
export function rebuild(e: Pick<OutboxEntry, 'op' | 'code' | 'detail'>, fix: Fix = {}): Operation | null {
  const d = e.detail ?? {};
  const one = (op: SimpleOp): SimpleOp | null => {
    switch (e.code) {
      case 'field_conflict': {
        if (!('base' in op.payload)) return op;
        const server = Object.fromEntries(
          Object.entries(d.fields as Record<string, { server: unknown }>).map(([k, v]) => [
            k,
            v.server ?? null,
          ]),
        );
        return { ...op, payload: { ...op.payload, base: { ...op.payload.base, ...server } } } as SimpleOp;
      }
      case 'quantity_conflict':
        if (
          op.type !== 'stock.correct' ||
          op.payload.item_id !== d.item_id ||
          op.payload.location_id !== d.location_id
        )
          return op;
        return { ...op, payload: { ...op.payload, expected: d.server as number } };
      case 'container_moved':
        return op.type === 'container.move'
          ? { ...op, payload: { ...op.payload, base_parent: d.server_parent as string } }
          : op;
      case 'version_conflict':
        return 'base_version' in op.payload
          ? ({ ...op, payload: { ...op.payload, base_version: d.server_version } } as SimpleOp)
          : op;
      case 'deleted_on_server':
        return 'base_version' in op.payload
          ? ({ ...op, payload: { ...op.payload, base_version: 0 } } as SimpleOp)
          : op;
      case 'layout_conflict':
        return op.type === 'layout.save'
          ? { ...op, payload: { ...op.payload, base_layout_version: d.server_version as number } }
          : op;
      case 'stocktake_conflict': {
        if (op.type !== 'stocktake.finish') return op;
        const lines = d.lines as { line_id: string; server: number | null }[];
        if (lines.some((l) => l.server === null)) return null; // törölt tárgy vagy hely: a sort előbb ki kell venni a számolásból
        return {
          ...op,
          payload: {
            ...op.payload,
            overrides: {
              ...op.payload.overrides,
              ...Object.fromEntries(lines.map((l) => [l.line_id, l.server!])),
            },
          },
        };
      }
      case 'insufficient_stock': {
        const q = fix.quantity;
        if (!q || q < 1 || q > Number(d.available)) return null;
        if (
          op.type === 'stock.adjust' &&
          op.payload.item_id === d.item_id &&
          op.payload.location_id === d.location_id
        )
          return { ...op, payload: { ...op.payload, delta: -q } };
        if (op.type === 'stock.move' && op.payload.item_id === d.item_id && op.payload.from === d.location_id)
          return { ...op, payload: { ...op.payload, quantity: q } };
        if (op.type === 'allocation.create' && op.payload.item_id === d.item_id)
          return { ...op, payload: { ...op.payload, quantity: q } };
        return op;
      }
      case 'return_too_many':
        return op.type === 'allocation.return' && fix.quantity
          ? { ...op, payload: { ...op.payload, quantity: fix.quantity } }
          : null;
      case 'code_taken':
        if (!fix.code) return null;
        if (op.type === 'container.create') return { ...op, payload: { ...op.payload, code: fix.code } };
        return op.type === 'container.update'
          ? { ...op, payload: { ...op.payload, patch: { ...op.payload.patch, code: fix.code } } }
          : null;
      case 'location_deleted': {
        const to = fix.locationId;
        const gone = d.location_id;
        if (!to) return null;
        if (op.type === 'item.create')
          return {
            ...op,
            payload: {
              ...op.payload,
              stock: op.payload.stock.map((s) => (s.location_id === gone ? { ...s, location_id: to } : s)),
            },
          };
        if (op.type === 'stock.move' && op.payload.to === gone)
          return { ...op, payload: { ...op.payload, to } };
        if (op.type === 'container.create' && op.payload.parent_id === gone)
          return { ...op, payload: { ...op.payload, parent_id: to } };
        if (op.type === 'container.move' && op.payload.to === gone)
          return { ...op, payload: { ...op.payload, to } };
        if (op.type === 'allocation.return' && op.payload.to === gone)
          return { ...op, payload: { ...op.payload, to } };
        if (op.type === 'stock.adjust' && op.payload.location_id === gone && op.payload.delta > 0)
          return { ...op, payload: { ...op.payload, location_id: to } };
        return op;
      }
      case 'operation_expired':
        return op;
      default:
        return null;
    }
  };
  if (e.op.type !== 'batch') return one(e.op);
  const ops = e.op.payload.ops.map(one);
  return ops.every((o) => o !== null)
    ? { type: 'batch', payload: { ...e.op.payload, ops: ops as SimpleOp[] } }
    : null;
}
export type FixKind = 'none' | 'quantity' | 'code' | 'location' | 'impossible';
export function fixKind(e: Pick<OutboxEntry, 'op' | 'code' | 'detail'>): FixKind {
  if (e.code === 'insufficient_stock') return Number(e.detail?.available) > 0 ? 'quantity' : 'impossible';
  if (e.code === 'return_too_many') return 'quantity';
  if (e.code === 'code_taken') return e.op.type === 'layout.save' ? 'impossible' : 'code';
  if (e.code === 'location_deleted') return 'location';
  return rebuild(e) ? 'none' : 'impossible';
}
