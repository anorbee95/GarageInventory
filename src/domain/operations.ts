import { z } from 'zod';

const uuid = z.guid();
const color = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
const mm = z.number().int();
const isoDate = z.iso.date();
export const MAX_QUANTITY = 1_000_000;
const quantity = z.number().int().min(0).max(MAX_QUANTITY);
const positive = z.number().int().min(1).max(MAX_QUANTITY);
const condition = z.enum(['new', 'good', 'used', 'needs_repair', 'broken']);
const containerType = z.enum(['plastic', 'cardboard', 'toolbox', 'organizer', 'other']);
const custom = z.record(uuid, z.string().max(500));
const name = (max: number) => z.string().trim().min(1).max(max);

const itemFields = z.object({
  name: name(120),
  category_id: uuid.nullable(),
  note: z.string().max(4000),
  purchase_date: isoDate.nullable(),
  condition: condition.nullable(),
  icon_override: z.string().max(40).nullable(),
  color_override: color.nullable(),
  model_override: z.string().max(40).nullable(),
  size_hint: z.enum(['S', 'M', 'L']),
  custom,
});
const containerFields = z.object({
  name: name(80),
  code: name(24),
  container_type: containerType,
  color,
  icon: z.string().min(1).max(40),
  note: z.string().max(2000),
});
const allocationFields = z.object({
  kind: z.enum(['loan', 'in_use', 'missing']),
  person: z.string().max(80),
  note: z.string().max(1000),
  due_date: isoDate.nullable(),
});
const shelf = z.object({
  id: uuid,
  level: z.number().int().min(1).max(20),
  height_mm: mm.min(0).max(10000),
  code: name(24),
  name: name(80),
});
const layoutObject = z.object({
  id: uuid,
  kind: z.enum(['rack', 'door', 'workbench', 'cabinet', 'floor']),
  name: name(80),
  code: z.string().trim().max(24),
  wall: z.enum(['left', 'right', 'top', 'bottom']).nullable(),
  x_mm: mm.min(0),
  y_mm: mm.min(0),
  width_mm: mm.min(50).max(20000),
  depth_mm: mm.min(10).max(20000),
  height_mm: mm.min(0).max(10000),
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
  shelves: z.array(shelf),
});
export const layoutSchema = z.object({
  room: z.object({
    name: name(80),
    width_mm: mm.min(1000).max(50000),
    length_mm: mm.min(1000).max(50000),
    height_mm: mm.min(1500).max(10000),
    wall_color: color,
    floor_material: z.enum(['concrete', 'epoxy', 'tile', 'wood']),
  }),
  objects: z.array(layoutObject).max(100),
});
const stocktakeLine = z.object({
  id: uuid,
  item_id: uuid,
  location_id: uuid,
  expected: quantity,
  counted: quantity.nullable().optional(),
});

