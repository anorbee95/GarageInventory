import { compareHu } from './collate';
import type { ErrorCode } from './errors';
import type { LayoutDraft } from './operations';
import type { Garage, LayoutObject, Location } from './types';

export const GRID_MM = 50;
export interface Rect {
  x: number;
  y: number;
  w: number;
  d: number;
}
type Placed = Pick<LayoutObject, 'x_mm' | 'y_mm' | 'width_mm' | 'depth_mm' | 'rotation'>;
type RoomSize = { width_mm: number; length_mm: number };

/** Alapterület: az x/y mindig a (már elforgatott) téglalap bal felső sarka, egész mm-ben. */
export function footprint(o: Placed): Rect {
  const turned = o.rotation === 90 || o.rotation === 270;
  return { x: o.x_mm, y: o.y_mm, w: turned ? o.depth_mm : o.width_mm, d: turned ? o.width_mm : o.depth_mm };
}
export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.d && b.y < a.y + a.d;
}
export function doorRect(
  o: Pick<LayoutObject, 'wall' | 'x_mm' | 'y_mm' | 'width_mm'>,
  room: RoomSize,
  t = 60,
): Rect {
  switch (o.wall) {
    case 'left':
      return { x: 0, y: o.y_mm, w: t, d: o.width_mm };
    case 'right':
      return { x: room.width_mm - t, y: o.y_mm, w: t, d: o.width_mm };
    case 'top':
      return { x: o.x_mm, y: 0, w: o.width_mm, d: t };
    default:
      return { x: o.x_mm, y: room.length_mm - t, w: o.width_mm, d: t };
  }
}
export const snap = (v: number, grid: number | null) => Math.round(grid ? Math.round(v / grid) * grid : v);

export interface LayoutProblem {
  code: ErrorCode;
  ids: string[];
}
export function validateLayout(l: LayoutDraft): LayoutProblem[] {
  const problems: LayoutProblem[] = [];
  const { room, objects } = l;
  const solid = objects.filter((o) => o.kind !== 'door');
  for (const o of objects) {
    const r = o.kind === 'door' ? doorRect(o, room) : footprint(o);
    if (
      r.x < 0 ||
      r.y < 0 ||
      r.x + r.w > room.width_mm ||
      r.y + r.d > room.length_mm ||
      (o.kind !== 'door' && o.height_mm > room.height_mm)
    )
      problems.push({ code: 'out_of_room', ids: [o.id] });
    if (o.kind === 'rack') {
      const s = [...o.shelves].sort((a, b) => a.level - b.level);
      const bad = s.some(
        (x, i) =>
          x.level !== i + 1 || x.height_mm <= (s[i - 1]?.height_mm ?? -1) || x.height_mm > o.height_mm,
      );
      if (s.length < 1 || s.length > 20 || bad) problems.push({ code: 'invalid_shelves', ids: [o.id] });
    }
  }
  solid.forEach((a, i) =>
    solid.slice(i + 1).forEach((b) => {
      if (overlaps(footprint(a), footprint(b))) problems.push({ code: 'layout_overlap', ids: [a.id, b.id] });
    }),
  );
  const seen = new Map<string, string>();
  for (const o of solid)
    for (const x of [o, ...o.shelves]) {
      const key = x.code.trim().toLowerCase();
      const other = seen.get(key);
      if (!key || other)
        problems.push({ code: key ? 'code_taken' : 'invalid_layout', ids: other ? [other, o.id] : [o.id] });
      seen.set(key, o.id);
    }
  return problems;
}

export function toDraft(garage: Garage, layout: LayoutObject[], locations: Location[]): LayoutDraft {
  const byId = new Map(locations.map((l) => [l.id, l]));
  return {
    room: {
      name: garage.name,
      width_mm: garage.room_width_mm,
      length_mm: garage.room_length_mm,
      height_mm: garage.room_height_mm,
      wall_color: garage.wall_color,
      floor_material: garage.floor_material,
    },
    objects: layout
      .map((o) => ({
        id: o.id,
        kind: o.kind,
        name: o.name,
        code: byId.get(o.id)?.code ?? '',
        wall: o.wall,
        x_mm: o.x_mm,
        y_mm: o.y_mm,
        width_mm: o.width_mm,
        depth_mm: o.depth_mm,
        height_mm: o.height_mm,
        rotation: o.rotation as 0 | 90 | 180 | 270,
        shelves: locations
          .filter((l) => l.kind === 'shelf' && l.parent_id === o.id)
          .map((l) => ({
            id: l.id,
            level: l.level ?? 1,
            height_mm: l.height_mm ?? 0,
            code: l.code,
            name: l.name,
          }))
          .sort((a, b) => a.level - b.level),
      }))
      .sort((a, b) => compareHu(a.code, b.code)),
  };
}

