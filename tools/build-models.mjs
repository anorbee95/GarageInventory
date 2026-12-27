// Saját készítésű, generikus low-poly modellek előállítása (nincs külső asset, nincs licencfüggőség).
// Minden modell 1×1×1-es befoglalóba normalizált, y=0-n áll; a csúcsszínt a jelenet a tárgy színével szorozza.
import { mkdirSync, writeFileSync } from 'node:fs';
import * as T from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

globalThis.FileReader ??= class {
  readAsArrayBuffer(b) {
    b.arrayBuffer().then((r) => {
      this.result = r;
      this.onloadend?.();
    });
  }
  readAsDataURL(b) {
    b.arrayBuffer().then((r) => {
      this.result = `data:${b.type};base64,${Buffer.from(r).toString('base64')}`;
      this.onloadend?.();
    });
  }
};
const W = 1,
  G = 0.45,
  D = 0.2;
const at = (g, c, [x, y, z] = [0, 0, 0], [rx, ry, rz] = [0, 0, 0]) => {
  g = g.index ? g.toNonIndexed() : g;
  g.deleteAttribute('uv');
  g.rotateX(rx);
  g.rotateY(ry);
  g.rotateZ(rz);
  g.translate(x, y, z);
  g.setAttribute(
    'color',
    new T.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(c), 3),
  );
  return g;
};
const box = (w, h, d, c, p, r) => at(new T.BoxGeometry(w, h, d), c, p, r);
const cyl = (r1, r2, h, c, p, r, s = 10) => at(new T.CylinderGeometry(r1, r2, h, s), c, p, r);
const ball = (r, c, p) => at(new T.IcosahedronGeometry(r, 1), c, p);
const ring = (r, t, c, p, rot) => at(new T.TorusGeometry(r, t, 6, 14), c, p, rot);
const H = Math.PI / 2;
const models = {
  box: [box(1, 0.7, 0.8, W, [0, 0.35, 0]), box(0.16, 0.71, 0.81, G, [0, 0.355, 0])],
  screwdriver: [
    cyl(0.09, 0.11, 0.45, W, [-0.27, 0.11, 0], [0, 0, H]),
    cyl(0.03, 0.03, 0.55, G, [0.22, 0.11, 0], [0, 0, H]),
  ],
  hammer: [cyl(0.045, 0.055, 0.8, W, [0, 0.12, 0], [0, 0, H]), box(0.14, 0.2, 0.42, G, [0.4, 0.12, 0])],
  wrench: [
    box(0.7, 0.07, 0.12, W, [0, 0.05, 0]),
    ring(0.11, 0.045, G, [0.4, 0.05, 0], [H, 0, 0]),
    ring(0.11, 0.045, G, [-0.4, 0.05, 0], [H, 0, 0]),
  ],
  drill: [
    cyl(0.16, 0.16, 0.6, W, [-0.05, 0.62, 0], [0, 0, H]),
    box(0.18, 0.5, 0.16, G, [-0.18, 0.32, 0], [0, 0, 0.12]),
    box(0.32, 0.12, 0.22, D, [-0.18, 0.06, 0]),
    cyl(0.03, 0.05, 0.32, G, [0.4, 0.62, 0], [0, 0, H]),
  ],
  saw: [box(0.75, 0.2, 0.03, G, [0.12, 0.12, 0]), box(0.25, 0.26, 0.08, W, [-0.37, 0.14, 0])],
  screws: [
    cyl(0.4, 0.4, 0.55, W, [0, 0.28, 0]),
    cyl(0.42, 0.42, 0.12, D, [0, 0.6, 0]),
    cyl(0.05, 0.02, 0.3, G, [0.1, 0.78, 0]),
    cyl(0.12, 0.12, 0.05, G, [0.1, 0.94, 0]),
  ],
  cable: [
    ring(0.36, 0.1, W, [0, 0.1, 0], [H, 0, 0]),
    ring(0.33, 0.09, W, [0.02, 0.27, 0.01], [H, 0, 0]),
    box(0.12, 0.1, 0.2, D, [0.4, 0.32, 0.16]),
  ],
  bulb: [ball(0.3, W, [0, 0.62, 0]), cyl(0.16, 0.13, 0.3, G, [0, 0.2, 0])],
  paint: [
    cyl(0.4, 0.4, 0.75, W, [0, 0.38, 0], undefined, 14),
    cyl(0.42, 0.42, 0.06, G, [0, 0.77, 0], undefined, 14),
    ring(0.34, 0.015, D, [0, 0.72, 0]),
  ],
  spray: [
    cyl(0.2, 0.2, 0.7, W, [0, 0.35, 0]),
    cyl(0.1, 0.2, 0.12, G, [0, 0.76, 0]),
    cyl(0.07, 0.07, 0.12, D, [0, 0.88, 0]),
  ],
  brush: [
    box(0.5, 0.08, 0.1, W, [-0.2, 0.08, 0]),
    box(0.14, 0.1, 0.32, G, [0.1, 0.08, 0]),
    box(0.26, 0.08, 0.3, D, [0.3, 0.08, 0]),
  ],
  ball: [ball(0.45, W, [0, 0.45, 0])],
  tire: [
    ring(0.34, 0.15, D * 1.4, [0, 0.15, 0], [H, 0, 0]),
    cyl(0.2, 0.2, 0.14, W, [0, 0.15, 0], undefined, 8),
  ],
  canister: [
    box(0.7, 0.75, 0.4, W, [0, 0.38, 0]),
    box(0.36, 0.08, 0.12, D, [-0.1, 0.86, 0]),
    cyl(0.07, 0.07, 0.16, G, [0.26, 0.82, 0]),
  ],
  pot: [cyl(0.38, 0.26, 0.5, W, [0, 0.25, 0], undefined, 12), ball(0.3, G, [0, 0.66, 0])],
  shovel: [
    cyl(0.03, 0.03, 0.62, W, [-0.18, 0.06, 0], [0, 0, H]),
    box(0.34, 0.04, 0.26, G, [0.3, 0.06, 0]),
    box(0.05, 0.06, 0.2, D, [-0.47, 0.06, 0]),
  ],
  brick: [
    box(0.9, 0.4, 0.5, W, [0, 0.2, 0]),
    ...[-0.3, 0, 0.3].flatMap((x) => [-0.12, 0.12].map((z) => cyl(0.09, 0.09, 0.1, W, [x, 0.45, z]))),
  ],
  extinguisher: [
    cyl(0.2, 0.2, 0.7, W, [0, 0.35, 0]),
    ball(0.2, W, [0, 0.7, 0]),
    box(0.26, 0.08, 0.08, D, [0.04, 0.94, 0]),
  ],
  sack: [
    cyl(0.3, 0.42, 0.65, W, [0, 0.33, 0], undefined, 8),
    cyl(0.2, 0.1, 0.18, G, [0, 0.74, 0], undefined, 8),
  ],
  plank: [0, 1, 2].map((i) => box(0.98, 0.1, 0.4, i % 2 ? 0.8 : W, [0, 0.06 + i * 0.12, i * 0.03])),
  ornament: [
    cyl(0.02, 0.42, 0.42, W, [0, 0.35, 0], undefined, 8),
    cyl(0.02, 0.32, 0.4, W, [0, 0.62, 0], undefined, 8),
    cyl(0.07, 0.07, 0.16, D, [0, 0.08, 0]),
  ],
  bucket: [
    cyl(0.42, 0.3, 0.65, W, [0, 0.33, 0], undefined, 12),
    ring(0.42, 0.02, G, [0, 0.62, 0], [0.5, 0, 0]),
  ],
};
const scene = new T.Scene();
const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, name: 'garage' });
let tris = 0;
for (const [name, parts] of Object.entries(models)) {
  const g = mergeGeometries(parts);
  g.computeBoundingBox();
  const s = g.boundingBox.getSize(new T.Vector3());
  g.translate(-(g.boundingBox.min.x + s.x / 2), -g.boundingBox.min.y, -(g.boundingBox.min.z + s.z / 2));
  g.scale(...Array(3).fill(1 / Math.max(s.x, s.y, s.z)));
  tris += g.attributes.position.count / 3;
  const m = new T.Mesh(g, material);
  m.name = name;
  scene.add(m);
}
const glb = await new GLTFExporter().parseAsync(scene, { binary: true });
mkdirSync('public/models', { recursive: true });
writeFileSync('public/models/garage-models.glb', Buffer.from(glb));
console.log(
  `${Object.keys(models).length} modell, ${tris} háromszög, ${(glb.byteLength / 1024).toFixed(0)} kB`,
);
