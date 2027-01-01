/**
 * Illustrative surroundings for V Park: a procedural neighbourhood in the character of west Jaipur's edge
 * (plotted colonies, a shop strip on the main road, a temple, parks, half-built houses, fields, far hills).
 * NOT a survey of the real street: replace with map data when we have it.
 *
 * Pure data, no three.js, so the aerial view, the tour's windows and Blender (blender/export_plan.mjs)
 * all build the same place. Metres, same axes as the site: x east, z south, origin at the towers.
 */

export const PLOT = { minX: -108, maxX: 96, minZ: -38, maxZ: 60 };
/** Main road: runs along x. Half-width covers both carriageways and the median. */
export const ROAD = { z: 74, half: 9, length: 2600 };
export const LANE = 7;
export const GATE_X = -36;
/** Half-size of the area the layout covers. */
export const CITY_R = 940;
/**
 * Where the toured 2 BHK stands when you look out of its windows: a south-side flat in Tower B, its balcony
 * facing the pool and the main road. The plan is turned half a circle, so plan "up" (-z) looks to world +z.
 */
export const FLAT = { x: -10.7, z: 6.7, planX: 11, planZ: 19 };
/** The same for the 1 RK flat next door in Tower B. */
export const FLAT_1RK = { x: -16.6, z: 5.45, planX: 7.8, planZ: 10.5 };
/** Buildings closer than this to the plot get balconies, tanks, walls and so on. */
export const NEAR = 300;

export type BuildingKind = 'house' | 'flats' | 'shop' | 'shed';
export interface Building {
  x: number;
  z: number;
  w: number;
  d: number;
  floors: number;
  h: number;
  /** which way the front looks: 1 = +z, -1 = -z */
  front: 1 | -1;
  kind: BuildingKind;
  tint: string;
  near: boolean;
  /** 0-1, for per-building variation */
  rnd: number;
}
/** A small box of building trim, furniture or street hardware. */
export interface Part {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  c: string;
}
export interface Tank {
  x: number;
  y: number;
  z: number;
  r: number;
  h: number;
  c: string;
}
export type PatchKind = 'field' | 'scrub' | 'yard' | 'park' | 'maidan' | 'paved';
export interface Patch {
  x: number;
  z: number;
  w: number;
  d: number;
  kind: PatchKind;
  rnd: number;
}
export type TreeKind = 'neem' | 'ashoka' | 'palm' | 'shrub';
export interface Tree {
  x: number;
  z: number;
  s: number;
  kind: TreeKind;
  rnd: number;
  near: boolean;
}
export interface LaneRect {
  x: number;
  z: number;
  w: number;
  d: number;
}
export type VehicleKind = 'car' | 'auto' | 'bus' | 'bike';
export interface Vehicle {
  x: number;
  z: number;
  /** heading, radians about Y; 0 = facing +x */
  r: number;
  kind: VehicleKind;
  c: string;
}

function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WALLS = [
  '#f0e4cf', '#ead7b9', '#e6cda9', '#f3ecdf', '#e2bfa0', '#d9a987', '#efe2d2', '#dcd8cf', '#f1dcc0',
  '#cfd8d2', '#e9d0c2', '#f4efe6', '#d8b18c', '#c9d3da',
];
const SIGNS = ['#c8372d', '#1f5fa8', '#e0a021', '#2c7d4f', '#f2eee6', '#7a2f6b', '#d8632a', '#173a5e'];
const CARS = ['#f4f4f2', '#eceae6', '#c9ccd0', '#3a3f47', '#7b1f24', '#22406b', '#8a8f96', '#f4f4f2', '#b9a98c'];

/** Distance from the plot's edge (0 inside). */
function plotDist(x: number, z: number) {
  const dx = Math.max(PLOT.minX - x, 0, x - PLOT.maxX);
  const dz = Math.max(PLOT.minZ - z, 0, z - PLOT.maxZ);
  return Math.hypot(dx, dz);
}

