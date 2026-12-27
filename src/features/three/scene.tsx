import { Html, OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useLoader, useThree, type ThreeEvent } from '@react-three/fiber';
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { reducedMotion } from '@/app/theme';
import { doorRect } from '@/domain/geometry';
import type { Inventory } from '@/domain/inventory';
import type { LayoutDraft } from '@/domain/operations';
import { deviceSetting } from '@/lib/util';
import {
  arrange,
  CAMERA_MS,
  focusPose,
  frameOf,
  homePose,
  surfaces,
  toWorld,
  type CameraMode,
  type CameraPose,
  type Frame,
  type PlacedBox,
  type PlacedItem,
  type Vec3,
} from './arrange';

export type Quality = 'auto' | 'low' | 'medium' | 'high';
export const qualitySetting = deviceSetting<Quality>('quality', 'auto');
export const cameraSetting = deviceSetting<{ mode: CameraMode; pose: CameraPose } | null>('camera', null);
export interface Focus {
  top: string | null;
  surface: string | null;
  container: string | null;
}
export interface SceneProps {
  draft: LayoutDraft;
  inv: Inventory;
  focus: Focus;
  onFocus: (f: Focus) => void;
  mode: CameraMode;
  /** Növelésével a kamera visszaáll az alapnézetre. */
  resetKey: number;
  highlights?: Set<string>;
  path?: { x: number; y: number }[] | null;
  labels?: boolean;
  quality?: Quality;
  onFps?: (fps: number) => void;
  onLost?: () => void;
  /** Mozgatás célválasztása (asztali húzás) esetén a felület azonosítója. */
  onDropItem?: (itemId: string, surfaceId: string) => void;
}
const FLOOR = { concrete: '#3a424d', epoxy: '#4b5563', tile: '#5b6472', wood: '#6b4f35' };
const tmp = new THREE.Object3D();
const BOX = new THREE.BoxGeometry(1, 1, 1);
interface Block {
  pos: Vec3;
  rotY: number;
  size: Vec3;
  color: string;
  id?: string;
  rotX?: number;
}
/** Sok téglatest egyetlen draw callban. */
function Blocks({
  blocks,
  onPick,
  rough = 0.6,
  metal = 0.1,
  cast,
}: {
  blocks: Block[];
  onPick?: (id: string) => void;
  rough?: number;
  metal?: number;
  cast?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const c = new THREE.Color();
    blocks.forEach((b, i) => {
      tmp.position.set(...b.pos);
      tmp.rotation.set(b.rotX ?? 0, b.rotY, 0, 'YXZ');
      tmp.scale.set(...b.size);
      tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix);
      m.setColorAt(i, c.set(b.color));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
    invalidate();
  }, [blocks, invalidate]);
  if (!blocks.length) return null;
  return (
    <instancedMesh
      key={blocks.length}
      ref={ref}
      args={[BOX, undefined, blocks.length]}
      castShadow={cast ?? false}
      receiveShadow
      {...(onPick
        ? {
            onClick: (e: ThreeEvent<MouseEvent>) => {
              if (e.delta > 6) return;
              e.stopPropagation();
              const id = blocks[e.instanceId ?? -1]?.id;
              if (id) onPick(id);
            },
          }
        : {})}
    >
      <meshStandardMaterial roughness={rough} metalness={metal} />
    </instancedMesh>
  );
}
const mix = (c: string, to: string, k: number) =>
  `#${new THREE.Color(c).lerp(new THREE.Color(to), k).getHexString()}`;

