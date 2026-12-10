/**
 * Shared, React-free helpers for the site: seeded randomness, polygon helpers and the procedural geometries
 * (palms, tree crowns, shrubs, cars, stairs, street lights). Everything is generated in code: no model files.
 */
import { BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, IcosahedronGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FLOORS, SLAB, TOWER_TOP, floorY } from '../../data/project';
import { MASSES, ROAD_WIDTH, SITE, type Vec2 } from '../../data/site';
import { inside } from '../prism';

export function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

/** Rotation about Y that turns local +X into the direction (dx, dz). */
export const yaw = (dx: number, dz: number) => Math.atan2(-dz, dx);

export function centreOf(poly: readonly Vec2[]): Vec2 {
  return [poly.reduce((a, p) => a + p[0], 0) / poly.length, poly.reduce((a, p) => a + p[1], 0) / poly.length];
}

export function scaleAbout(poly: readonly Vec2[], s: number, about = centreOf(poly)): Vec2[] {
  return poly.map(([x, z]) => [about[0] + (x - about[0]) * s, about[1] + (z - about[1]) * s]);
}

export function circle(c: Vec2, r: number, n = 40): Vec2[] {
  return Array.from({ length: n }, (_, i) => [c[0] + r * Math.cos((i / n) * Math.PI * 2), c[1] + r * Math.sin((i / n) * Math.PI * 2)] as Vec2);
}

/** Centre, long-axis direction and size of a (roughly rectangular) four-point polygon. */
export function orientedRect(poly: readonly Vec2[]) {
  const [a, b, c] = poly;
  const e1 = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const e2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
  const [p, q, len, width] = e1 >= e2 ? [a, b, e1, e2] : [b, c, e2, e1];
  const along: Vec2 = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
  return { centre: centreOf(poly), along, len, width };
}

/** Points every `step` metres along a polygon's edges (optionally only edges passing `keep`). */
export function alongEdges(poly: readonly Vec2[], step: number, inset = 0, keep?: (a: Vec2, b: Vec2) => boolean) {
  const c = centreOf(poly);
  const out: Vec2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (keep && !keep(a, b)) continue;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let s = step / 2; s < len; s += step) {
      const t = s / len;
      let p: Vec2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (inset) {
        const d = Math.hypot(c[0] - p[0], c[1] - p[1]) || 1;
        p = [p[0] + ((c[0] - p[0]) / d) * inset, p[1] + ((c[1] - p[1]) / d) * inset];
      }
      out.push(p);
    }
  }
  return out;
}

/** Random points inside a polygon. */
export function scatter(poly: readonly Vec2[], n: number, rand: () => number, ok: (p: Vec2) => boolean = () => true) {
  const xs = poly.map((p) => p[0]);
  const zs = poly.map((p) => p[1]);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const out: Vec2[] = [];
  for (let tries = 0; out.length < n && tries < n * 40; tries++) {
    const p: Vec2 = [x0 + rand() * (x1 - x0), z0 + rand() * (z1 - z0)];
    if (inside(p, poly) && ok(p)) out.push(p);
  }
  return out;
}

// ---- site layout shared by several parts ----

export const ROAD_EDGE = SITE.roadEdge[0][1]; // site side of the 24 m road
export const ROAD = {
  edge: ROAD_EDGE,
  footpath: 2.5,
  carriageway: 8.5,
  median: 2,
  /** z of the centre line of the median. */
  centre: ROAD_EDGE + ROAD_WIDTH / 2,
  far: ROAD_EDGE + ROAD_WIDTH,
};
export const PLATE = MASSES.slab[0];
export const DROP_OFF = { c: SITE.dropOff[0] as Vec2, r: Math.hypot(SITE.dropOff[1][0] - SITE.dropOff[0][0], SITE.dropOff[1][1] - SITE.dropOff[0][1]) };
export const LOOP_WIDTH = 6; // driveway around the drop-off island
export const ENTRY_MID: Vec2 = [(SITE.entryGate[0][0] + SITE.entryGate[1][0]) / 2, ROAD_EDGE];
export const ENTRY_DRIVE: Vec2[] = [
  [ENTRY_MID[0] - 4, ROAD_EDGE + 0.5],
  [ENTRY_MID[0] + 4, ROAD_EDGE + 0.5],
  [DROP_OFF.c[0] + 3.5, DROP_OFF.c[1] + DROP_OFF.r],
  [DROP_OFF.c[0] - 3.5, DROP_OFF.c[1] + DROP_OFF.r],
];

