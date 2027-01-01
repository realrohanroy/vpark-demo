import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from 'three';
import type { Vec2 } from '../data/site';

/** Signed area of an x/z polygon (positive = counter-clockwise with x right and z up). */
export function signedArea(poly: readonly Vec2[]) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, z0] = poly[i];
    const [x1, z1] = poly[(i + 1) % poly.length];
    a += x0 * z1 - x1 * z0;
  }
  return a / 2;
}

/** Scales a polygon about a point (used to open small gaps between neighbouring flats). */
export function scalePoly(poly: readonly Vec2[], s: number, about: Vec2): Vec2[] {
  return poly.map(([x, z]) => [about[0] + (x - about[0]) * s, about[1] + (z - about[1]) * s]);
}

/** Largest distance of the polygon past `c` along the unit direction `n`. */
export function reach(poly: readonly Vec2[], c: Vec2, n: Vec2) {
  return Math.max(...poly.map(([x, z]) => (x - c[0]) * n[0] + (z - c[1]) * n[1]));
}

/**
 * Upright prism from an x/z outline: walls plus top and bottom caps, from y = 0 to y = height.
 * Wall UVs: u = metres along the outline / tile, v = 0 at the bottom to 1 at the top, so a facade texture
 * repeats every `tile` metres. Caps sample one point of the texture (`capUv`).
 */
export function prismGeometry(outline: readonly Vec2[], height: number, tile = 3.6, capUv: Vec2 = [0.03, 0.03]) {
  const poly = signedArea(outline) < 0 ? [...outline].reverse() : [...outline]; // counter-clockwise (x right, z up)
  const pos: number[] = [];
  const uv: number[] = [];
  const tri = (a: number[], b: number[], c: number[], ua: Vec2, ub: Vec2, uc: Vec2, wantUp?: number[]) => {
    // flip the triangle if its normal points the wrong way
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const nrm = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    const ok = !wantUp || nrm[0] * wantUp[0] + nrm[1] * wantUp[1] + nrm[2] * wantUp[2] >= 0;
    const [p, q, r] = ok ? [a, b, c] : [a, c, b];
    const [up, uq, ur] = ok ? [ua, ub, uc] : [ua, uc, ub];
    pos.push(...p, ...q, ...r);
    uv.push(...up, ...uq, ...ur);
  };

  // walls
  let run = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, z0] = poly[i];
    const [x1, z1] = poly[(i + 1) % poly.length];
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 1e-4) continue;
    const out = [(z1 - z0) / len, 0, -(x1 - x0) / len]; // outward for a counter-clockwise outline
    const u0 = run / tile;
    const u1 = (run + len) / tile;
    run += len;
    const a = [x0, 0, z0];
    const b = [x1, 0, z1];
    const c = [x1, height, z1];
    const d = [x0, height, z0];
    tri(a, b, c, [u0, 0], [u1, 0], [u1, 1], out);
    tri(a, c, d, [u0, 0], [u1, 1], [u0, 1], out);
  }

  // caps
  const contour = poly.map(([x, z]) => new Vector2(x, z));
  const faces = ShapeUtils.triangulateShape(contour, []);
  for (const [i, j, k] of faces) {
    const [a, b, c] = [poly[i], poly[j], poly[k]];
    tri([a[0], height, a[1]], [b[0], height, b[1]], [c[0], height, c[1]], capUv, capUv, capUv, [0, 1, 0]);
    tri([a[0], 0, a[1]], [b[0], 0, b[1]], [c[0], 0, c[1]], capUv, capUv, capUv, [0, -1, 0]);
  }

  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/**
 * Like prismGeometry, but each wall edge has a kind (0, 1, 2 …) that becomes its material group, so one mesh can
 * carry panel walls, glazing and piers. Kind 0 walls tile every `tile` metres along the outline; other kinds
 * stretch u from 0 to 1 across their edge (one door, one window). Caps go in group 0.
 * `kinds[i]` is the kind of the edge from outline[i] to outline[i + 1].
 */
