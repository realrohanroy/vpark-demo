/**
 * Facade layout of each traced flat: where its balcony is cut into the front wall, which wall pieces are
 * glazing, solid panel or a pier with a slim window, and where the charcoal joints between flats run.
 * Pure data (no React) so the camera rig and the meshes share it.
 */
import { FLOORS, FLOOR_HEIGHT, SLAB, centroid, floorY, type Unit } from '../data/project';
import { TRACED_FLATS, type TracedFlat, type Vec2 } from '../data/site';
import { scalePoly } from './prism';

/** Wall kinds, which are also the material slots of a flat's mesh. */
export const WALL = { panel: 0, glass: 1, pier: 2 } as const;
export type WallKind = (typeof WALL)[keyof typeof WALL];

/** Each flat is drawn 1.5 % smaller than its outline so neighbours read as separate homes. */
export const FLAT_GAP = 0.985;
/** How deep the balconies are cut into the front wall (metres). */
export const BALCONY_DEPTH = 1.5;

export interface Balcony {
  /** Centre of the balcony's open (outer) edge. */
  centre: Vec2;
  /** Outward direction of the facade. */
  n: Vec2;
  /** Unit vector along the facade (local +X when local +Z = n). */
  along: Vec2;
  span: number;
  depth: number;
}

export interface FlatFacade {
  /** Outline with the balcony recess cut in, and the wall kind of each edge (edge i runs from point i to i + 1). */
  outline: Vec2[];
  kinds: WallKind[];
  balcony: Balcony;
  /** Ends of the front wall on the traced (unscaled) outline: where the joints to the neighbours run. */
  frontEnds: [Vec2, Vec2];
}

const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
const add = (a: Vec2, b: Vec2, s = 1): Vec2 => [a[0] + b[0] * s, a[1] + b[1] * s];
const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1];
const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Index of the front edge: the longest edge facing outward, on the outer side of the flat. */
function frontEdge(poly: readonly Vec2[], n: Vec2) {
  const c = centroid(poly);
  let best = -1;
  let bestLen = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const e = sub(b, a);
    const len = Math.hypot(e[0], e[1]);
    if (len < 0.5) continue;
    const facesOut = Math.abs(dot([e[1] / len, -e[0] / len], n)) > 0.8;
    const onOuterSide = dot(sub(lerp(a, b, 0.5), c), n) > 0;
    if (facesOut && onOuterSide && len > bestLen) {
      best = i;
      bestLen = len;
    }
  }
  return best;
}

function buildFacade(f: TracedFlat): FlatFacade {
  const n: Vec2 = [f.outward[0], f.outward[1]];
  const traced = f.shape as readonly Vec2[];
  const tracedFront = frontEdge(traced, n);
  const frontEnds: [Vec2, Vec2] = [traced[tracedFront], traced[(tracedFront + 1) % traced.length]];

  const poly = scalePoly(traced, FLAT_GAP, centroid(traced));
  const i = frontEdge(poly, n);
  const a = poly[i];
  const b = poly[(i + 1) % poly.length];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  // balcony across ~60 % of the frontage, at alternate ends of neighbouring flats (the sawtooth rhythm of the renders)
  const span = Math.min(len - 1.2, len * 0.62);
  const margin = 0.3 / len;
  const [t0, t1] = f.slot % 2 === 0 ? [margin, margin + span / len] : [1 - margin - span / len, 1 - margin];
  const p0 = lerp(a, b, t0);
  const p1 = lerp(a, b, t1);
  const q0 = add(p0, n, -BALCONY_DEPTH);
  const q1 = add(p1, n, -BALCONY_DEPTH);

  const outline: Vec2[] = [];
  const kinds: WallKind[] = [];
  for (let k = 0; k < poly.length; k++) {
    outline.push(poly[k]);
    if (k !== i) {
      kinds.push(WALL.panel);
      continue;
    }
    // a → p0 (pier) → q0 (recess side) → q1 (glazing) → p1 (recess side) → b (pier)
    const pier = (from: Vec2, to: Vec2) => (Math.hypot(to[0] - from[0], to[1] - from[1]) > 1 ? WALL.pier : WALL.panel);
    kinds.push(pier(a, p0));
    outline.push(p0, q0, q1, p1);
    kinds.push(WALL.panel, WALL.glass, WALL.panel, pier(p1, b));
  }

  const ab = sub(b, a);
  let along: Vec2 = [ab[0] / len, ab[1] / len];
  // keep local +X = along when local +Z = n (rotation about Y by atan2(n.x, n.z))
  if (dot(along, [n[1], -n[0]]) < 0) along = [-along[0], -along[1]];
  return {
    outline,
    kinds,
    balcony: { centre: lerp(p0, p1, 0.5), n, along, span: span, depth: BALCONY_DEPTH },
    frontEnds,
  };
}

const FACADES = new Map<string, FlatFacade>(TRACED_FLATS.map((f) => [`${f.block}${f.slot}`, buildFacade(f)]));

export function facadeOf(f: TracedFlat): FlatFacade {
  return FACADES.get(`${f.block}${f.slot}`)!;
}

/** Floor (top of slab) and ceiling heights of a flat's balcony. */
export function balconyLevels(u: Unit) {
  const floor = floorY(u.floor) + SLAB;
  const ceiling = floorY(u.floor) + FLOOR_HEIGHT; // underside of the next slab, or of the roof on the top floor
  return { floor, ceiling, top: u.floor === FLOORS };
}

/** Where to stand in balcony view: a little behind the rail, eye height, looking out. */
export function balconyEye(u: Unit) {
  const { centre, n, depth } = facadeOf(u.slot).balcony;
  const [x, z] = add(centre, n, -depth * 0.55);
  return { x, y: balconyLevels(u).floor + 1.6, z, n };
}

/** Vertical charcoal joints between neighbouring flats (deduplicated), with the top floor each one rises to. */
export function facadeJoints(): { p: Vec2; along: Vec2; n: Vec2; topFloor: number }[] {
  const out: { p: Vec2; along: Vec2; n: Vec2; topFloor: number }[] = [];
  for (const f of TRACED_FLATS) {
    const fac = facadeOf(f);
    for (const p of fac.frontEnds) {
      const near = out.find((j) => Math.hypot(j.p[0] - p[0], j.p[1] - p[1]) < 0.9);
      if (near) {
        near.topFloor = Math.max(near.topFloor, f.topFloor);
        continue;
      }
      out.push({ p, along: fac.balcony.along, n: fac.balcony.n, topFloor: f.topFloor });
    }
  }
  return out;
}