function Racks({
  draft,
  focus,
  highlights,
  onPick,
}: {
  draft: LayoutDraft;
  focus: Focus;
  highlights: Set<string>;
  onPick: (id: string) => void;
}) {
  const { metal, boards } = useMemo(() => {
    const metal: Block[] = [];
    const boards: Block[] = [];
    const add = (to: Block[], f: Frame, id: string, p: Vec3, size: Vec3, color: string) =>
      to.push({ id, pos: toWorld(f, p), rotY: f.rotY, size, color });
    for (const o of draft.objects) {
      if (o.kind === 'door') continue;
      const f = frameOf(o);
      const dim = focus.top !== null && focus.top !== o.id ? 0.72 : 0;
      const tone = (c: string) => (dim ? mix(c, '#1c222b', dim) : c);
      if (o.kind === 'rack') {
        const steel = tone('#9aa7b8');
        for (const x of [-1, 1])
          for (const z of [-1, 1])
            add(
              metal,
              f,
              o.id,
              [x * (f.w / 2 - 0.02), f.h / 2, z * (f.d / 2 - 0.02)],
              [0.04, f.h, 0.04],
              steel,
            );
        for (const s of o.shelves) {
          const y = s.height_mm / 1000;
          const hot = highlights.has(s.id);
          const active = focus.surface === s.id;
          const c = hot || active ? '#f59e0b' : '#c9a36a';
          add(boards, f, s.id, [0, y, 0], [f.w - 0.02, 0.024, f.d - 0.02], hot || active ? c : tone(c));
          for (const z of [-1, 1])
            add(
              metal,
              f,
              s.id,
              [0, y - 0.025, z * (f.d / 2 - 0.012)],
              [f.w - 0.06, 0.045, 0.014],
              hot || active ? '#fbbf24' : steel,
            );
        }
      } else if (o.kind === 'workbench') {
        const hot = highlights.has(o.id);
        add(boards, f, o.id, [0, f.h - 0.03, 0], [f.w, 0.06, f.d], hot ? '#f59e0b' : tone('#b0854f'));
        for (const x of [-1, 1])
          for (const z of [-1, 1])
            add(
              metal,
              f,
              o.id,
              [x * (f.w / 2 - 0.05), (f.h - 0.06) / 2, z * (f.d / 2 - 0.05)],
              [0.07, f.h - 0.06, 0.07],
              tone('#64748b'),
            );
      } else
        add(
          boards,
          f,
          o.id,
          [0, o.kind === 'floor' ? 0.005 : f.h / 2, 0],
          [f.w, o.kind === 'floor' ? 0.01 : f.h, f.d],
          highlights.has(o.id) ? '#f59e0b' : tone(o.kind === 'floor' ? '#7c5a1e' : '#5f6f84'),
        );
    }
    return { metal, boards };
  }, [draft, focus.top, focus.surface, highlights]);
  return (
    <>
      <Blocks blocks={metal} onPick={onPick} rough={0.35} metal={0.55} cast />
      <Blocks blocks={boards} onPick={onPick} rough={0.8} cast />
    </>
  );
}
function Room({ draft }: { draft: LayoutDraft }) {
  const { room } = draft;
  const [w, l, h] = [room.width_mm / 1000, room.length_mm / 1000, room.height_mm / 1000];
  const walls = useRef<(THREE.Object3D | null)[]>([]);
  const defs = useMemo(
    () => [
      {
        wall: 'left',
        n: [1, 0] as const,
        pos: [-0.04, h / 2, l / 2] as Vec3,
        size: [0.08, h, l + 0.16] as Vec3,
      },
      {
        wall: 'right',
        n: [-1, 0] as const,
        pos: [w + 0.04, h / 2, l / 2] as Vec3,
        size: [0.08, h, l + 0.16] as Vec3,
      },
      { wall: 'top', n: [0, 1] as const, pos: [w / 2, h / 2, -0.04] as Vec3, size: [w, h, 0.08] as Vec3 },
      {
        wall: 'bottom',
        n: [0, -1] as const,
        pos: [w / 2, h / 2, l + 0.04] as Vec3,
        size: [w, h, 0.08] as Vec3,
      },
    ],
    [w, l, h],
  );
  useFrame(({ camera }) => {
    // Az a fal tűnik el, amelynek a külső oldala néz a kamera felé.
    defs.forEach((d, i) => {
      const o = walls.current[i];
      if (o)
        o.visible =
          (camera.position.x - d.pos[0]) * d.n[0] + (camera.position.z - d.pos[2]) * d.n[1] > 0 &&
          camera.position.y < h * 6;
    });
  });
  return (
    <>
      <mesh position={[w / 2, -0.03, l / 2]} receiveShadow>
        <boxGeometry args={[w + 0.16, 0.06, l + 0.16]} />
        <meshStandardMaterial
          color={FLOOR[room.floor_material]}
          roughness={room.floor_material === 'epoxy' ? 0.25 : 0.9}
        />
      </mesh>
      {defs.map((d, i) => (
        <group
          key={d.wall}
          ref={(o) => {
            walls.current[i] = o;
          }}
        >
          <mesh position={d.pos} receiveShadow>
            <boxGeometry args={d.size} />
            <meshStandardMaterial color={room.wall_color} roughness={0.95} />
          </mesh>
          {draft.objects
            .filter((o) => o.kind === 'door' && o.wall === d.wall)
            .map((o) => {
              const r = doorRect(o, room, 60);
              const side = d.n[0] !== 0;
              return (
                <mesh
                  key={o.id}
                  position={[
                    (r.x + r.w / 2) / 1000 + (side ? d.n[0] * -0.02 : 0),
                    o.height_mm / 2000,
                    (r.y + r.d / 2) / 1000,
                  ]}
                >
                  <boxGeometry
                    args={
                      side ? [0.03, o.height_mm / 1000, r.d / 1000] : [r.w / 1000, o.height_mm / 1000, 0.03]
                    }
                  />
                  <meshStandardMaterial color="#d6dbe1" roughness={0.6} />
                </mesh>
              );
            })}
        </group>
      ))}
    </>
  );
}
function Items({
  items,
  dimTop,
  tops,
  onPick,
}: {
  items: PlacedItem[];
  dimTop: string | null;
  tops: Map<string, string>;
  onPick: (id: string) => void;
}) {
  const gltf = useLoader(GLTFLoader, '/models/garage-models.glb');
  const groups = useMemo(() => {
    const m = new Map<string, PlacedItem[]>();
    for (const i of items) m.set(i.model, [...(m.get(i.model) ?? []), i]);
    return [...m];
  }, [items]);
  return groups.map(([model, list]) => {
    const mesh = gltf.nodes[model] as THREE.Mesh | undefined;
    return mesh ? (
      <ModelInstances
        key={`${model}-${list.length}`}
        geometry={mesh.geometry}
        list={list}
        dimTop={dimTop}
        tops={tops}
        onPick={onPick}
      />
    ) : null;
  });
}
function ModelInstances({
  geometry,
  list,
  dimTop,
  tops,
  onPick,
}: {
  geometry: THREE.BufferGeometry;
  list: PlacedItem[];
  dimTop: string | null;
  tops: Map<string, string>;
  onPick: (id: string) => void;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    const m = ref.current!;
    const c = new THREE.Color();
    list.forEach((p, i) => {
      tmp.position.set(...p.pos);
      tmp.rotation.set(0, p.rotY, 0);
      tmp.scale.setScalar(p.scale);
      tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix);
      m.setColorAt(
        i,
        dimTop && tops.get(p.locationId) !== dimTop ? c.set(mix(p.color, '#1c222b', 0.72)) : c.set(p.color),
      );
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
    invalidate();
  }, [list, dimTop, tops, invalidate]);
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, undefined, list.length]}
      castShadow
      onClick={(e) => {
        if (e.delta > 6) return;
        e.stopPropagation();
        const id = list[e.instanceId ?? -1]?.locationId;
        if (id) onPick(id);
      }}
    >
      <meshStandardMaterial vertexColors roughness={0.65} />
    </instancedMesh>
  );
}
function Containers({
  boxes,
  open,
  dimTop,
  tops,
  onPick,
}: {
  boxes: PlacedBox[];
  open: string | null;
  dimTop: string | null;
  tops: Map<string, string>;
  onPick: (id: string) => void;
}) {
  const { bodies, lids } = useMemo(() => {
    const tone = (b: PlacedBox, c: string) =>
      dimTop && tops.get(b.location.parent_id ?? '') !== dimTop ? mix(c, '#1c222b', 0.72) : c;
    return {
      bodies: boxes.map((b): Block => ({
        id: b.location.id,
        pos: [b.pos[0], b.pos[1] + b.size[1] / 2, b.pos[2]],
        rotY: b.rotY,
        size: b.size,
        color: tone(b, b.color),
      })),
      lids: boxes
        .filter((b) => b.location.id !== open)
        .map((b): Block => ({
          id: b.location.id,
          pos: [b.pos[0], b.pos[1] + b.size[1] + 0.008, b.pos[2]],
          rotY: b.rotY,
          size: [b.size[0] * 1.05, 0.02, b.size[2] * 1.05],
          color: tone(b, mix(b.color, '#000000', 0.3)),
        })),
    };
  }, [boxes, open, dimTop, tops]);
  const active = boxes.find((b) => b.location.id === open);
  return (
    <>
      <Blocks blocks={bodies} onPick={onPick} cast />
      <Blocks blocks={lids} onPick={onPick} />
      {active && <OpenLid key={active.location.id} box={active} />}
    </>
  );
}
function OpenLid({ box }: { box: PlacedBox }) {
  const hinge = useRef<THREE.Group>(null);
  const t = useRef(reducedMotion() ? 1 : 0);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [invalidate]);
  useFrame((_, dt) => {
    if (!hinge.current) return;
    t.current = Math.min(1, t.current + Math.min(dt, 0.05) / 0.28);
    hinge.current.rotation.x = -1.9 * (1 - (1 - t.current) ** 3);
    if (t.current < 1) invalidate();
  });
  const [w, h, d] = box.size;
  return (
    <group position={box.pos} rotation-y={box.rotY}>
      <mesh position={[0, h + 0.001, 0]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[w * 0.9, d * 0.9]} />
        <meshBasicMaterial color="#101318" />
      </mesh>
      <group ref={hinge} position={[0, h, -d / 2]}>
        <mesh position={[0, 0.01, d / 2]}>
          <boxGeometry args={[w * 1.05, 0.02, d * 1.05]} />
          <meshStandardMaterial color={mix(box.color, '#000000', 0.3)} />
        </mesh>
      </group>
    </group>
  );
}
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
function CameraRig({
  draft,
  focus,
  mode,
  resetKey,
}: Pick<SceneProps, 'draft' | 'focus' | 'mode' | 'resetKey'>) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update(): void } | null;
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const anim = useRef<{ from: CameraPose; to: CameraPose; t0: number } | null>(null);
  const first = useRef(true);
  const aspect = size.width / Math.max(1, size.height);
  const room = draft.room;
  const roomKey = `${room.width_mm}x${room.length_mm}x${room.height_mm}`;
  const latest = useRef(draft);
  latest.current = draft;
  const lastReset = useRef(resetKey);
  useEffect(() => {
    if (!controls) return;
    const saved = first.current && lastReset.current === resetKey && !focus.top ? cameraSetting.get() : null;
    const l = latest.current;
    const to = focus.top
      ? (focusPose(l, focus.top, focus.surface, aspect) ?? homePose(l, mode, aspect))
      : saved?.mode === mode
        ? saved.pose
        : homePose(l, mode, aspect);
    const instant = first.current || reducedMotion();
    first.current = false;
    lastReset.current = resetKey;
    const from: CameraPose = {
      position: camera.position.toArray(),
      target: controls.target.toArray(),
      fov: camera.fov,
      near: camera.near,
    };
    anim.current = { from, to, t0: performance.now() - (instant ? CAMERA_MS : 0) };
    invalidate();
  }, [focus.top, focus.surface, mode, resetKey, aspect, controls, camera, invalidate, roomKey]);
  useFrame(() => {
    const a = anim.current;
    if (!a || !controls) return;
    const k = Math.min(1, (performance.now() - a.t0) / CAMERA_MS);
    const e = ease(k);
    const lerp = (x: number, y: number) => x + (y - x) * e;
    camera.position.set(
      lerp(a.from.position[0], a.to.position[0]),
      lerp(a.from.position[1], a.to.position[1]),
      lerp(a.from.position[2], a.to.position[2]),
    );
    controls.target.set(
      lerp(a.from.target[0], a.to.target[0]),
      lerp(a.from.target[1], a.to.target[1]),
      lerp(a.from.target[2], a.to.target[2]),
    );
    camera.fov = lerp(a.from.fov, a.to.fov);
    // Mozgás közben a szigorúbb vágósík él, így nem villan be a takaró állvány.
    camera.near = k < 1 ? Math.min(a.from.near ?? 0.05, a.to.near ?? 0.05) : (a.to.near ?? 0.05);
    camera.updateProjectionMatrix();
    controls.update();
    if (k < 1) invalidate();
    else anim.current = null;
  });
  const save = () => {
    if (!controls || focus.top || anim.current) return;
    cameraSetting.set({
      mode,
      pose: { position: camera.position.toArray(), target: controls.target.toArray(), fov: camera.fov },
    });
  };
  const far = Math.hypot(room.width_mm, room.length_mm) / 1000;
  return (
    <OrbitControls
      makeDefault
      enableDamping={false}
      minDistance={0.6}
      maxDistance={far * 9}
      maxPolarAngle={Math.PI / 2.05}
      touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }}
      onStart={() => {
        anim.current = null;
        if (camera.near > 0.05) {
          camera.near = 0.05;
          camera.updateProjectionMatrix();
        }
      }}
      onEnd={save}
      onChange={() => {
        const t = controls?.target;
        if (!t || anim.current) return; // a pásztázás a garázs közelében marad
        t.set(
          THREE.MathUtils.clamp(t.x, 0, room.width_mm / 1000),
          THREE.MathUtils.clamp(t.y, 0, room.height_mm / 1000),
          THREE.MathUtils.clamp(t.z, 0, room.length_mm / 1000),
        );
      }}
    />
  );
}
function PathLine({ path }: { path: { x: number; y: number }[] }) {
  const blocks = useMemo(
    () =>
      path.slice(1).map((p, i): Block => {
        const a = path[i]!;
        const [dx, dz] = [(p.x - a.x) / 1000, (p.y - a.y) / 1000];
        return {
          pos: [(p.x + a.x) / 2000, 0.02, (p.y + a.y) / 2000],
          rotY: Math.atan2(dx, dz),
          size: [0.06, 0.01, Math.hypot(dx, dz) + 0.06],
          color: '#fbbf24',
        };
      }),
    [path],
  );
  return <Blocks blocks={blocks} />;
}
function FpsMeter({ onFps }: { onFps: (n: number) => void }) {
  const s = useRef({ n: 0, t: performance.now() });
  useFrame(() => {
    s.current.n++;
    const dt = performance.now() - s.current.t;
    if (dt > 1000) {
      onFps(Math.round((s.current.n * 1000) / dt));
      s.current = { n: 0, t: performance.now() };
    }
  });
  return null;
}
/** Igény szerinti rajzolásnál csak a folyamatos mozgás képkockái mérvadók; 30 FPS alatt csökkentjük a felbontást. */
function AdaptiveDpr({ onSlow }: { onSlow: () => void }) {
  const s = useRef({ last: 0, n: 0, sum: 0 });
  useFrame(() => {
    const now = performance.now();
    const dt = now - s.current.last;
    s.current.last = now;
    if (dt > 250) return void (s.current = { last: now, n: 0, sum: 0 });
    s.current.n++;
    s.current.sum += dt;
    if (s.current.n >= 24) {
      if (s.current.sum / s.current.n > 34) onSlow();
      s.current.n = s.current.sum = 0;
    }
  });
  return null;
}
/** Asztali húzásnál a kurzor alatti felület meghatározása. */
function DropTarget({ onDropItem }: { onDropItem: (itemId: string, surfaceId: string) => void }) {
  const { gl, camera, scene, raycaster } = useThree();
  useEffect(() => {
    const el = gl.domElement;
    const over = (e: DragEvent) =>
      e.dataTransfer?.types.includes('application/x-gip-item') && e.preventDefault();
    const drop = (e: DragEvent) => {
      const item = e.dataTransfer?.getData('application/x-gip-item');
      if (!item) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      raycaster.setFromCamera(
        new THREE.Vector2(
          ((e.clientX - r.left) / r.width) * 2 - 1,
          -((e.clientY - r.top) / r.height) * 2 + 1,
        ),
        camera,
      );
      for (const h of raycaster.intersectObjects(scene.children, true)) {
        const id = (h.object.userData.surfaces as string[] | undefined)?.[h.instanceId ?? -1];
        if (id) return onDropItem(item, id);
      }
    };
    el.addEventListener('dragover', over);
    el.addEventListener('drop', drop);
    return () => {
      el.removeEventListener('dragover', over);
      el.removeEventListener('drop', drop);
    };
  }, [gl, camera, scene, raycaster, onDropItem]);
  return null;
}
/** Láthatatlan, polconkénti találati térfogatok: a polc fölötti üres hely is kattintható. */
function HitVolumes({ draft, onPick }: { draft: LayoutDraft; onPick: (id: string) => void }) {
  const all = useMemo(() => surfaces(draft), [draft]);
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    all.forEach((s, i) => {
      tmp.position.set(...toWorld(s.frame, [0, s.y + Math.min(s.clear, 0.4) / 2, 0]));
      tmp.rotation.set(0, s.frame.rotY, 0);
      tmp.scale.set(s.frame.w, Math.min(s.clear, 0.4), s.frame.d);
      tmp.updateMatrix();
      ref.current?.setMatrixAt(i, tmp.matrix);
    });
    if (ref.current) {
      ref.current.instanceMatrix.needsUpdate = true;
      ref.current.computeBoundingSphere();
      ref.current.userData.surfaces = all.map((s) => s.id);
    }
  }, [all]);
  if (!all.length) return null;
  return (
    <instancedMesh
      key={all.length}
      ref={ref}
      args={[BOX, undefined, all.length]}
      onClick={(e) => {
        if (e.delta > 6) return;
        e.stopPropagation();
        const id = all[e.instanceId ?? -1]?.id;
        if (id) onPick(id);
      }}
    >
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </instancedMesh>
  );
}
const label =
  'pointer-events-none whitespace-nowrap rounded-lg border border-line px-2 py-1 text-xs font-semibold glass text-fg';

