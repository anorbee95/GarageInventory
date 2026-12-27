import type { LayoutDraft, LayoutDraftObject } from './operations';

export type NewId = () => string;
const ROOM = { wall_color: '#2A323D', floor_material: 'concrete' as const };

export function newRack(
  id: NewId,
  code: string,
  name: string,
  p: Partial<LayoutDraftObject> = {},
): LayoutDraftObject {
  return {
    id: id(),
    kind: 'rack',
    code,
    name,
    wall: null,
    x_mm: 0,
    y_mm: 0,
    width_mm: 900,
    depth_mm: 400,
    height_mm: 2000,
    rotation: 0,
    shelves: Array.from({ length: 5 }, (_, i) => ({
      id: id(),
      level: i + 1,
      height_mm: 200 + i * 400,
      code: `${code}-P${i + 1}`,
      name: `${i + 1}. polc`,
    })),
    ...p,
  };
}

/** A specifikáció alapsablonja. Az ajtóméret, az állványköz és az állványmagasság feltételezett, szerkeszthető érték. */
export function defaultTemplate(id: NewId, name = 'Saját garázs'): LayoutDraft {
  const left = [1100, 2100, 3100].map((y, i) =>
    newRack(id, `B${i + 1}`, `Bal ${i + 1}`, { x_mm: 0, y_mm: y, rotation: 90 }),
  );
  const right = [150, 1100, 2050, 3000].map((y, i) =>
    newRack(id, `J${i + 1}`, `Jobb ${i + 1}`, { x_mm: 2100, y_mm: y, rotation: 270 }),
  );
  return {
    room: { ...ROOM, name, width_mm: 2500, length_mm: 4000, height_mm: 2500 },
    objects: [
      {
        id: id(),
        kind: 'door',
        code: '',
        name: 'Ajtó',
        wall: 'left',
        x_mm: 0,
        y_mm: 200,
        width_mm: 800,
        depth_mm: 60,
        height_mm: 2000,
        rotation: 0,
        shelves: [],
      },
      ...left,
      ...right,
    ],
  };
}
export function emptyTemplate(name = 'Saját garázs', width_mm = 3000, length_mm = 5000): LayoutDraft {
  return { room: { ...ROOM, name, width_mm, length_mm, height_mm: 2500 }, objects: [] };
}
/** Üres szerkezeti másolat új azonosítókkal; tartalmat nem másol. */
export function duplicateObject(o: LayoutDraftObject, id: NewId, code: string): LayoutDraftObject {
  return {
    ...o,
    id: id(),
    code,
    name: `${o.name} másolata`.slice(0, 80),
    shelves: o.shelves.map((s) => ({ ...s, id: id(), code: `${code}-P${s.level}` })),
  };
}
export function freeCode(prefix: string, taken: Iterable<string>): string {
  const used = new Set([...taken].map((c) => c.toLowerCase()));
  let n = 1;
  while (used.has(`${prefix}${n}`.toLowerCase())) n++;
  return `${prefix}${n}`;
}
