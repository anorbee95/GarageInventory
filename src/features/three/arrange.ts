import { footprint } from '@/domain/geometry';
import type { Inventory } from '@/domain/inventory';
import type { LayoutDraft, LayoutDraftObject } from '@/domain/operations';
import type { Item, Location } from '@/domain/types';
import { modelFor, type ModelName } from './models';

export type Vec3 = [number, number, number];
/** A jelenet méterben számol: x = alaprajz x, z = alaprajz y, y = magasság. */
export interface Frame {
  center: Vec3;
  rotY: number;
  w: number;
  d: number;
  h: number;
}
export interface PlacedBox {
  location: Location;
  pos: Vec3;
  rotY: number;
  size: Vec3;
  color: string;
}
export interface PlacedItem {
  item: Item;
  quantity: number;
  locationId: string;
  pos: Vec3;
  rotY: number;
  scale: number;
  color: string;
  model: ModelName;
}
export interface Surface {
  id: string;
  parent: string;
  frame: Frame;
  y: number;
  clear: number;
}
export function frameOf(o: LayoutDraftObject): Frame {
  const r = footprint(o);
  return {
    center: [(r.x + r.w / 2) / 1000, 0, (r.y + r.d / 2) / 1000],
    rotY: (o.rotation * Math.PI) / 180,
    w: o.width_mm / 1000,
    d: o.depth_mm / 1000,
    h: o.height_mm / 1000,
  };
}
export function toWorld(f: Frame, [x, y, z]: Vec3): Vec3 {
  const [s, c] = [Math.sin(f.rotY), Math.cos(f.rotY)];
  return [f.center[0] + x * c + z * s, f.center[1] + y, f.center[2] - x * s + z * c];
}
/** Minden felület, amelyre tárgy kerülhet: polcok, padlózóna, munkapad teteje, szekrény. */
export function surfaces(l: LayoutDraft): Surface[] {
  return l.objects.flatMap((o) => {
    const frame = frameOf(o);
    if (o.kind === 'rack')
      return o.shelves.map((s, i) => ({
        id: s.id,
        parent: o.id,
        frame,
        y: s.height_mm / 1000 + 0.015,
        clear: ((o.shelves[i + 1]?.height_mm ?? s.height_mm + 420) - s.height_mm) / 1000 - 0.05,
      }));
    if (o.kind === 'door') return [];
    return [{ id: o.id, parent: o.id, frame, y: o.kind === 'floor' ? 0.012 : frame.h + 0.005, clear: 0.5 }];
  });
}
export const SLOTS = 10;
/** Kameraátmenet hossza; csökkentett mozgás beállításnál azonnali. */
export const CAMERA_MS = 480;
const SIZE = { S: 0.6, M: 0.8, L: 1 };
/** Illusztratív elrendezés: tárgytípusonként egy modell, rendezett rácsban; a többlet számként jelenik meg. */
export function arrange(
  inv: Inventory,
  l: LayoutDraft,
): { boxes: PlacedBox[]; items: PlacedItem[]; overflow: Map<string, number> } {
  const boxes: PlacedBox[] = [];
  const items: PlacedItem[] = [];
  const overflow = new Map<string, number>();
  for (const s of surfaces(l)) {
    const containers = (inv.children.get(s.id) ?? []).filter((c) => c.kind === 'container');
    const contents = inv.contents(s.id);
    const all: ({ c: Location } | { i: Item; q: number })[] = [
      ...containers.map((c) => ({ c })),
      ...contents.map((x) => ({ i: x.item, q: x.quantity })),
    ];
    const n = Math.min(all.length, SLOTS);
    if (all.length > SLOTS) overflow.set(s.id, all.length - SLOTS);
    if (!n) continue;
    const rows = n > 4 ? 2 : 1;
    const cols = Math.max(2, Math.ceil(n / rows));
    const [cw, cd] = [(s.frame.w - 0.08) / cols, (s.frame.d - 0.04) / rows];
    all.slice(0, n).forEach((x, k) => {
      const [col, row] = [k % cols, Math.floor(k / cols)];
      const pos = toWorld(s.frame, [
        -s.frame.w / 2 + 0.04 + cw * (col + 0.5),
        s.y,
        s.frame.d / 2 - 0.02 - cd * (row + 0.5),
      ]);
      if ('c' in x)
        boxes.push({
          location: x.c,
          pos,
          rotY: s.frame.rotY,
          size: [cw * 0.86, Math.min(s.clear * 0.62, 0.26), cd * 0.86],
          color: x.c.color ?? '#F59E0B',
        });
      else
        items.push({
          item: x.i,
          quantity: x.q,
          locationId: s.id,
          pos,
          rotY: s.frame.rotY + 0.25,
          scale: Math.min(cw, cd * 1.3, s.clear) * 0.82 * SIZE[x.i.size_hint],
          color: inv.color(x.i),
          model: modelFor(inv, x.i),
        });
    });
  }
  return { boxes, items, overflow };
}
/** Melyik állvány/objektum tartalmazza a helyet, és melyik felületen van. */
export function anchorOf(inv: Inventory, locationId: string): { top: string; surface: string } | null {
  const up = inv.ancestors(locationId);
  const top = up[0];
  if (!top || top.kind === 'virtual') return null;
  return { top: top.id, surface: up[1]?.kind === 'shelf' ? up[1].id : top.id };
}
export interface CameraPose {
  position: Vec3;
  target: Vec3;
  fov: number;
  /** Közeli vágósík: a kamera és a vizsgált állvány közé eső tárgyakat nem rajzoljuk ki. */
  near?: number;
}
export type CameraMode = 'iso' | 'top' | 'perspective';
/** `aspect` = szélesség / magasság; álló telefonon távolabbról férne be a garázs. */
export function homePose(l: LayoutDraft, mode: CameraMode, aspect: number): CameraPose {
  const [w, d, h] = [l.room.width_mm / 1000, l.room.length_mm / 1000, l.room.height_mm / 1000];
  const radius = Math.hypot(w, d, h) / 2;
  const target: Vec3 = [w / 2, mode === 'top' ? 0 : h * 0.36, d / 2];
  const fov = mode === 'perspective' ? 48 : 20;
  const half = (fov * Math.PI) / 360;
  const dist = (radius * 0.98) / Math.sin(Math.min(half, Math.atan(Math.tan(half) * aspect)));
  const dir: Vec3 = mode === 'top' ? [0, 1, 0.001] : mode === 'iso' ? [0.62, 0.62, 0.72] : [0.35, 0.55, 0.95];
  const k = dist / Math.hypot(...dir);
  return { target, fov, position: [target[0] + dir[0] * k, target[1] + dir[1] * k, target[2] + dir[2] * k] };
}
/** Szabad távolság az objektum nyitott oldala előtt a következő objektumig vagy falig, méterben. */
export function freeDepth(l: LayoutDraft, o: LayoutDraftObject): number {
  const r = footprint(o);
  const side = o.rotation === 90 || o.rotation === 270;
  const forward = o.rotation === 0 || o.rotation === 90;
  const edge = side ? (forward ? r.x + r.w : r.x) : forward ? r.y + r.d : r.y;
  let limit = side ? (forward ? l.room.width_mm : 0) : forward ? l.room.length_mm : 0;
  for (const x of l.objects) {
    if (x.id === o.id || x.kind === 'door' || x.kind === 'floor') continue;
    const q = footprint(x);
    const beside = side ? q.y < r.y + r.d && r.y < q.y + q.d : q.x < r.x + r.w && r.x < q.x + q.w;
    if (!beside) continue;
    const near = side ? (forward ? q.x : q.x + q.w) : forward ? q.y : q.y + q.d;
    if (forward ? near >= edge && near < limit : near <= edge && near > limit) limit = near;
  }
  return Math.abs(limit - edge) / 1000;
}
export function focusPose(
  l: LayoutDraft,
  top: string,
  surface: string | null,
  aspect: number,
): CameraPose | null {
  const o = l.objects.find((x) => x.id === top);
  if (!o || o.kind === 'door') return null;
  const f = frameOf(o);
  const s = surface && surface !== top ? surfaces(l).find((x) => x.id === surface) : undefined;
  const fov = 32;
  const half = Math.tan((fov * Math.PI) / 360);
  const tall = s ? 0.62 : Math.max(f.h, 0.6) * 1.25;
  const dist = Math.max(tall / 2 / half, (f.w * 1.2) / 2 / (half * aspect)) + f.d / 2;
  const y = s ? s.y + 0.14 : Math.max(f.h / 2, 0.3);
  const near = Math.max(0.05, dist - f.d / 2 - freeDepth(l, o) + 0.02);
  return {
    fov,
    near,
    target: toWorld(f, [0, y, 0]),
    position: toWorld(f, [s ? 0.12 : 0.25, y + (s ? 0.3 : o.kind === 'rack' ? 0.35 : dist * 0.7), dist]),
  };
}