export default function GarageScene({
  draft,
  inv,
  focus,
  onFocus,
  mode,
  resetKey,
  highlights,
  path,
  labels = true,
  quality = 'auto',
  onFps,
  onLost,
  onDropItem,
}: SceneProps) {
  const [dpr, setDpr] = useState(() =>
    quality === 'low'
      ? 1
      : quality === 'medium'
        ? 1.5
        : Math.min(devicePixelRatio, quality === 'high' ? 2.5 : 2),
  );
  const [lost, setLost] = useState(false);
  const losses = useRef(0);
  const hot = useMemo(() => highlights ?? new Set<string>(), [highlights]);
  const placed = useMemo(() => arrange(inv, draft), [inv, draft]);
  const all = useMemo(() => surfaces(draft), [draft]);
  const tops = useMemo(() => new Map(all.map((s) => [s.id, s.parent])), [all]);
  const pick = (id: string) => {
    const l = inv.location.get(id);
    if (l?.kind === 'container') {
      const surface = l.parent_id!;
      const top = tops.get(surface) ?? surface;
      if (focus.top === top) return onFocus({ top, surface, container: id });
      return onFocus({ top, surface: null, container: null });
    }
    const top = tops.get(id) ?? id;
    // Első koppintás az állványra, második a polcra visz.
    if (focus.top !== top)
      onFocus({ top, surface: top === id && l?.kind !== 'rack' ? id : null, container: null });
    else if (id !== top) onFocus({ top, surface: id, container: null });
  };
  const shadows = quality === 'high';
  return (
    <div className="absolute inset-0 touch-none" data-testid="garage-3d">
      <Canvas
        frameloop="demand"
        dpr={dpr}
        shadows={shadows}
        camera={{ fov: 20, near: 0.05, far: 200, position: [8, 8, 8] }}
        gl={{ antialias: quality !== 'low', powerPreference: 'high-performance' }}
        onPointerMissed={() => focus.top && onFocus({ top: null, surface: null, container: null })}
        onCreated={({ gl }) => {
          const el = gl.domElement;
          el.setAttribute('role', 'img');
          el.setAttribute(
            'aria-label',
            'A garázs 3D képe. Ugyanez a tartalom a Lista nézetben képernyőolvasóval is bejárható.',
          );
          el.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            setLost(true);
            if (++losses.current >= 2) onLost?.();
          });
          el.addEventListener('webglcontextrestored', () => setLost(false));
        }}
      >
        <color
          attach="background"
          args={[document.documentElement.dataset.theme === 'light' ? '#dfe3e8' : '#101318']}
        />
        <hemisphereLight args={['#ffffff', '#475569', 1.6]} />
        <directionalLight
          position={[draft.room.width_mm / 1000 + 2, 6, draft.room.length_mm / 1000 + 3]}
          intensity={2.1}
          castShadow={shadows}
          shadow-mapSize={[1024, 1024]}
          shadow-camera-left={-6}
          shadow-camera-right={6}
          shadow-camera-top={6}
          shadow-camera-bottom={-6}
        />
        <directionalLight position={[-3, 4, -2]} intensity={0.5} />
        <Room draft={draft} />
        <Racks draft={draft} focus={focus} highlights={hot} onPick={pick} />
        <HitVolumes draft={draft} onPick={pick} />
        <Containers
          boxes={placed.boxes}
          open={focus.container}
          dimTop={focus.top}
          tops={tops}
          onPick={pick}
        />
        <Suspense fallback={null}>
          <Items items={placed.items} dimTop={focus.top} tops={tops} onPick={pick} />
        </Suspense>
        {path && path.length > 1 && <PathLine path={path} />}
        {labels &&
          draft.objects
            .filter((o) => o.kind !== 'door' && (!focus.top || focus.top === o.id) && !focus.surface)
            .map((o) => {
              const f = frameOf(o);
              const s = inv.summary(o.id);
              const used = o.shelves.filter((x) => !inv.isEmpty(x.id)).length;
              return (
                <Html key={o.id} position={toWorld(f, [0, f.h + 0.14, 0])} center zIndexRange={[5, 0]}>
                  <div aria-hidden className={label}>
                    {focus.top || quality === 'high' || draft.objects.length < 12 ? (
                      <>
                        {o.code}
                        {o.kind === 'rack' && (
                          <span className="text-muted">
                            {' '}
                            {used}/{o.shelves.length} · {s.types}
                          </span>
                        )}
                      </>
                    ) : (
                      o.code
                    )}
                  </div>
                </Html>
              );
            })}
        {labels &&
          focus.top &&
          all
            .filter(
              (s) =>
                s.parent === focus.top && s.id !== focus.top && (!focus.surface || focus.surface === s.id),
            )
            .map((s) => {
              const more = placed.overflow.get(s.id);
              return (
                <Html
                  key={s.id}
                  position={toWorld(s.frame, [-s.frame.w / 2, s.y + 0.05, s.frame.d / 2])}
                  zIndexRange={[5, 0]}
                >
                  <div aria-hidden className={label}>
                    {inv.location.get(s.id)?.code}
                    {more ? ` +${more}` : ''}
                  </div>
                </Html>
              );
            })}
        {labels && focus.surface && (
          <>
            {placed.items
              .filter((i) => i.locationId === focus.surface)
              .map((i) => (
                <Html
                  key={i.item.id}
                  center
                  position={[i.pos[0], i.pos[1] + i.scale * 0.6 + 0.04, i.pos[2]]}
                  zIndexRange={[5, 0]}
                >
                  <div aria-hidden className={label}>
                    ×{i.quantity}
                  </div>
                </Html>
              ))}
            {placed.boxes
              .filter((b) => b.location.parent_id === focus.surface)
              .map((b) => (
                <Html
                  key={b.location.id}
                  center
                  position={[b.pos[0], b.pos[1] + b.size[1] + 0.05, b.pos[2]]}
                  zIndexRange={[5, 0]}
                >
                  <div aria-hidden className={label}>
                    {b.location.name} · {b.location.code}
                  </div>
                </Html>
              ))}
          </>
        )}
        <CameraRig draft={draft} focus={focus} mode={mode} resetKey={resetKey} />
        {quality === 'auto' && <AdaptiveDpr onSlow={() => setDpr((d) => Math.max(1, d - 0.5))} />}
        {onFps && <FpsMeter onFps={onFps} />}
        {onDropItem && <DropTarget onDropItem={onDropItem} />}
      </Canvas>
      {lost && (
        <div role="status" className="absolute inset-0 grid place-items-center bg-bg/80">
          A 3D nézet helyreállítása…
        </div>
      )}
    </div>
  );
}
export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return Boolean(gl);
  } catch {
    return false;
  }
}