/** True where nothing should be planted: the building, ramps, driveways, the pool. */
export function blocked(p: Vec2) {
  if (inside(p, scaleAbout(PLATE, 1.03))) return true;
  if (inside(p, scaleAbout(SITE.rampWest, 1.3)) || inside(p, scaleAbout(SITE.rampEast, 1.3))) return true;
  if (inside(p, scaleAbout(SITE.pool, 1.5))) return true;
  if (inside(p, ENTRY_DRIVE)) return true;
  const d = Math.hypot(p[0] - DROP_OFF.c[0], p[1] - DROP_OFF.c[1]);
  if (d > DROP_OFF.r - 0.5 && d < DROP_OFF.r + LOOP_WIDTH + 1) return true;
  return false;
}

export const ROOF_Y = TOWER_TOP + 0.72; // on top of the 0.7 m roof slab
export const TERRACE_Y = floorY(FLOORS) + SLAB + 0.02; // Block C's lower arm stops a floor short

/** The courtyard deck's edge facing the drop-off (lawn points 5 → 6), where porch.jpg shows the twin stairs. */
export function stairSpots() {
  const lawn = SITE.courtyardLawn as readonly Vec2[];
  const a = lawn[5];
  const b = lawn[6];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let along: Vec2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  const c = centreOf(lawn);
  const mid: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  // local +Z (= (-along.z, along.x) after the yaw) must point away from the lawn
  if (-along[1] * (mid[0] - c[0]) + along[0] * (mid[1] - c[1]) < 0) along = [-along[0], -along[1]];
  return [0.28, 0.72].map((t) => ({ p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] as Vec2, r: yaw(along[0], along[1]) }));
}


// ---- procedural geometries (unit-sized; instances scale them) ----

