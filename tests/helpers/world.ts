import type { Snapshot } from '@/data/api';
import { Inventory } from '@/domain/inventory';
import type { Operation, SimpleOp } from '@/domain/operations';
import { applyOperation } from '@/domain/reducer';
import { MemoryStore, OverlayStore } from '@/domain/store';
import { defaultTemplate } from '@/domain/templates';
import type { Category } from '@/domain/types';

export const id = (): string => crypto.randomUUID();
const blank = {
  category_id: null,
  note: '',
  purchase_date: null,
  condition: null,
  icon_override: null,
  color_override: null,
  model_override: null,
  size_hint: 'M' as const,
  custom: {},
  tag_ids: [],
};
export const itemOp = (
  name: string,
  location_id: string,
  quantity = 1,
  extra: object = {},
): Extract<SimpleOp, { type: 'item.create' }> => ({
  type: 'item.create',
  payload: { ...blank, id: id(), name, stock: [{ location_id, quantity }], ...extra },
});
export const boxOp = (
  parent_id: string,
  code: string,
  extra: object = {},
): Extract<SimpleOp, { type: 'container.create' }> => ({
  type: 'container.create',
  payload: {
    id: id(),
    parent_id,
    name: `Doboz ${code}`,
    code,
    auto_code: false,
    container_type: 'plastic',
    color: '#112233',
    icon: 'package',
    note: '',
    ...extra,
  },
});

/** Alapsablonnal feltöltött garázs memóriában. */
export async function world() {
  const s = new MemoryStore();
  const template = defaultTemplate(id);
  await s.put('garage', {
    id: id(),
    name: 'G',
    layout_version: 1,
    room_width_mm: 2500,
    room_length_mm: 4000,
    room_height_mm: 2500,
    wall_color: '#2A323D',
    floor_material: 'concrete',
    created_at: '2026-01-01T00:00:00Z',
  });
  await s.put('location', {
    id: id(),
    parent_id: null,
    kind: 'virtual',
    code: 'VAR',
    name: 'Elhelyezésre vár',
    is_demo: false,
    version: 1,
    level: null,
    height_mm: null,
    container_type: null,
    color: null,
    icon: null,
    note: null,
  });
  const cats: Category[] = ['Szerszámok', 'Kábelek', 'Egyéb'].map((name, i) => ({
    id: id(),
    parent_id: null,
    name,
    icon: 'wrench',
    color: '#F59E0B',
    position: i + 1,
    version: 1,
  }));
  for (const c of cats) await s.put('category', c);
  let n = 0;
  const run = async (op: Operation) => {
    const o = new OverlayStore(s);
    n++;
    await applyOperation(o, op, {
      userId: 'u1',
      now: new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString(),
      opId: `op${n}`,
    });
    await o.flush();
  };
  await run({ type: 'layout.save', payload: { ...template, base_layout_version: 1 } });
  const locs = await s.all('location');
  const loc = (code: string) => locs.find((l) => l.code === code)!.id;
  const inv = async () =>
    new Inventory({
      items: await s.all('item'),
      stock: await s.all('stock'),
      locations: await s.all('location'),
      categories: await s.all('category'),
      tags: await s.all('tag'),
      fields: await s.all('field'),
      allocations: await s.all('allocation'),
      favorites: new Set((await s.all('favorite')).map((f) => f.id)),
    });
  const qty = async (item: string, code: string) => (await s.get('stock', `${item}:${loc(code)}`))?.quantity;
  const snapshot = async (seq = 1): Promise<Snapshot> => ({
    seq,
    role: 'owner',
    entities: Object.fromEntries(
      await Promise.all([...s.data.keys()].map(async (e) => [e, await s.all(e)] as const)),
    ) as Snapshot['entities'],
  });
  return { s, run, loc, inv, qty, cats, template, snapshot };
}
