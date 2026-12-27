import type { Inventory } from './inventory';
import type { SimpleOp } from './operations';
import type { Location } from './types';
import { nextCode } from './reducer';

/** [név, darab, kategória, polc sorszáma, doboz?] – kitalált adatok. */
const ITEMS: [string, number, string, number, 0 | 1][] = [
  ['Csavarhúzó készlet', 2, 'Szerszámok', 0, 0],
  ['Kalapács', 1, 'Szerszámok', 0, 0],
  ['Villáskulcs 13 mm', 3, 'Szerszámok', 0, 0],
  ['Akkus fúrógép', 1, 'Gépek', 1, 0],
  ['Dekopírfűrész', 1, 'Gépek', 1, 0],
  ['Facsavar 4×40', 150, 'Csavarok', 2, 1],
  ['Tipli 8 mm', 80, 'Csavarok', 2, 1],
  ['LED izzó E27', 6, 'Villamosság', 3, 0],
  ['Hosszabbító 10 m', 2, 'Kábelek', 3, 0],
  ['HDMI kábel', 4, 'Kábelek', 3, 0],
  ['Ablakmosó folyadék', 3, 'Autós', 5, 0],
  ['Téli gumi', 4, 'Autós', 5, 0],
  ['Virágföld 20 l', 2, 'Kertészet', 6, 0],
  ['Ásó', 1, 'Kertészet', 6, 0],
  ['Fehér falfesték 5 l', 2, 'Festés', 7, 0],
  ['Ecset 50 mm', 5, 'Festés', 7, 0],
  ['Focilabda', 2, 'Sport', 8, 0],
  ['Karácsonyi díszek', 40, 'Szezonális', 9, 1],
  ['Felmosóvödör', 1, 'Tisztítás', 10, 0],
  ['Építőkocka', 1, 'Gyerekholmik', 11, 0],
];
export function demoOperations(inv: Inventory, id: () => string): SimpleOp[] {
  const places = inv
    .storages()
    .filter((l) => ['shelf', 'floor', 'cabinet', 'workbench', 'virtual'].includes(l.kind));
  const shelves = places.filter((l) => l.kind === 'shelf');
  const at = (n: number): Location => (shelves.length ? shelves[(n * 3) % shelves.length]! : places[0]!);
  const cat = (n: string) => inv.data.categories.find((c) => c.name === n)?.id ?? null;
  const ops: SimpleOp[] = [];
  const boxes = new Map<number, string>();
  const codes = inv.data.locations.map((l) => l.code);
  for (const [name, quantity, category, place, boxed] of ITEMS) {
    let location_id = at(place).id;
    if (boxed) {
      let box = boxes.get(place);
      if (!box) {
        box = id();
        boxes.set(place, box);
        const code = nextCode(codes);
        codes.push(code);
        ops.push({
          type: 'container.create',
          payload: {
            id: box,
            parent_id: location_id,
            name: category === 'Szezonális' ? 'Karácsony' : 'Csavaros doboz',
            code,
            auto_code: true,
            container_type: 'plastic',
            color: category === 'Szezonális' ? '#EF4444' : '#3B82F6',
            icon: 'box',
            note: 'Demó',
            is_demo: true,
          },
        });
      }
      location_id = box;
    }
    ops.push({
      type: 'item.create',
      payload: {
        id: id(),
        name,
        category_id: cat(category),
        note: 'Demó',
        purchase_date: null,
        condition: 'good',
        icon_override: null,
        color_override: null,
        model_override: null,
        size_hint: 'M',
        custom: {},
        tag_ids: [],
        is_demo: true,
        stock: [{ location_id, quantity }],
      },
    });
  }
  return ops;
}
/** Csak demóként jelölt rekordok. Az a demódoboz, amelybe saját tárgy került, megmarad. */
export function removeDemo(inv: Inventory): { ops: SimpleOp[]; keptBoxes: number; loans: number } {
  const blocked = inv.data.items.filter((i) => i.is_demo && inv.allocated(i.id, 'loan') > 0);
  const skip = new Set(blocked.map((i) => i.id));
  const gone = new Set(inv.data.items.filter((i) => i.is_demo && !skip.has(i.id)).map((i) => i.id));
  const boxes = inv.data.locations.filter((l) => l.kind === 'container' && l.is_demo);
  const free = boxes.filter((b) =>
    [...inv.subtree(b.id)].every(
      (x) =>
        (inv.location.get(x)?.is_demo ?? false) &&
        (inv.stockByLocation.get(x) ?? []).every((s) => gone.has(s.item_id)) &&
        !inv.data.allocations.some((a) => !a.closed_at && a.location_id === x && !gone.has(a.item_id)),
    ),
  );
  const deep = [...free].sort((a, b) => inv.ancestors(b.id).length - inv.ancestors(a.id).length);
  return {
    ops: [
      ...[...gone].map((id): SimpleOp => ({ type: 'item.delete', payload: { id } })),
      ...deep.map((b): SimpleOp => ({ type: 'container.delete', payload: { id: b.id } })),
    ],
    keptBoxes: boxes.length - free.length,
    loans: blocked.length,
  };
}