/** Palm crown: drooping fronds radiating from the top of the trunk (origin), about 3 m across per side. */
export function palmCrownGeometry(fronds = 11) {
  const pos: number[] = [];
  const seg = 6;
  for (let f = 0; f < fronds; f++) {
    const a = (f / fronds) * Math.PI * 2 + (f % 2) * 0.2;
    const lift = f % 3 === 0 ? 0.35 : 0; // a few younger fronds stand up
    const dir = [Math.cos(a), Math.sin(a)];
    const pt = (t: number, side: number) => {
      const r = 3.2 * t;
      const y = (0.9 + lift) * t - 2.1 * t * t;
      const w = 0.55 * Math.sin(Math.PI * Math.min(1, t * 1.15)) * side;
      return [dir[0] * r - dir[1] * w, y - Math.abs(w) * 0.25, dir[1] * r + dir[0] * w];
    };
    for (let i = 0; i < seg; i++) {
      const t0 = i / seg;
      const t1 = (i + 1) / seg;
      const [c0, c1] = [pt(t0, 0), pt(t1, 0)];
      for (const side of [-1, 1]) {
        const [e0, e1] = [pt(t0, side), pt(t1, side)];
        pos.push(...c0, ...e0, ...e1, ...c0, ...e1, ...c1);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Palm trunk: slender, slightly tapered, 1 m tall (scaled per tree). */
export const palmTrunkGeometry = () => new CylinderGeometry(0.16, 0.24, 1, 7).translate(0, 0.5, 0);

/** Broadleaf crown: three overlapping lumps, about 1 m radius. */
export function crownGeometry() {
  const lump = (r: number, x: number, y: number, z: number) => new IcosahedronGeometry(r, 1).translate(x, y, z);
  return mergeGeometries([lump(1, 0, 0, 0), lump(0.75, 0.55, 0.25, 0.3), lump(0.7, -0.5, 0.15, -0.35)], false)!;
}

export const trunkGeometry = () => new CylinderGeometry(0.12, 0.2, 1, 6).translate(0, 0.5, 0);
export const shrubGeometry = () => new IcosahedronGeometry(1, 0).scale(1, 0.65, 1).translate(0, 0.45, 0);

/** Car, 4.4 m long along local +X: painted body, dark glass and wheels, head and tail lights. */
export function carGeometries() {
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new BoxGeometry(w, h, d).translate(x, y, z);
  const body = mergeGeometries([box(4.4, 0.7, 1.8, 0, 0.6, 0), box(2.3, 0.55, 1.58, -0.25, 1.22, 0)], false)!;
  const wheels = [-1.4, 1.4].flatMap((x) =>
    [-0.82, 0.82].map((z) => new CylinderGeometry(0.33, 0.33, 0.24, 10).rotateX(Math.PI / 2).translate(x, 0.33, z)),
  );
  const dark = mergeGeometries([box(2.36, 0.42, 1.62, -0.25, 1.24, 0), ...wheels], false)!;
  const head = mergeGeometries([box(0.05, 0.14, 0.35, 2.2, 0.72, 0.6), box(0.05, 0.14, 0.35, 2.2, 0.72, -0.6)], false)!;
  const tail = mergeGeometries([box(0.05, 0.12, 0.4, -2.2, 0.78, 0.6), box(0.05, 0.12, 0.4, -2.2, 0.78, -0.6)], false)!;
  return { body, dark, head, tail };
}

/** Street light for the median: 9 m pole with two arms (along ±Z), and its two lamp heads. */
export function streetLightGeometries() {
  const pole = new CylinderGeometry(0.08, 0.12, 9, 8).translate(0, 4.5, 0);
  const arms = [1, -1].map((s) => new BoxGeometry(0.08, 0.08, 1.8).translate(0, 8.9, s * 0.9));
  const heads = [1, -1].map((s) => new BoxGeometry(0.28, 0.12, 0.6).translate(0, 8.82, s * 1.75));
  return { pole: mergeGeometries([pole, ...arms], false)!, heads: mergeGeometries(heads, false)! };
}

/**
 * A straight flight of stairs climbing `height` from the ground up to a deck edge. Local frame: +X along the
 * wall, +Z away from the wall (down the flight); the top step meets the wall at z = 0.
 */
export function stairsGeometry(width: number, height: number, steps = 12, tread = 0.32) {
  const rise = height / (steps + 1);
  const boxes = Array.from({ length: steps }, (_, i) => {
    const top = height - (i + 1) * rise;
    return new BoxGeometry(width, top, tread).translate(0, top / 2, (i + 0.5) * tread);
  });
  // cheek walls
  const len = steps * tread;
  const cheek = (x: number) => new BoxGeometry(0.25, height * 0.55, len).translate(x, (height * 0.55) / 2, len / 2);
  return mergeGeometries([...boxes, cheek(-width / 2 - 0.12), cheek(width / 2 + 0.12)], false)!;
}

/** Simple timber pergola, 1 m × 1 m footprint scaled per instance: four posts and roof slats. */
export function pergolaGeometry(w: number, d: number, h = 2.8) {
  const parts: BufferGeometry[] = [];
  for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) for (const z of [-d / 2 + 0.1, d / 2 - 0.1]) parts.push(new BoxGeometry(0.18, h, 0.18).translate(x, h / 2, z));
  for (const z of [-d / 2 + 0.1, d / 2 - 0.1]) parts.push(new BoxGeometry(w + 0.3, 0.22, 0.16).translate(0, h, z));
  for (let x = -w / 2; x <= w / 2 + 1e-6; x += 0.45) parts.push(new BoxGeometry(0.08, 0.16, d + 0.3).translate(x, h + 0.18, 0));
  return mergeGeometries(parts, false)!;
}