function build() {
  const r = rng(5154);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const buildings: Building[] = [];
  const parts: Part[] = [];
  const tanks: Tank[] = [];
  const patches: Patch[] = [];
  const trees: Tree[] = [];
  const lanes: LaneRect[] = [];
  const parked: Vehicle[] = [];

  const part = (x: number, y: number, z: number, w: number, h: number, d: number, c: string) =>
    parts.push({ x, y, z, w, h, d, c });
  const tree = (x: number, z: number, s: number, kind: TreeKind) =>
    trees.push({ x, z, s, kind, rnd: r(), near: plotDist(x, z) < 170 });

  // ---- street grid ----
  const north: number[] = [];
  for (let x = -114; x > -CITY_R; x -= 72) north.unshift(x);
  for (let x = 102; x < CITY_R; x += 72) north.push(x);
  const south = [...north, -36, 33].sort((a, b) => a - b);
  const zNorth = [10];
  for (let z = -44; z > -CITY_R; z -= 56) zNorth.unshift(z);
  const zSouth: number[] = [];
  for (let z = 142; z < CITY_R; z += 56) zSouth.push(z);

  const L = LANE / 2;
  const top = ROAD.z - ROAD.half - 3.5; // far edge of the footpath
  const bottom = ROAD.z + ROAD.half + 3.5;

  const cells: { x1: number; x2: number; z1: number; z2: number; road: boolean }[] = [];
  const addCells = (xs: number[], zs: [number, number, boolean][]) => {
    for (let i = 0; i < xs.length - 1; i++)
      for (const [z1, z2, road] of zs) cells.push({ x1: xs[i] + L, x2: xs[i + 1] - L, z1, z2, road });
  };
  addCells(south, zNorth.slice(0, -2).map((z, i): [number, number, boolean] => [z + L, zNorth[i + 1] - L, false]));
  addCells(north, [
    [-44 + L, 10 - L, false],
    [10 + L, top, true],
  ]);
  addCells(south, [
    [bottom, zSouth[0] - L, true],
    ...zSouth.slice(0, -1).map((z, i): [number, number, boolean] => [z + L, zSouth[i + 1] - L, false]),
  ]);

  // ---- helpers that dress one building ----
  const dress = (b: Building) => {
    const x1 = b.x - b.w / 2;
    const fz = b.z + (b.front * b.d) / 2;
    const white = '#f3eee4';
    const H = b.h / b.floors;
    if (b.kind === 'shed') return;
    // stair room and tanks on the roof
    const mx = b.x + (r() - 0.5) * (b.w - 4);
    const mz = b.z - b.front * (b.d / 2 - 2);
    part(mx, b.h + 1.25, mz, 3.1, 2.5, 3.2, b.tint);
    part(mx, b.h + 2.56, mz, 3.6, 0.14, 3.7, white);
    const nTanks = b.kind === 'flats' ? 4 : 1 + Math.floor(r() * 2);
    for (let i = 0; i < nTanks; i++) {
      const c = r() < 0.6 ? '#1d1e20' : '#e9e6dd';
      const onMumty = i === 0 && r() < 0.6;
      const tx = onMumty ? mx : b.x + (r() - 0.5) * (b.w - 2.4);
      const tz = onMumty ? mz : b.z + (r() - 0.5) * (b.d - 2.4);
      tanks.push({ x: tx, y: b.h + (onMumty ? 2.63 : 0.5), z: tz, r: 0.55 + r() * 0.2, h: 1.1 + r() * 0.5, c });
      if (!onMumty) part(tx, b.h + 0.25, tz, 1.3, 0.5, 1.3, '#a99c88');
    }
    if (r() < 0.3) {
      // rooftop solar
      const n = 2 + Math.floor(r() * 3);
      for (let i = 0; i < n; i++) part(b.x - b.w * 0.2 + i * 1.15, b.h + 0.75, b.z + b.front * b.d * 0.12, 1, 0.06, 2, '#1b2a45');
    }
    // balconies with chajjas on the front
    const bays = Math.max(2, Math.round(b.w / 3.3));
    const bay = b.w / bays;
    const from = r() < 0.5 ? 0 : Math.max(0, bays - 2);
    const span = b.kind === 'flats' ? bays : Math.min(bays, 1 + Math.floor(r() * 2));
    const deep = 1 + r() * 0.5;
    for (let f = 1; f < b.floors; f++) {
      const bw = span * bay - 0.2;
      const bx = x1 + ((b.kind === 'flats' ? 0 : from) + span / 2) * bay;
      const cx = Math.max(x1 + bw / 2, Math.min(x1 + b.w - bw / 2, bx));
      const y = f * H;
      part(cx, y + 0.02, fz + b.front * deep * 0.5, bw, 0.16, deep, white);
      part(cx, y + 0.55, fz + b.front * (deep - 0.05), bw, 0.95, 0.08, b.rnd < 0.5 ? b.tint : '#8d969c');
    }
    for (let f = 0; f < b.floors; f++)
      if (b.kind === 'house' && r() < 0.8) part(b.x, (f + 1) * H - 0.62, fz + b.front * 0.22, b.w, 0.08, 0.45, white);
    // split AC units
    for (let i = 0; i < 2; i++)
      if (r() < 0.55)
        part(b.x + (r() < 0.5 ? -1 : 1) * (b.w / 2 + 0.16), (0.7 + Math.floor(r() * b.floors)) * H, b.z + (r() - 0.5) * b.d * 0.7, 0.32, 0.6, 0.85, '#e8e8e4');
  };

  const house = (x: number, z: number, w: number, d: number, front: 1 | -1, kind: BuildingKind, floors: number) => {
    const H = kind === 'shop' ? 3.4 : 3.1;
    const near = plotDist(x, z) < NEAR;
    const b: Building = { x, z, w, d, floors, h: kind === 'shed' ? 6 : floors * H + 0.4, front, kind, tint: pick(WALLS), near, rnd: r() };
    buildings.push(b);
    if (near) dress(b);
    return b;
  };

  /** A house being built: bare concrete slabs, columns and a little brickwork. */
  const shell = (x: number, z: number, w: number, d: number, floors: number) => {
    const c = '#a7a299';
    for (let f = 1; f <= floors; f++) part(x, f * 3.1, z, w, 0.18, d, c);
    for (let f = 0; f <= floors; f++) {
      const h = f === floors ? 1.1 : 3.1; // starter bars above the last slab
      for (const px of [-1, 0, 1]) for (const pz of [-1, 0, 1]) part(x + px * (w / 2 - 0.3), f * 3.1 + h / 2, z + pz * (d / 2 - 0.3), 0.28, h, 0.28, c);
      if (f < floors && r() < 0.7) part(x + w / 2 - 0.2, f * 3.1 + 1.5, z, 0.2, 2.9, d - 0.8, '#a8583c');
      if (f < floors && r() < 0.5) part(x, f * 3.1 + 1.2, z - d / 2 + 0.2, w - 0.8, 2.3, 0.2, '#a8583c');
    }
    part(x + w / 2 + 1.6, 0.4, z + d / 2 + 1, 2.4, 0.8, 1.6, '#9c5138'); // brick stack
  };

  const row = (c: (typeof cells)[number], front: 1 | -1, shops: boolean, dist: number) => {
    const mid = (c.z1 + c.z2) / 2;
    const half = (c.z2 - c.z1) / 2;
    const edge = front > 0 ? c.z2 : c.z1;
    const near = dist < NEAR;
    let x = c.x1 + 0.6;
    while (x < c.x2 - 7) {
      let w = (shops ? 8 : 9) + r() * 6;
      if (c.x2 - (x + w) < 7) w = c.x2 - x - 0.6;
      const cx = x + w / 2;
      x += w;
      const setback = shops ? 0.4 : 2.2 + r() * 2.2;
      const gone = r();
      if (gone < (dist > 420 ? 0.34 : 0.1)) {
        patches.push({ x: cx, z: mid + (front * half) / 2, w: w - 0.6, d: half - 0.6, kind: 'scrub', rnd: r() });
        if (r() < 0.6) tree(cx + (r() - 0.5) * w * 0.5, mid + front * half * (0.3 + r() * 0.5), 0.5 + r() * 0.5, r() < 0.6 ? 'shrub' : 'neem');
        continue;
      }
      const d = Math.min(half - setback - 2, 11 + r() * 8);
      const z = edge - front * (setback + d / 2);
      if (near && !shops && gone > 0.95) {
        shell(cx, z, w - 2, d, 1 + Math.floor(r() * 3));
        patches.push({ x: cx, z: mid + (front * half) / 2, w: w - 0.6, d: half - 0.6, kind: 'scrub', rnd: r() });
        continue;
      }
      const t = r();
      const floors = shops ? 2 + Math.floor(t * 3) : t < 0.2 ? 1 : t < 0.62 ? 2 : t < 0.9 ? 3 : 4;
      house(cx, z, w - (shops ? 0.15 : 0.5 + r() * 1.4), d, front, shops ? 'shop' : 'house', floors);
      patches.push({ x: cx, z: mid + (front * half) / 2, w: w - 0.3, d: half - 0.3, kind: shops ? 'paved' : 'yard', rnd: r() });
      if (near && !shops) {
        // low compound wall, gate piers, a tree or a car in the forecourt
        const wall = r() < 0.5 ? '#e9dfcd' : '#d4b597';
        const wz = edge - front * 0.2;
        part(cx - w * 0.3, 0.7, wz, w * 0.38, 1.4, 0.18, wall);
        part(cx + w * 0.34, 0.7, wz, w * 0.3, 1.4, 0.18, wall);
        part(cx - w * 0.1, 0.95, wz, 0.4, 1.9, 0.4, wall);
        part(cx + w * 0.18, 0.95, wz, 0.4, 1.9, 0.4, wall);
        part(x - 0.1, 0.7, edge - front * (setback + 1) * 0.5, 0.15, 1.4, setback + 1, wall);
      }
      if (!shops && r() < 0.45) tree(cx + w * 0.3, edge - front * 1.2, 0.45 + r() * 0.45, r() < 0.5 ? 'neem' : r() < 0.6 ? 'shrub' : 'ashoka');
      if (r() < 0.35) tree(cx, mid + front * 2, 0.6 + r() * 0.6, r() < 0.12 ? 'palm' : 'neem');
      if (near && r() < (shops ? 0.75 : 0.4))
        parked.push({ x: cx + (r() - 0.5) * 3, z: edge + front * (shops ? 1.6 : 1.1), r: shops ? 0 : r() < 0.5 ? 0 : Math.PI, kind: r() < 0.35 ? 'bike' : r() < 0.15 ? 'auto' : 'car', c: pick(CARS) });
      if (near && shops) {
        // projecting signboard and awning over the shopfront
        const sz = edge - front * setback;
        part(cx, 3.55, sz + front * 0.15, w - 0.7, 0.95, 0.22, pick(SIGNS));
        if (r() < 0.6) part(cx, 2.85, sz + front * 0.75, w - 1, 0.07, 1.4, pick(SIGNS));
      }
    }
  };

  // ---- fill every block ----
  for (const c of cells) {
    const cx = (c.x1 + c.x2) / 2;
    const cz = (c.z1 + c.z2) / 2;
    const w = c.x2 - c.x1;
    const d = c.z2 - c.z1;
    if (cx > PLOT.minX && cx < PLOT.maxX && cz > PLOT.minZ && cz < PLOT.maxZ) continue; // V Park itself
    const dist = plotDist(cx, cz);
    const special = (x: number, z: number) => x > c.x1 && x < c.x2 && z > c.z1 && z < c.z2;

    if (special(-150, 40)) {
      // temple court, next to the project on the main road (the temple itself is TEMPLE below)
      patches.push({ x: cx, z: cz, w, d, kind: 'paved', rnd: 0.3 });
      for (let i = 0; i < 9; i++) tree(c.x1 + 5 + (i * (w - 10)) / 8, c.z1 + 3, 0.7 + r() * 0.4, i % 3 ? 'ashoka' : 'neem');
      for (const s of [-1, 1]) tree(cx + s * 24, c.z2 - 6, 1.5, 'neem');
      continue;
    }
    if (special(0, 168) || (!c.road && dist < 520 && r() < 0.05)) {
      patches.push({ x: cx, z: cz, w, d, kind: 'park', rnd: r() });
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        tree(cx + Math.cos(a) * (w / 2 - 4), cz + Math.sin(a) * (d / 2 - 4), 0.8 + r() * 0.6, r() < 0.2 ? 'palm' : 'neem');
      }
      for (let i = 0; i < 12; i++) tree(cx + (r() - 0.5) * w * 0.7, cz + (r() - 0.5) * d * 0.7, 0.5 + r() * 0.5, r() < 0.5 ? 'shrub' : 'neem');
      continue;
    }
    if (special(-10, -72) || (!c.road && dist < 600 && r() < 0.03)) {
      patches.push({ x: cx, z: cz, w, d, kind: 'maidan', rnd: r() }); // open ground with a cricket pitch
      for (let i = 0; i < 9; i++) tree(c.x1 + 4 + r() * (w - 8), r() < 0.5 ? c.z1 + 3 : c.z2 - 3, 0.9 + r() * 0.6, 'neem');
      continue;
    }

    const nearRoad = c.road && Math.abs(cx) < 620;
    const urban = nearRoad ? 0.95 : 1.12 - dist / 640;
    if (r() > urban) {
      if (r() < 0.14 && dist > 200) {
        // workshop / godown
        for (let i = 0; i < 2; i++) house(c.x1 + w * (0.27 + 0.46 * i), cz, w * 0.4, d * 0.6, 1, 'shed', 1);
        patches.push({ x: cx, z: cz, w, d, kind: 'scrub', rnd: r() });
        continue;
      }
      const n = 1 + Math.floor(r() * 3);
      for (let i = 0; i < n; i++)
        patches.push({ x: c.x1 - L + ((w + LANE) * (i + 0.5)) / n, z: cz, w: (w + LANE) / n - 0.8, d: d + LANE - 1, kind: r() < 0.72 ? 'field' : 'scrub', rnd: r() });
      const k = 2 + Math.floor(r() * 4);
      for (let i = 0; i < k; i++) tree(c.x1 + r() * w, r() < 0.5 ? c.z1 : c.z2, 0.7 + r() * 0.8, r() < 0.15 ? 'shrub' : 'neem');
      if (r() < 0.25) house(c.x1 + 8, cz, 9, 8, 1, 'house', 1);
      continue;
    }
    if (!c.road && dist > 60 && r() < 0.09) {
      // a mid-rise apartment block with parking court
      const fl = 5 + Math.floor(r() * 6);
      const pair = w > 50;
      for (const s of pair ? [-1, 1] : [0]) house(cx + s * w * 0.24, cz, pair ? w * 0.34 : w * 0.6, 15 + r() * 5, r() < 0.5 ? 1 : -1, 'flats', fl);
      patches.push({ x: cx, z: cz, w, d, kind: 'paved', rnd: r() });
      for (let i = 0; i < 12; i++) tree(c.x1 + 3 + ((i % 6) * (w - 6)) / 5, i < 6 ? c.z1 + 2.5 : c.z2 - 2.5, 0.7 + r() * 0.3, r() < 0.5 ? 'ashoka' : 'neem');
      continue;
    }
    const roadFront: 1 | -1 | 0 = c.road ? (cz < ROAD.z ? 1 : -1) : 0;
    row(c, 1, roadFront === 1, dist);
    row(c, -1, roadFront === -1, dist);
  }

  // ---- lanes ----
  for (const x of north) lanes.push({ x, z: (-CITY_R + top) / 2, w: LANE, d: CITY_R + top });
  for (const x of south) lanes.push({ x, z: (bottom + CITY_R) / 2, w: LANE, d: CITY_R - bottom });
  for (const x of [GATE_X, 33]) lanes.push({ x, z: (-CITY_R - 44) / 2, w: LANE, d: CITY_R - 44 });
  for (const z of zSouth) lanes.push({ x: 0, z, w: CITY_R * 2, d: LANE });
  for (const z of zNorth)
    if (z === 10) {
      lanes.push({ x: (-CITY_R - 114) / 2, z, w: CITY_R - 114 + LANE, d: LANE });
      lanes.push({ x: (CITY_R + 102) / 2, z, w: CITY_R - 102 + LANE, d: LANE });
    } else lanes.push({ x: 0, z, w: CITY_R * 2, d: LANE });

  // ---- main-road planting: a tree line on both footpaths, shrubs on the median ----
  for (let x = -640; x <= 640; x += 13) {
    if (Math.abs(x - GATE_X) > 13) tree(x + r() * 3, ROAD.z - ROAD.half - 2, 0.85 + r() * 0.45, 'neem');
    if (south.every((s) => Math.abs(s - x - 6) > 6)) tree(x + 6 + r() * 3, ROAD.z + ROAD.half + 2, 0.7 + r() * 0.4, r() < 0.15 ? 'palm' : 'neem');
  }
  for (let x = -420; x <= 420; x += 3.2) if (Math.abs(x - GATE_X) > 9) tree(x, ROAD.z, 0.42 + r() * 0.16, 'shrub');

  // ---- inside the V Park plot ----
  for (let x = PLOT.minX + 4; x <= PLOT.maxX - 4; x += 6) {
    tree(x, PLOT.minZ + 1.8, 0.8 + r() * 0.3, 'ashoka');
    if (Math.abs(x - GATE_X) > 9) tree(x, PLOT.maxZ - 1.8, 0.8 + r() * 0.25, 'ashoka');
  }
  for (let z = PLOT.minZ + 8; z <= PLOT.maxZ - 8; z += 6) {
    tree(PLOT.minX + 1.8, z, 0.8 + r() * 0.3, 'ashoka');
    tree(PLOT.maxX - 1.8, z, 0.8 + r() * 0.3, 'ashoka');
  }
  const free = (x: number, z: number) =>
    !(x > -21 && x < 17 && z > 26 && z < 46) && // pool deck
    !(x > -88 && x < -68 && z > 22 && z < 38) && // play area
    !(x > 38 && z < 50) && // tower C
    Math.abs(x - GATE_X) > 6;
  for (let i = 0; i < 60; i++) {
    const x = -98 + r() * 180;
    const z = 20 + r() * 28;
    if (free(x, z)) tree(x, z, 0.5 + r() * 0.5, r() < 0.2 ? 'palm' : r() < 0.45 ? 'shrub' : 'neem');
  }
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) tree(-2 + s * 17.5, 29 + i * 4.6, 0.75 + r() * 0.15, 'palm');

  // moving traffic: kept left, as in India (eastbound uses the north carriageway)
  const traffic: (Vehicle & { v: number })[] = [];
  for (let i = 0; i < 46; i++) {
    const east = i % 2 === 0;
    const outer = r() < 0.5;
    const k = r();
    const kind: VehicleKind = k < 0.5 ? 'car' : k < 0.7 ? 'auto' : k < 0.94 ? 'bike' : 'bus';
    const off = outer || kind === 'auto' || kind === 'bus' ? 6.4 : 2.9;
    traffic.push({
      x: -560 + (i / 46) * 1120 + r() * 14,
      z: ROAD.z + (east ? -off : off),
      r: east ? 0 : Math.PI,
      kind,
      c: pick(CARS),
      v: (kind === 'auto' ? 8 : kind === 'bus' ? 7.5 : 10.5) + (outer ? 0 : 3),
    });
  }

  const lamps: { x: number; z: number }[] = [];
  for (let x = -504; x <= 504; x += 28) if (Math.abs(x - GATE_X) > 8) lamps.push({ x, z: ROAD.z });
  const poles: { x: number; z: number }[][] = [];
  for (const z of [142 - 4.1, -44 - 4.1]) poles.push(Array.from({ length: 17 }, (_, i) => ({ x: -256 + i * 32, z })));

  return { buildings, parts, tanks, patches, trees, lanes, parked, traffic, lamps, poles };
}

export const TEMPLE = { x: -150, z: 38 };
export const WATER_TOWER = { x: 139, z: -72 };
export const CITY = build();