export function facadePrism(outline: readonly Vec2[], kinds: readonly number[], height: number, tile = 3.6, capUv: Vec2 = [0.03, 0.03]) {
  const ccw = signedArea(outline) >= 0;
  const m = outline.length;
  const poly = ccw ? [...outline] : [...outline].reverse();
  // after reversing, edge j (poly[j] -> poly[j+1]) is original edge m-2-j
  const kindOf = (j: number) => (ccw ? kinds[j] : kinds[(m - 2 - j + 2 * m) % m]);
  const groups = new Map<number, { pos: number[]; uv: number[] }>();
  const bucket = (k: number) => {
    if (!groups.has(k)) groups.set(k, { pos: [], uv: [] });
    return groups.get(k)!;
  };
  const tri = (k: number, a: number[], b: number[], c: number[], ua: Vec2, ub: Vec2, uc: Vec2, wantUp: number[]) => {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const nrm = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    const ok = nrm[0] * wantUp[0] + nrm[1] * wantUp[1] + nrm[2] * wantUp[2] >= 0;
    const g = bucket(k);
    if (ok) {
      g.pos.push(...a, ...b, ...c);
      g.uv.push(...ua, ...ub, ...uc);
    } else {
      g.pos.push(...a, ...c, ...b);
      g.uv.push(...ua, ...uc, ...ub);
    }
  };

  let run = 0;
  for (let j = 0; j < m; j++) {
    const [x0, z0] = poly[j];
    const [x1, z1] = poly[(j + 1) % m];
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 1e-4) continue;
    const k = kindOf(j);
    const out = [(z1 - z0) / len, 0, -(x1 - x0) / len];
    const [u0, u1] = k === 0 ? [run / tile, (run + len) / tile] : [0, 1];
    run += len;
    const a = [x0, 0, z0];
    const b = [x1, 0, z1];
    const c = [x1, height, z1];
    const d = [x0, height, z0];
    tri(k, a, b, c, [u0, 0], [u1, 0], [u1, 1], out);
    tri(k, a, c, d, [u0, 0], [u1, 1], [u0, 1], out);
  }
  const faces = ShapeUtils.triangulateShape(
    poly.map(([x, z]) => new Vector2(x, z)),
    [],
  );
  for (const [i, j, k] of faces) {
    const [a, b, c] = [poly[i], poly[j], poly[k]];
    tri(0, [a[0], height, a[1]], [b[0], height, b[1]], [c[0], height, c[1]], capUv, capUv, capUv, [0, 1, 0]);
    tri(0, [a[0], 0, a[1]], [b[0], 0, b[1]], [c[0], 0, c[1]], capUv, capUv, capUv, [0, -1, 0]);
  }

  const pos: number[] = [];
  const uv: number[] = [];
  const g = new BufferGeometry();
  for (const k of [...groups.keys()].sort((x, y) => x - y)) {
    const b = groups.get(k)!;
    g.addGroup(pos.length / 3, b.pos.length / 3, k);
    pos.push(...b.pos);
    uv.push(...b.uv);
  }
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/** Flat, upward-facing polygon at height y (for lawns, paving, courts). */
export function flatGeometry(outline: readonly Vec2[], y = 0) {
  const poly = signedArea(outline) < 0 ? [...outline].reverse() : [...outline];
  const faces = ShapeUtils.triangulateShape(
    poly.map(([x, z]) => new Vector2(x, z)),
    [],
  );
  const pos: number[] = [];
  for (const [i, j, k] of faces) {
    const [a, b, c] = [poly[i], poly[j], poly[k]];
    // y part of (b - a) × (c - a): keep the triangle only in the order that faces up
    const up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0;
    for (const v of up ? [a, b, c] : [a, c, b]) pos.push(v[0], y, v[1]);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Is the point inside the polygon (even-odd rule)? */
export function inside(p: Vec2, poly: readonly Vec2[]) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}
