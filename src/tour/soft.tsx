import { useMemo } from 'react';
import { BoxGeometry, Color, Matrix4, Quaternion, Vector3, type BufferAttribute, type Material } from 'three';
import { branchingTree, leafMaterial, palmTree } from '../scene/flora';

type R = [number, number, number, number]; // x1, z1, x2, z2 in plan feet

/** Cheap smooth noise for creases. */
const crease = (x: number, y: number, s: number) =>
  Math.sin(x * 2.1 + s) * Math.sin(y * 1.7 + s * 2.3) * 0.5 + Math.sin(x * 4.3 - y * 3.1 + s) * 0.3 + Math.sin(x * 7.7 + y * 8.9 + s * 1.3) * 0.16;

/**
 * Upholstery as displaced geometry rather than a box. `pillow` bulges in the middle and pinches at the corners;
 * `pad` keeps its outline (mattress, seat) with rounded edges, a slight crown and creases.
 */
export function softGeometry(w: number, h: number, d: number, kind: 'pillow' | 'pad', seed = 1) {
  const dims = [w, h, d];
  const thin = dims.indexOf(Math.min(w, h, d)); // the direction the filling pushes out
  const seg = (v: number, i: number) => (i === thin ? 6 : Math.min(24, Math.max(8, Math.round(v * 5))));
  const g = new BoxGeometry(w, h, d, seg(w, 0), seg(h, 1), seg(d, 2));
  const p = g.attributes.position as BufferAttribute;
  const [a, b] = [0, 1, 2].filter((i) => i !== thin);
  const v = [0, 0, 0];
  for (let i = 0; i < p.count; i++) {
    v[0] = p.getX(i);
    v[1] = p.getY(i);
    v[2] = p.getZ(i);
    const ua = (v[a] / dims[a]) * 2; // -1..1 across the cushion
    const ub = (v[b] / dims[b]) * 2;
    const t = (v[thin] / dims[thin]) * 2;
    const wrinkle = crease(v[a] * 1.6, v[b] * 1.6, seed);
    if (kind === 'pillow') {
      const fill = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(ua), 2.6)), 0.5) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(ub), 2.6)), 0.5);
      v[thin] = (t * dims[thin] * 0.5 * (0.1 + 1.05 * fill)) * (1 + 0.05 * wrinkle);
      // edges pull in between the corners
      v[a] *= 1 - 0.07 * (1 - ub * ub) * Math.abs(ua);
      v[b] *= 1 - 0.07 * (1 - ua * ua) * Math.abs(ub);
    } else {
      const r = Math.min(0.16, dims[thin] * 0.4);
      const ea = Math.max(0, Math.abs(v[a]) - (dims[a] / 2 - r)) / r;
      const eb = Math.max(0, Math.abs(v[b]) - (dims[b] / 2 - r)) / r;
      const e = Math.min(1, Math.hypot(ea, eb));
      const drop = r * (1 - Math.sqrt(1 - e * e)) * Math.abs(t);
      v[thin] -= Math.sign(t) * drop;
      if (t > 0.9) v[thin] += 0.03 * (1 - ua * ua) * (1 - ub * ub) + 0.018 * wrinkle * (1 - e);
    }
    g.attributes.uv.setXY(i, v[a], v[b]); // feet, so the weave keeps its scale
    p.setXYZ(i, v[0], v[1], v[2]);
  }
  g.computeVertexNormals();
  return g;
}

export function Soft({ r, y, m, kind = 'pad', seed = 1, tilt = 0 }: { r: R; y: [number, number]; m: Material; kind?: 'pillow' | 'pad'; seed?: number; tilt?: number }) {
  const [x1, z1, x2, z2] = r;
  const geo = useMemo(() => softGeometry(x2 - x1, y[1] - y[0], z2 - z1, kind, seed), [x1, z1, x2, z2, y[0], y[1], kind, seed]);
  return <mesh geometry={geo} material={m} position={[(x1 + x2) / 2, (y[0] + y[1]) / 2, (z1 + z2) / 2]} rotation={[0, 0, tilt]} castShadow receiveShadow />;
}

/* ---------- potted plants ---------- */

let kit: ReturnType<typeof makeKit> | null = null;
function makeKit() {
  const tint = (m: ReturnType<typeof leafMaterial>, c: string) => {
    m.color = new Color(c);
    return m;
  };
  return {
    ficus: branchingTree({ seed: 21, trunk: 1.1, radius: 0.07, depth: 3, split: 2, spread: 0.55, shrink: 0.74, length: 0.75, leaf: 0.3, cards: 4, lift: 0.3, sides: 5 }),
    areca: palmTree(0.05, 17, 2.7, 4),
    bush: branchingTree({ seed: 8, trunk: 0.05, radius: 0.04, depth: 2, split: 3, spread: 0.85, shrink: 0.7, length: 0.36, leaf: 0.22, cards: 4, lift: 0.14, sides: 3 }),
    broad: tint(leafMaterial('broad'), '#c4d6a8'),
    frond: tint(leafMaterial('frond'), '#c0d39c'),
  };
}

export function FractalPlant({ kind, x, y, z, s = 1, turn = 0 }: { kind: 'ficus' | 'areca'; x: number; y: number; z: number; s?: number; turn?: number }) {
  const K = (kit ??= makeKit());
  return <mesh geometry={K[kind]} material={kind === 'areca' ? K.frond : K.broad} position={[x, y, z]} rotation={[0, turn, 0]} scale={s} castShadow receiveShadow />;
}

/** A planter full of shrubs as one instanced draw call. */
export function PlanterRow({ spots }: { spots: [number, number, number, number][] }) {
  const K = (kit ??= makeKit());
  return (
    <instancedMesh
      args={[K.bush, K.broad, spots.length]}
      castShadow
      receiveShadow
      ref={(mesh) => {
        if (!mesh) return;
        const m = new Matrix4();
        const q = new Quaternion();
        spots.forEach(([x, y, z, s], i) => mesh.setMatrixAt(i, m.compose(new Vector3(x, y, z), q.setFromAxisAngle(new Vector3(0, 1, 0), i * 2.4), new Vector3(s, s, s))));
        mesh.instanceMatrix.needsUpdate = true;
      }}
    />
  );
}