/** Az állvány elé állás pontja (a nyitott oldal előtt). */
export function accessPoint(o: Placed, distance = 350): { x: number; y: number } {
  const r = footprint(o);
  const cx = r.x + r.w / 2;
  const cy = r.y + r.d / 2;
  if (o.rotation === 90) return { x: r.x + r.w + distance, y: cy };
  if (o.rotation === 270) return { x: r.x - distance, y: cy };
  if (o.rotation === 180) return { x: cx, y: r.y - distance };
  return { x: cx, y: r.y + r.d + distance };
}

/** Egyszerű járható út a bejárattól a célig 100 mm-es rácson (szélességi keresés). Null, ha nincs út. */
export function findPath(
  l: LayoutDraft,
  targetId: string,
  clearance = 150,
): { x: number; y: number }[] | null {
  const cell = 100;
  const { room } = l;
  const door = l.objects.find((o) => o.kind === 'door');
  const target = l.objects.find((o) => o.id === targetId);
  if (!door || !target) return null;
  const cols = Math.max(1, Math.floor(room.width_mm / cell));
  const rows = Math.max(1, Math.floor(room.length_mm / cell));
  const obstacles = l.objects
    .filter((o) => o.kind !== 'door' && o.kind !== 'floor')
    .map(footprint)
    .map((r) => ({ x: r.x - clearance, y: r.y - clearance, w: r.w + 2 * clearance, d: r.d + 2 * clearance }));
  const free = (c: number, r: number) => {
    const p = { x: (c + 0.5) * cell, y: (r + 0.5) * cell };
    return !obstacles.some((o) => p.x > o.x && p.x < o.x + o.w && p.y > o.y && p.y < o.y + o.d);
  };
  const clamp = (v: number, max: number) => Math.max(0, Math.min(max - 1, Math.floor(v / cell)));
  const dr = doorRect(door, room);
  const inward = { left: [1, 0], right: [-1, 0], top: [0, 1], bottom: [0, -1] }[door.wall ?? 'left'] as [
    number,
    number,
  ];
  const start = { x: dr.x + dr.w / 2 + inward[0] * 200, y: dr.y + dr.d / 2 + inward[1] * 200 };
  const goal = accessPoint(target);
  if (goal.x < 0 || goal.y < 0 || goal.x > room.width_mm || goal.y > room.length_mm) return null;
  const s = clamp(start.y, rows) * cols + clamp(start.x, cols);
  const g = clamp(goal.y, rows) * cols + clamp(goal.x, cols);
  if (!free(g % cols, Math.floor(g / cols))) return null;
  const prev = new Map<number, number>([[s, -1]]);
  const queue = [s];
  for (let i = 0; i < queue.length && !prev.has(g); i++) {
    const n = queue[i]!;
    const c = n % cols;
    const r = Math.floor(n / cols);
    for (const [dc, drr] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nc = c + dc;
      const nr = r + drr;
      const m = nr * cols + nc;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows || prev.has(m) || !free(nc, nr)) continue;
      prev.set(m, n);
      queue.push(m);
    }
  }
  if (!prev.has(g)) return null;
  const pts: { x: number; y: number }[] = [];
  for (let n = g; n !== -1; n = prev.get(n)!)
    pts.unshift({ x: ((n % cols) + 0.5) * cell, y: (Math.floor(n / cols) + 0.5) * cell });
  // Egyenes szakaszok összevonása.
  return [
    { x: dr.x + dr.w / 2, y: dr.y + dr.d / 2 },
    ...pts.filter((p, i) => {
      const a = pts[i - 1];
      const b = pts[i + 1];
      return !a || !b || !((a.x === p.x && p.x === b.x) || (a.y === p.y && p.y === b.y));
    }),
  ];
}