/** Egyetlen forrás a kliens által kiadható műveletek alakjára. A szerver ugyanezeket önállóan is ellenőrzi. */
export const operationSchemas = {
  'item.create': itemFields.extend({
    id: uuid,
    tag_ids: z.array(uuid),
    is_demo: z.boolean().optional(),
    stock: z.array(z.object({ location_id: uuid, quantity })).min(1),
  }),
  'item.update': z.object({ id: uuid, base: itemFields.partial(), patch: itemFields.partial() }),
  'item.tags': z.object({ id: uuid, add: z.array(uuid), remove: z.array(uuid) }),
  'item.archive': z.object({ id: uuid, archived: z.boolean() }),
  'item.delete': z.object({ id: uuid }),
  'history.clear': z.object({ item_id: uuid }),
  'stock.adjust': z.object({
    item_id: uuid,
    location_id: uuid,
    delta: z
      .number()
      .int()
      .min(-MAX_QUANTITY)
      .max(MAX_QUANTITY)
      .refine((n) => n !== 0),
  }),
  'stock.correct': z.object({
    item_id: uuid,
    location_id: uuid,
    expected: quantity,
    quantity,
    reason: z.string().max(200).nullable(),
  }),
  'stock.move': z.object({ item_id: uuid, from: uuid, to: uuid, quantity: positive }),
  'allocation.create': allocationFields.extend({
    id: uuid,
    item_id: uuid,
    location_id: uuid,
    quantity: positive,
    start_date: isoDate,
  }),
  'allocation.update': z.object({
    id: uuid,
    base: allocationFields.partial(),
    patch: allocationFields.partial(),
  }),
  'allocation.return': z.object({ id: uuid, quantity: positive, to: uuid }),
  'container.create': containerFields.extend({
    id: uuid,
    parent_id: uuid,
    auto_code: z.boolean(),
    is_demo: z.boolean().optional(),
  }),
  'container.update': z.object({
    id: uuid,
    base: containerFields.partial(),
    patch: containerFields.partial(),
  }),
  'container.move': z.object({ id: uuid, base_parent: uuid, to: uuid }),
  'container.delete': z.object({ id: uuid }),
  'layout.save': layoutSchema.extend({ base_layout_version: z.number().int() }),
  'category.save': z.object({
    id: uuid,
    base_version: z.number().int().min(0),
    parent_id: uuid.nullable(),
    name: name(60),
    icon: z.string().min(1).max(40),
    color,
    position: z.number().int(),
  }),
  'category.reorder': z.object({ ids: z.array(uuid) }),
  'category.delete': z.object({ id: uuid, reassign_to: uuid.nullable() }),
  'tag.save': z.object({ id: uuid, base_version: z.number().int().min(0), name: name(40), color }),
  'tag.delete': z.object({ id: uuid }),
  'field.save': z.object({
    id: uuid,
    base_version: z.number().int().min(0),
    category_id: uuid.nullable(),
    name: name(60),
    position: z.number().int(),
  }),
  'field.delete': z.object({ id: uuid }),
  'stocktake.start': z.object({
    id: uuid,
    name: name(120),
    scope_location_ids: z.array(uuid).min(1),
    lines: z.array(stocktakeLine),
  }),
  'stocktake.line': stocktakeLine.extend({ stocktake_id: uuid }),
  'stocktake.count': z.object({ id: uuid, counted: quantity.nullable() }),
  'stocktake.finish': z.object({ id: uuid, overrides: z.record(uuid, quantity).optional() }),
  'stocktake.cancel': z.object({ id: uuid }),
  'favorite.set': z.object({ item_id: uuid, on: z.boolean() }),
  'prefs.set': z.object({ patch: z.record(z.string(), z.unknown()) }),
} as const;

type Schemas = typeof operationSchemas;
export type SimpleOp = { [K in keyof Schemas]: { type: K; payload: z.infer<Schemas[K]> } }[keyof Schemas];
export type SimpleOpType = SimpleOp['type'];
export type OpPayload<K extends SimpleOpType> = z.infer<Schemas[K]>;
export interface BatchOp {
  type: 'batch';
  payload: { label: string; ops: SimpleOp[] };
}
export type Operation = SimpleOp | BatchOp;
export type LayoutDraft = z.infer<typeof layoutSchema>;
export type LayoutDraftObject = LayoutDraft['objects'][number];
export const MAX_BATCH = 1000;

export function parseOperation(op: Operation): Operation {
  if (op.type === 'batch') {
    if (op.payload.ops.length < 1 || op.payload.ops.length > MAX_BATCH) throw new Error('batch_size');
    return {
      type: 'batch',
      payload: { label: op.payload.label, ops: op.payload.ops.map((o) => parseOperation(o) as SimpleOp) },
    };
  }
  return { type: op.type, payload: operationSchemas[op.type].parse(op.payload) } as SimpleOp;
}

/**
 * Erőforráskulcsok a függőségi gráfhoz. Egy művelet akkor függ egy korábbitól, ha olyat olvas vagy ír, amit az írt.
 * Így egy ütköző névmódosítás nem blokkolja ugyanannak a tárgynak a készletváltozását.
 */
export function operationKeys(op: Operation): { reads: string[]; writes: string[] } {
  const reads: string[] = [];
  const writes: string[] = [];
  const fields = (p: string, patch: object) => writes.push(...Object.keys(patch).map((k) => `${p}.${k}`));
  switch (op.type) {
    case 'batch':
      for (const o of op.payload.ops) {
        const k = operationKeys(o);
        reads.push(...k.reads);
        writes.push(...k.writes);
      }
      break;
    case 'item.create':
      writes.push(
        `item:${op.payload.id}`,
        ...op.payload.stock.map((s) => `stock:${op.payload.id}:${s.location_id}`),
      );
      reads.push(
        ...op.payload.stock.map((s) => `loc:${s.location_id}`),
        ...op.payload.tag_ids.map((t) => `tag:${t}`),
      );
      if (op.payload.category_id) reads.push(`cat:${op.payload.category_id}`);
      break;
    case 'item.update':
      reads.push(`item:${op.payload.id}`);
      if (op.payload.patch.category_id) reads.push(`cat:${op.payload.patch.category_id}`);
      fields(`item:${op.payload.id}`, op.payload.patch);
      break;
    case 'item.tags':
      reads.push(`item:${op.payload.id}`, ...op.payload.add.map((t) => `tag:${t}`));
      break;
    case 'item.archive':
      reads.push(`item:${op.payload.id}`);
      writes.push(`item:${op.payload.id}.archived`);
      break;
    case 'item.delete':
      reads.push(`item:${op.payload.id}`);
      writes.push(`item:${op.payload.id}`);
      break;
    case 'history.clear':
      reads.push(`item:${op.payload.item_id}`);
      break;
    case 'stock.adjust':
    case 'stock.correct':
      reads.push(`item:${op.payload.item_id}`, `loc:${op.payload.location_id}`);
      writes.push(`stock:${op.payload.item_id}:${op.payload.location_id}`);
      break;
    case 'stock.move':
      reads.push(`item:${op.payload.item_id}`, `loc:${op.payload.from}`, `loc:${op.payload.to}`);
      writes.push(
        `stock:${op.payload.item_id}:${op.payload.from}`,
        `stock:${op.payload.item_id}:${op.payload.to}`,
      );
      break;
    case 'allocation.create':
      reads.push(`item:${op.payload.item_id}`, `loc:${op.payload.location_id}`);
      writes.push(`stock:${op.payload.item_id}:${op.payload.location_id}`, `alloc:${op.payload.id}`);
      break;
    case 'allocation.update':
      reads.push(`alloc:${op.payload.id}`);
      break;
    case 'allocation.return':
      reads.push(`alloc:${op.payload.id}`, `loc:${op.payload.to}`);
      writes.push(`alloc:${op.payload.id}`);
      break;
    case 'container.create':
      reads.push(`loc:${op.payload.parent_id}`);
      writes.push(`loc:${op.payload.id}`);
      break;
    case 'container.update':
      reads.push(`loc:${op.payload.id}`);
      fields(`loc:${op.payload.id}`, op.payload.patch);
      break;
    case 'container.move':
      reads.push(`loc:${op.payload.id}`, `loc:${op.payload.to}`);
      writes.push(`loc:${op.payload.id}.parent`);
      break;
    case 'container.delete':
      reads.push(`loc:${op.payload.id}`);
      writes.push(`loc:${op.payload.id}`);
      break;
    case 'layout.save':
      reads.push('layout');
      writes.push(
        'layout',
        ...op.payload.objects.flatMap((o) => [`loc:${o.id}`, ...o.shelves.map((s) => `loc:${s.id}`)]),
      );
      break;
    case 'category.save':
      if (op.payload.parent_id) reads.push(`cat:${op.payload.parent_id}`);
      reads.push(`cat:${op.payload.id}`);
      writes.push(`cat:${op.payload.id}`);
      break;
    case 'category.reorder':
      reads.push(...op.payload.ids.map((i) => `cat:${i}`));
      break;
    case 'category.delete':
      reads.push(`cat:${op.payload.id}`);
      if (op.payload.reassign_to) reads.push(`cat:${op.payload.reassign_to}`);
      writes.push(`cat:${op.payload.id}`);
      break;
    case 'tag.save':
    case 'tag.delete':
      reads.push(`tag:${op.payload.id}`);
      writes.push(`tag:${op.payload.id}`);
      break;
    case 'field.save':
    case 'field.delete':
      reads.push(`field:${op.payload.id}`);
      writes.push(`field:${op.payload.id}`);
      break;
    case 'stocktake.start':
      writes.push(`take:${op.payload.id}`, ...op.payload.lines.map((l) => `line:${l.id}`));
      reads.push(...op.payload.lines.flatMap((l) => [`item:${l.item_id}`, `loc:${l.location_id}`]));
      break;
    case 'stocktake.line':
      reads.push(
        `take:${op.payload.stocktake_id}`,
        `item:${op.payload.item_id}`,
        `loc:${op.payload.location_id}`,
      );
      writes.push(`line:${op.payload.id}`);
      break;
    case 'stocktake.count':
      reads.push(`line:${op.payload.id}`);
      break;
    case 'stocktake.finish':
    case 'stocktake.cancel':
      reads.push(`take:${op.payload.id}`);
      writes.push(`take:${op.payload.id}`);
      break;
    case 'favorite.set':
      reads.push(`item:${op.payload.item_id}`);
      break;
    case 'prefs.set':
      break;
  }
  return { reads: [...new Set(reads)], writes: [...new Set(writes)] };
}

export function dependsOn(op: Operation, earlier: Operation): boolean {
  const mine = operationKeys(op);
  const theirs = new Set(operationKeys(earlier).writes);
  return [...mine.reads, ...mine.writes].some((k) => theirs.has(k));
}
