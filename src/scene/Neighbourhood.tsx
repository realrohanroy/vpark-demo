import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Euler,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Vector2,
  Vector3,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CITY, CITY_R, PLOT, ROAD, TEMPLE, WATER_TOWER, type Building, type Tree, type TreeKind, type VehicleKind } from '../data/cityLayout';
import { ROAD_WIDTH, SITE, type Vec2 } from '../data/site';
import { PHONE_QUERY, TOUCH_QUERY, matches } from '../ui/media';
import { TILE, glowTexture, grainTexture, groundMap, laneTexture, roadTexture, roofTexture, wallTexture, type WallStyle } from './cityTextures';
import { branchingTree, columnTree, leafMaterial, palmTree } from './flora';
import { unitBox } from './materials';
import { inside } from './prism';
import { scaleAbout, seeded } from './site/geo';
import { VEHICLE_KINDS, vehicleGeometry } from './vehicles';

const noRaycast = () => null;

/**
 * cityLayout.ts leaves a hole for a plot and a main road. This move lines that hole up with the traced site: the two
 * road centre lines meet, and the compound sits in the middle between the lanes on either side.
 */
const siteX = SITE.boundary.map((p) => p[0]);
const SHIFT = {
  x: (Math.min(...siteX) + Math.max(...siteX)) / 2 - (PLOT.minX + PLOT.maxX) / 2,
  z: SITE.roadEdge[0][1] + ROAD_WIDTH / 2 - ROAD.z,
};
/** Free ground around the compound, out to the nearest lanes (world metres). */
const BELT = { minX: PLOT.minX + SHIFT.x - 2, maxX: PLOT.maxX + SHIFT.x + 2, minZ: PLOT.minZ + SHIFT.z - 2 };
/** Phones and tablets get smaller textures and lighter trees. */
const LITE = matches(PHONE_QUERY) || matches(TOUCH_QUERY);

/* ---------- materials (made once, shared by the aerial view and the tour) ---------- */

/** Multiplies a fine grain over a surface, so it does not go flat when you zoom in. */
export function addGrain(m: MeshStandardMaterial, kind: 'soil' | 'grass' | 'paver', metres: number, strength = 1) {
  const tex = grainTexture(kind);
  m.onBeforeCompile = (s) => {
    s.uniforms.grainMap = { value: tex };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGrain;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvGrain = position.xz / ${metres.toFixed(1)};`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGrain;\nuniform sampler2D grainMap;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float grain = texture2D(grainMap, vGrain).r + texture2D(grainMap, vGrain * 0.137 + 0.31).r;
        diffuseColor.rgb *= 1.0 + (grain - 1.0) * ${strength.toFixed(2)};`,
      );
  };
  m.customProgramCacheKey = () => `grain-${kind}-${metres}-${strength}`;
  return m;
}

function makeMaterials() {
  const size = LITE ? 512 : 1024;
  const wall = {} as Record<WallStyle, MeshStandardMaterial>;
  for (const k of Object.keys(TILE) as WallStyle[]) {
    const { map, glow } = wallTexture(k, size);
    wall[k] = new MeshStandardMaterial({ map, emissiveMap: glow, emissive: new Color('#ffc27a'), emissiveIntensity: 0, vertexColors: true, roughness: 0.86 });
  }
  // things painted on the ground are pulled toward the camera, in layers, so they never flicker through each other
  const decal = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 };
  const onRoad = { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 };
  return {
    wall,
    plain: new MeshStandardMaterial({ map: roofTexture(), vertexColors: true, roughness: 0.95, side: DoubleSide }),
    part: new MeshStandardMaterial({ roughness: 0.85 }),
    tank: new MeshStandardMaterial({ roughness: 0.45 }),
    vehicle: new MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.15 }),
    ground: addGrain(new MeshStandardMaterial({ map: groundMap(LITE ? 1536 : 3072), roughness: 1 }), 'soil', 9, 0.8),
    far: new MeshStandardMaterial({ color: '#c9b594', roughness: 1 }),
    road: new MeshStandardMaterial({ map: roadTexture(), roughness: 0.9, ...decal }),
    lane: new MeshStandardMaterial({ map: laneTexture(), roughness: 0.95, ...decal }),
    path: addGrain(new MeshStandardMaterial({ color: '#c0b4a0', roughness: 0.95 }), 'paver', 4, 0.9),
    hill: new MeshStandardMaterial({ color: '#8f8a6a', roughness: 1, flatShading: true }),
    paint: new MeshStandardMaterial({ color: '#e9e5da', roughness: 0.8, ...onRoad }),
    stone: new MeshStandardMaterial({ color: '#f0e7da', roughness: 0.7 }),
    flag: new MeshStandardMaterial({ color: '#e2651f', roughness: 0.8, side: DoubleSide }),
    pole: new MeshStandardMaterial({ color: '#7d8287', roughness: 0.5, metalness: 0.4 }),
    lampHead: new MeshStandardMaterial({ color: '#e9e6df', emissive: new Color('#ffd79a'), emissiveIntensity: 0 }),
    pool: new MeshBasicMaterial({ map: glowTexture(), transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, fog: false, ...onRoad }),
    head: new MeshBasicMaterial({ map: glowTexture(), transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, fog: false, ...onRoad }),
    shade: new MeshBasicMaterial({ color: '#000', alphaMap: glowTexture(), transparent: true, opacity: 0.75, depthWrite: false, ...onRoad }),
    leaf: { neem: leafMaterial('broad'), ashoka: leafMaterial('narrow'), palm: leafMaterial('frond') },
  };
}
let shared: ReturnType<typeof makeMaterials> | null = null;
export const cityMaterials = () => (shared ??= makeMaterials());

/** Windows, shops and street lights come on at dusk. */
export function setCityTime(time: 'day' | 'dusk') {
  const M = cityMaterials();
  const on = time === 'dusk';
  for (const k of Object.keys(M.wall) as WallStyle[]) M.wall[k].emissiveIntensity = on ? (k === 'shop' ? 1.5 : 1) : 0;
  M.lampHead.emissiveIntensity = on ? 3 : 0;
  M.pool.opacity = on ? 0.5 : 0;
  M.head.opacity = on ? 0.75 : 0;
  M.pool.visible = M.head.visible = on;
}

/* ---------- merged building walls and roofs ---------- */

type V3 = [number, number, number];
class Quads {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  /** corners: bottom-left, bottom-right, top-right, top-left seen from outside */
  quad(c: [V3, V3, V3, V3], n: V3, [u0, v0, u1, v1]: [number, number, number, number], color: Color) {
    const k = this.pos.length / 3;
    for (const p of c) {
      this.pos.push(...p);
      this.nor.push(...n);
      this.col.push(color.r, color.g, color.b);
    }
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  build() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    g.setIndex(this.idx);
    return g;
  }
}

const ROOFS = ['#d9d2c4', '#cfc6b6', '#e6e0d5', '#c9b9a2', '#bfb8ac', '#c08a6c', '#ddd5c6'];

function buildingGeometry(list: Building[]) {
  const walls = { plaster: new Quads(), stone: new Quads(), flats: new Quads(), side: new Quads(), shop: new Quads() } as Record<WallStyle, Quads>;
  const plain = new Quads();
  const tint = new Color();
  const roof = new Color();
  const trim = new Color('#f3eee4');
  for (const b of list) {
    const x1 = b.x - b.w / 2;
    const x2 = b.x + b.w / 2;
    const z1 = b.z - b.d / 2;
    const z2 = b.z + b.d / 2;
    tint.set(b.kind === 'shed' ? '#b9bfc0' : b.tint);
    roof.set(b.kind === 'shed' ? '#9db0b8' : ROOFS[Math.floor(b.rnd * 97) % ROOFS.length]);
    const shopH = b.kind === 'shop' ? 3.4 : 0;
    const off = Math.floor(b.rnd * 64);
    const side = (q: Quads, style: WallStyle, face: 'n' | 's' | 'e' | 'w', y0: number, y1: number, floors: number) => {
      const len = face === 'n' || face === 's' ? b.w : b.d;
      const [cols, rows] = TILE[style];
      const u0 = (off % 4) / cols;
      const u1 = u0 + Math.max(1, Math.round(len / 3.3)) / cols;
      const v0 = (Math.floor(off / 4) % rows) / rows;
      const c: Record<typeof face, [V3, V3, V3, V3]> = {
        s: [[x1, y0, z2], [x2, y0, z2], [x2, y1, z2], [x1, y1, z2]],
        n: [[x2, y0, z1], [x1, y0, z1], [x1, y1, z1], [x2, y1, z1]],
        e: [[x2, y0, z2], [x2, y0, z1], [x2, y1, z1], [x2, y1, z2]],
        w: [[x1, y0, z1], [x1, y0, z2], [x1, y1, z2], [x1, y1, z1]],
      };
      const n: Record<typeof face, V3> = { s: [0, 0, 1], n: [0, 0, -1], e: [1, 0, 0], w: [-1, 0, 0] };
      q.quad(c[face], n[face], [u0, v0, u1, v0 + floors / rows], tint);
    };
    if (b.kind === 'shed') {
      for (const f of ['n', 's', 'e', 'w'] as const) side(plain, 'plaster', f, 0, b.h, 1);
      plain.quad([[x1 - 0.5, b.h, z2 + 0.5], [x2 + 0.5, b.h, z2 + 0.5], [x2 + 0.5, b.h + 2.4, b.z], [x1 - 0.5, b.h + 2.4, b.z]], [0, 0.95, 0.3], [0, 0, b.w / 6, 2], roof);
      plain.quad([[x2 + 0.5, b.h, z1 - 0.5], [x1 - 0.5, b.h, z1 - 0.5], [x1 - 0.5, b.h + 2.4, b.z], [x2 + 0.5, b.h + 2.4, b.z]], [0, 0.95, -0.3], [0, 0, b.w / 6, 2], roof);
      continue;
    }
    const street: WallStyle = b.kind === 'flats' ? 'flats' : b.rnd < 0.62 ? 'plaster' : 'stone';
    const front = b.front > 0 ? 's' : 'n';
    const back = b.front > 0 ? 'n' : 's';
    const upper = b.floors - (shopH ? 1 : 0);
    if (shopH) side(walls.shop, 'shop', front, 0, shopH, 1);
    side(walls[street], street, front, shopH, b.h, upper);
    side(walls[b.kind === 'flats' ? 'flats' : 'side'], b.kind === 'flats' ? 'flats' : 'side', back, 0, b.h, b.floors);
    side(walls.side, 'side', 'e', 0, b.h, b.floors);
    side(walls.side, 'side', 'w', 0, b.h, b.floors);
    plain.quad([[x1, b.h, z2], [x2, b.h, z2], [x2, b.h, z1], [x1, b.h, z1]], [0, 1, 0], [b.rnd, 0, b.rnd + b.w / 12, b.d / 12], roof);
    if (b.near) {
      // parapet, with a pale coping band just outside it
      const p = b.h + 0.95;
      const o = 0.07;
      const uv: [number, number, number, number] = [0, 0, b.w / 12, 0.08];
      const ring = (e: number, y0: number, y1: number, col: Color) => {
        plain.quad([[x1 - e, y0, z2 + e], [x2 + e, y0, z2 + e], [x2 + e, y1, z2 + e], [x1 - e, y1, z2 + e]], [0, 0, 1], uv, col);
        plain.quad([[x2 + e, y0, z1 - e], [x1 - e, y0, z1 - e], [x1 - e, y1, z1 - e], [x2 + e, y1, z1 - e]], [0, 0, -1], uv, col);
        plain.quad([[x2 + e, y0, z2 + e], [x2 + e, y0, z1 - e], [x2 + e, y1, z1 - e], [x2 + e, y1, z2 + e]], [1, 0, 0], uv, col);
        plain.quad([[x1 - e, y0, z1 - e], [x1 - e, y0, z2 + e], [x1 - e, y1, z2 + e], [x1 - e, y1, z1 - e]], [-1, 0, 0], uv, col);
      };
      ring(0, b.h, p, tint);
      ring(o, p - 0.16, p, trim);
      ring(o, b.h - 0.12, b.h + 0.08, trim);
    }
  }
  return { walls: Object.fromEntries(Object.entries(walls).map(([k, q]) => [k, q.build()])) as Record<WallStyle, BufferGeometry>, plain: plain.build() };
}

let cityGeo: { near: ReturnType<typeof buildingGeometry>; far: ReturnType<typeof buildingGeometry> } | null = null;
const cityGeometry = () =>
  (cityGeo ??= { near: buildingGeometry(CITY.buildings.filter((b) => b.near)), far: buildingGeometry(CITY.buildings.filter((b) => !b.near)) });

function Buildings({ shadows }: { shadows: boolean }) {
  const M = cityMaterials();
  const { near, far } = cityGeometry();
  return (
    <>
      {[near, far].map((g, i) => (
        <group key={i}>
          {(Object.keys(g.walls) as WallStyle[]).map((k) => (
            <mesh key={k} geometry={g.walls[k]} material={M.wall[k]} castShadow={shadows && i === 0} receiveShadow={shadows && i === 0} raycast={noRaycast} />
          ))}
          <mesh geometry={g.plain} material={M.plain} castShadow={shadows && i === 0} receiveShadow={shadows && i === 0} raycast={noRaycast} />
        </group>
      ))}
    </>
  );
}

/* ---------- instanced things ---------- */

interface Item {
  m: Matrix4;
  c?: Color;
}
/** One draw call for any number of copies. */
export function Instances({ geometry, material, items, cast, receive }: { geometry: BufferGeometry; material: Material; items: Item[]; cast?: boolean; receive?: boolean }) {
  const ref = useRef<InstancedMesh>(null!);
  useLayoutEffect(() => {
    items.forEach((it, i) => {
      ref.current.setMatrixAt(i, it.m);
      if (it.c) ref.current.setColorAt(i, it.c);
    });
    ref.current.instanceMatrix.needsUpdate = true;
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [items]);
  return <instancedMesh ref={ref} args={[geometry, material, items.length]} castShadow={cast} receiveShadow={receive} raycast={noRaycast} />;
}

const place = (x: number, y: number, z: number, sx = 1, sy = sx, sz = sx, ry = 0) =>
  new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(0, ry, 0)), new Vector3(sx, sy, sz));

const tankGeo = new CylinderGeometry(1, 1.04, 1, 14).translate(0, 0.5, 0);

function Trim({ shadows }: { shadows: boolean }) {
  const M = cityMaterials();
  const parts = useMemo(() => CITY.parts.map((p) => ({ m: place(p.x, p.y, p.z, p.w, p.h, p.d), c: new Color(p.c) })), []);
  const tanks = useMemo(() => CITY.tanks.map((t) => ({ m: place(t.x, t.y, t.z, t.r, t.h, t.r), c: new Color(t.c) })), []);
  return (
    <>
      <Instances geometry={unitBox} material={M.part} items={parts} cast={shadows} receive={shadows} />
      <Instances geometry={tankGeo} material={M.tank} items={tanks} cast={shadows} />
    </>
  );
}

/* ---------- trees ---------- */

let treeGeo: Record<'near' | 'far', Record<TreeKind, BufferGeometry>> | null = null;
function treeGeometry() {
  if (treeGeo) return treeGeo;
  const neem = (cards: number, leaf: number, depth: number) =>
    branchingTree({ seed: 12, trunk: 1.7, radius: 0.2, depth, split: 2, spread: 0.72, shrink: 0.72, length: 1.55, leaf, cards, lift: 0.16, sides: 5 });
  const shrub = (cards: number, leaf: number) =>
    branchingTree({ seed: 5, trunk: 0.25, radius: 0.07, depth: 1, split: 2, spread: 0.95, shrink: 0.7, length: 0.8, leaf, cards, lift: 0.1, sides: 3 });
  return (treeGeo = {
    near: LITE
      ? { neem: neem(5, 1.0, 2), ashoka: columnTree(36), palm: palmTree(6, 12, 2.7), shrub: shrub(4, 0.6) }
      : { neem: neem(4, 0.86, 3), ashoka: columnTree(60), palm: palmTree(6, 16, 2.7), shrub: shrub(7, 0.55) },
    far: { neem: neem(5, 1.25, 1), ashoka: columnTree(16), palm: palmTree(6, 8, 2.7), shrub: shrub(2, 0.8) },
  });
}

const BLOOM = ['#e85aa0', '#f0a43c', '#ffffff'];
/** Trees that the traced site replaces with its own: inside the plot, on the median, and in front of its wall. */
const ownedBySite = (t: Tree) => {
  const [x, z] = [t.x + SHIFT.x, t.z];
  if (Math.abs(z - ROAD.z) < 1) return true;
  if (x < BELT.minX || x > BELT.maxX || z > ROAD.z) return false;
  return z > PLOT.minZ - 2;
};

/** A green belt between the compound wall and the first lanes. */
function beltTrees(): Tree[] {
  const out: Tree[] = [];
  const r = seeded(2026);
  const keepOut = scaleAbout(SITE.boundary, 1.06);
  for (let n = 0; n < 230; n++) {
    const p: Vec2 = [BELT.minX + 5 + r() * (BELT.maxX - BELT.minX - 10), BELT.minZ + 5 + r() * (SITE.roadEdge[0][1] - 9 - BELT.minZ)];
    const k = r();
    const t = { s: 0.6 + r() * 0.6, rnd: r() };
    if (inside(p, keepOut) || inside(p, SITE.jdaPlot)) continue;
    out.push({ x: p[0] - SHIFT.x, z: p[1] - SHIFT.z, kind: k < 0.55 ? 'neem' : k < 0.95 ? 'shrub' : 'palm', near: true, ...t });
  }
  return out;
}

function Trees({ shadows, site }: { shadows: boolean; site: boolean }) {
  const M = cityMaterials();
  const geo = treeGeometry();
  const groups = useMemo(() => {
    const out: { near: boolean; kind: TreeKind; items: Item[] }[] = [];
    const color = (t: Tree) => {
      const c = new Color();
      // some median shrubs are in flower (bougainvillea)
      if (t.kind === 'shrub' && t.rnd > 0.72) return c.set(BLOOM[Math.floor(t.rnd * 100) % 3]).lerp(new Color('#9db06a'), 0.35);
      return c.setHSL(0.2 + t.rnd * 0.06, 0.3 + ((t.rnd * 7) % 1) * 0.25, 0.62 + ((t.rnd * 13) % 1) * 0.2);
    };
    const all = site ? [...CITY.trees.filter((t) => !ownedBySite(t)), ...beltTrees()] : CITY.trees;
    for (const near of [true, false])
      for (const kind of ['neem', 'ashoka', 'palm', 'shrub'] as TreeKind[]) {
        const list = all.filter((t) => t.near === near && t.kind === kind && (near || !LITE || t.rnd < 0.6));
        const k = kind === 'neem' ? 1.15 : 1;
        out.push({ near, kind, items: list.map((t) => ({ m: place(t.x, 0, t.z, t.s * k * (0.92 + t.rnd * 0.2), t.s * k, t.s * k, t.rnd * 6.28), c: color(t) })) });
      }
    return out;
  }, [site]);
  return (
    <>
      {groups.map((g) => (
        <Instances
          key={g.kind + g.near}
          geometry={geo[g.near ? 'near' : 'far'][g.kind]}
          material={M.leaf[g.kind === 'shrub' ? 'neem' : g.kind]}
          items={g.items}
          cast={shadows && g.near}
          receive={shadows && g.near}
        />
      ))}
    </>
  );
}

/* ---------- roads ---------- */

/** Flat strips on the ground with the texture running along them. */
function strips(list: { x: number; z: number; w: number; d: number }[], y: number, tile: number) {
  const geos = list.map((l) => {
    const alongX = l.w > l.d;
    const len = alongX ? l.w : l.d;
    const wid = alongX ? l.d : l.w;
    const g = new PlaneGeometry(len, wid).rotateX(-Math.PI / 2);
    const uv = g.attributes.uv as BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (len / tile));
    if (!alongX) g.rotateY(Math.PI / 2);
    return g.translate(l.x, y, l.z);
  });
  return mergeGeometries(geos)!;
}

function clip(l: { x: number; z: number; w: number; d: number }, r: number) {
  const x1 = Math.max(l.x - l.w / 2, -r);
  const x2 = Math.min(l.x + l.w / 2, r);
  const z1 = Math.max(l.z - l.d / 2, -r);
  const z2 = Math.min(l.z + l.d / 2, r);
  return x2 > x1 && z2 > z1 ? { x: (x1 + x2) / 2, z: (z1 + z2) / 2, w: x2 - x1, d: z2 - z1 } : null;
}

function Roads({ shadows, site }: { shadows: boolean; site: boolean }) {
  const M = cityMaterials();
  const g = useMemo(
    () => ({
      // tarmac strips near the project; further out the painted ground map already shows the lanes
      lanes: strips(CITY.lanes.map((l) => clip(l, 380)).filter((l) => !!l), 0.05, 14),
    }),
    [],
  );
  return (
    <>
      <mesh geometry={g.lanes} material={M.lane} receiveShadow={shadows} raycast={noRaycast} />
      {!site && <MainRoad shadows={shadows} />}
    </>
  );
}
/** The main road of the walk-through's window view. The aerial view has the traced road instead (site/Road.tsx). */
function MainRoad({ shadows }: { shadows: boolean }) {
  const M = cityMaterials();
  const g = useMemo(
    () => ({
      road: strips([{ x: 0, z: ROAD.z, w: ROAD.length, d: ROAD.half * 2 }], 0.09, 24),
      paths: strips(
        [-1, 1].map((s) => ({ x: 0, z: ROAD.z + s * (ROAD.half + 1.7), w: 1300, d: 3.2 })),
        0.14,
        4,
      ),
    }),
    [],
  );
  const kerb = useMemo(() => {
    const items: Item[] = [];
    const black = new Color('#2b2b2b');
    const yellow = new Color('#e4c23c');
    for (let x = -330; x < 330; x += 2) {
      if (Math.abs(x - -36) < 8) continue;
      items.push({ m: place(x, 0.18, ROAD.z, 2, 0.36, 1.5), c: (x / 2) % 2 ? black : yellow });
    }
    return items;
  }, []);
  return (
    <>
      <mesh geometry={g.road} material={M.road} receiveShadow={shadows} raycast={noRaycast} />
      <mesh geometry={g.paths} material={M.path} receiveShadow={shadows} raycast={noRaycast} />
      <Instances geometry={unitBox} material={M.part} items={kerb} receive={shadows} />
      {/* soil in the median */}
      <mesh position={[0, 0.38, ROAD.z]} raycast={noRaycast}>
        <boxGeometry args={[660, 0.06, 1.1]} />
        <meshStandardMaterial color="#7d8a4c" roughness={1} />
      </mesh>
      {/* zebra crossing at the gate */}
      <Instances
        geometry={disc}
        material={M.paint}
        items={useMemo(() => Array.from({ length: 15 }, (_, i) => ({ m: place(-22, 0.1, ROAD.z - 8.2 + i * 1.17, 3.4, 0.02, 0.5) })), [])}
      />
    </>
  );
}

/* ---------- street hardware ---------- */

const lampPole = mergeGeometries([
  new CylinderGeometry(0.07, 0.11, 8.5, 6).translate(0, 4.25, 0),
  new CylinderGeometry(0.045, 0.045, 4.4, 5).rotateX(Math.PI / 2).translate(0, 8.4, 0),
])!;
const lampHeads = mergeGeometries([-2.2, 2.2].map((z) => new PlaneGeometry(0.34, 0.8).rotateX(Math.PI / 2).translate(0, 8.33, z)))!;
const disc = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

function Street({ site }: { site: boolean }) {
  const M = cityMaterials();
  const lamps = useMemo(() => CITY.lamps.map((l) => ({ m: place(l.x, 0, l.z) })), []);
  const pools = useMemo(() => CITY.lamps.flatMap((l) => [-4.5, 4.5].map((o) => ({ m: place(l.x, 0.2, l.z + o, 19, 1, 13) }))), []);
  const poles = useMemo(() => CITY.poles.flat().flatMap((p) => [{ m: place(p.x, 4, p.z, 0.2, 8, 0.2) }, { m: place(p.x, 7.5, p.z, 0.1, 0.1, 1.8) }]), []);
  const wires = useMemo(() => {
    const pts: number[] = [];
    for (const line of CITY.poles)
      for (let i = 0; i < line.length - 1; i++)
        for (const o of [-0.8, 0, 0.8])
          for (let s = 0; s < 6; s++) {
            const at = (t: number): V3 => [line[i].x + (line[i + 1].x - line[i].x) * t, 7.5 - 0.9 * 4 * t * (1 - t), line[i].z + o];
            pts.push(...at(s / 6), ...at((s + 1) / 6));
          }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pts), 3));
    return g;
  }, []);
  return (
    <>
      {!site && (
        <>
          <Instances geometry={lampPole} material={M.pole} items={lamps} cast />
          <Instances geometry={lampHeads} material={M.lampHead} items={lamps} />
          <Instances geometry={disc} material={M.pool} items={pools} />
        </>
      )}
      <Instances geometry={unitBox} material={M.pole} items={poles} />
      <lineSegments geometry={wires} raycast={noRaycast}>
        <lineBasicMaterial color="#4a4a4a" transparent opacity={0.45} />
      </lineSegments>
    </>
  );
}

const vehicles = {} as Record<VehicleKind, BufferGeometry>;
for (const k of VEHICLE_KINDS) vehicles[k] = vehicleGeometry(k);

function Parked({ shadows }: { shadows: boolean }) {
  const M = cityMaterials();
  const groups = useMemo(
    () => VEHICLE_KINDS.map((k) => ({ k, items: CITY.parked.filter((v) => v.kind === k).map((v) => ({ m: place(v.x, 0, v.z, 1, 1, 1, v.r), c: new Color(k === 'auto' ? '#fff' : v.c) })) })).filter((g) => g.items.length),
    [],
  );
  return groups.map((g) => <Instances key={g.k} geometry={vehicles[g.k]} material={M.vehicle} items={g.items} cast={shadows} />);
}

/** Cars, autos, buses and two-wheelers moving along the main road. */
function Traffic({ still }: { still: boolean }) {
  const M = cityMaterials();
  const refs = useRef<Partial<Record<VehicleKind, InstancedMesh>>>({});
  const beams = useRef<InstancedMesh>(null!);
  const shade = useRef<InstancedMesh>(null!);
  const groups = useMemo(() => VEHICLE_KINDS.map((k) => ({ k, list: CITY.traffic.filter((v) => v.kind === k) })).filter((g) => g.list.length), []);
  const total = CITY.traffic.length;
  const clock = useRef(0);
  const set = (t: number) => {
    const m = new Matrix4();
    let n = 0;
    for (const g of groups) {
      const mesh = refs.current[g.k];
      if (!mesh) continue;
      g.list.forEach((v, i) => {
        const dir = v.r === 0 ? 1 : -1;
        const x = ((((v.x + dir * v.v * t + 560) % 1120) + 1120) % 1120) - 560;
        m.copy(place(x, 0.1, v.z, 1, 1, 1, v.r));
        mesh.setMatrixAt(i, m);
        shade.current.setMatrixAt(n, m.copy(place(x - 0.3, 0.13, v.z - 0.2, v.kind === 'bus' ? 11 : v.kind === 'bike' ? 2.2 : 5, 1, v.kind === 'bus' ? 3.6 : v.kind === 'bike' ? 0.9 : 2.6)));
        beams.current.setMatrixAt(n++, m.copy(place(x + dir * (v.kind === 'bus' ? 9 : 6), 0.24, v.z, 9, 1, 3.2)));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    beams.current.instanceMatrix.needsUpdate = shade.current.instanceMatrix.needsUpdate = true;
  };
  useLayoutEffect(() => {
    const white = new Color('#fff');
    for (const g of groups) {
      const mesh = refs.current[g.k]!;
      g.list.forEach((v, i) => mesh.setColorAt(i, g.k === 'auto' || g.k === 'bus' ? white : new Color(v.c)));
      mesh.instanceColor!.needsUpdate = true;
      mesh.frustumCulled = false;
    }
    beams.current.frustumCulled = shade.current.frustumCulled = false;
    set(0);
  }, [groups]);
  useFrame((_, dt) => {
    if (still) return;
    clock.current += Math.min(dt, 0.1);
    set(clock.current);
  });
  return (
    <>
      {groups.map((g) => (
        <instancedMesh key={g.k} ref={(m) => void (refs.current[g.k] = m ?? undefined)} args={[vehicles[g.k], M.vehicle, g.list.length]} raycast={noRaycast} />
      ))}
      {/* soft patch of shade that travels with each vehicle (the shadow map is only redrawn when the light changes) */}
      <instancedMesh ref={shade} args={[disc, M.shade, total]} raycast={noRaycast} />
      <instancedMesh ref={beams} args={[disc, M.head, total]} raycast={noRaycast} />
    </>
  );
}

/* ---------- landmarks ---------- */

/** North-Indian (nagara) temple: stepped platform, pillared hall and a curved shikhara with a saffron flag. */
function Temple() {
  const M = cityMaterials();
  const spire = useMemo(() => {
    const pts: Vector2[] = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      pts.push(new Vector2(3.1 * Math.pow(1 - t, 0.62) + 0.35 + (i % 2) * 0.1, t * 11));
    }
    return new LatheGeometry(pts, 12);
  }, []);
  const small = useMemo(() => new ConeGeometry(1, 2.2, 8), []);
  const boxes: [V3, V3][] = [
    [[0, 0.6, 0], [16, 1.2, 24]],
    [[0, 1.5, 0], [14, 0.6, 22]],
    [[0, 4, -5], [7.4, 4.6, 7.4]],
    [[0, 6.4, 4], [9.4, 0.5, 9.4]],
    [[0, 0.3, 13.5], [6, 0.6, 3]],
  ];
  for (const x of [-4, 0, 4]) for (const z of [0, 4, 8]) if (x || z !== 4) boxes.push([[x, 4, z], [0.55, 4.6, 0.55]]);
  return (
    <group position={[TEMPLE.x, 0, TEMPLE.z]}>
      {boxes.map(([p, s], i) => (
        <mesh key={i} geometry={unitBox} material={M.stone} position={p} scale={s} castShadow receiveShadow raycast={noRaycast} />
      ))}
      <mesh geometry={spire} material={M.stone} position={[0, 6.3, -5]} castShadow raycast={noRaycast} />
      {[-3, 3].flatMap((x) => [-8, -2].map((z) => <mesh key={`${x}${z}`} geometry={small} material={M.stone} position={[x, 7.3, z]} castShadow raycast={noRaycast} />))}
      <mesh geometry={small} material={M.stone} position={[0, 8.4, 4]} scale={[3.4, 1.5, 3.4]} castShadow raycast={noRaycast} />
      <mesh geometry={unitBox} material={M.pole} position={[0, 19, -5]} scale={[0.08, 3.4, 0.08]} raycast={noRaycast} />
      <mesh material={M.flag} position={[0.95, 20, -5]} raycast={noRaycast}>
        <planeGeometry args={[1.8, 1.1]} />
      </mesh>
    </group>
  );
}

/** Overhead municipal water tank, a fixture of every Jaipur colony. */
function WaterTower() {
  const M = cityMaterials();
  return (
    <group position={[WATER_TOWER.x, 0, WATER_TOWER.z]}>
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2;
        return <mesh key={i} geometry={unitBox} material={M.stone} position={[Math.cos(a) * 4, 9, Math.sin(a) * 4]} scale={[0.55, 18, 0.55]} castShadow raycast={noRaycast} />;
      })}
      {[6, 12].map((y) => (
        <mesh key={y} material={M.stone} position={[0, y, 0]} castShadow raycast={noRaycast}>
          <torusGeometry args={[4, 0.25, 6, 16]} />
        </mesh>
      ))}
      <mesh material={M.stone} position={[0, 20.2, 0]} castShadow raycast={noRaycast}>
        <cylinderGeometry args={[6.2, 5, 4.6, 24]} />
      </mesh>
      <mesh material={M.stone} position={[0, 23.2, 0]} castShadow raycast={noRaycast}>
        <coneGeometry args={[6.4, 1.5, 24]} />
      </mesh>
    </group>
  );
}

/** Low Aravalli ridges on the horizon, softened by the haze. */
function Hills() {
  const M = cityMaterials();
  const geo = useMemo(() => {
    const g = new BufferGeometry();
    const pos: number[] = [];
    const idx: number[] = [];
    const n = 360;
    const rings = [1150, 1330, 1500, 1700, 2000];
    const ridge = (a: number) =>
      Math.max(0, 0.35 + 0.5 * Math.sin(a * 3 + 1.1) + 0.28 * Math.sin(a * 7.3) + 0.16 * Math.sin(a * 17.1) + 0.08 * Math.sin(a * 41));
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      // highest to the north and east, where the real ridges are; almost flat to the west
      const side = 0.45 + 0.55 * Math.max(0, Math.cos(a + 0.9));
      rings.forEach((R, j) => {
        const k = [0, 0.55, 1, 0.8, 0][j];
        const wob = 1 + 0.1 * Math.sin(a * 29 + j * 2.1) + 0.06 * Math.sin(a * 61 + j);
        pos.push(Math.cos(a) * R, k * ridge(i === n ? 0 : a) * side * 120 * wob - 1, Math.sin(a) * R);
      });
    }
    const m = rings.length;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m - 1; j++) {
        const k = i * m + j;
        idx.push(k, k + 1, k + m, k + 1, k + m + 1, k + m);
      }
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }, []);
  return <mesh geometry={geo} material={M.hill} raycast={noRaycast} />;
}

/* ---------- everything outside the plot ---------- */

/**
 * around="site": the aerial view, moved to fit around the traced site, which brings its own road and planting.
 * around="windows": the walk-through's view, with its own simple main road, exactly as its photos were rendered.
 */
export function Neighbourhood({ around }: { around: 'site' | 'windows' }) {
  const site = around === 'site';
  const shadows = site;
  const M = cityMaterials();
  const still = matches('(prefers-reduced-motion: reduce)');
  const ground = useMemo(() => new PlaneGeometry(CITY_R * 2, CITY_R * 2).rotateX(-Math.PI / 2), []);
  return (
    <group position={site ? [SHIFT.x, 0, SHIFT.z] : undefined}>
      <mesh geometry={ground} material={M.ground} receiveShadow={shadows} raycast={noRaycast} />
      <mesh position={[0, -0.6, 0]} rotation={[-Math.PI / 2, 0, 0]} material={M.far} raycast={noRaycast}>
        <planeGeometry args={[9000, 9000]} />
      </mesh>
      <Roads shadows={shadows} site={site} />
      <Buildings shadows={shadows} />
      <Trim shadows={shadows} />
      <Temple />
      <WaterTower />
      <group userData={{ noCornerShading: true }}>
        <Trees shadows={shadows} site={site} />
        <Street site={site} />
        <Parked shadows={shadows} />
        {site && <Traffic still={still} />}
        <Hills />
      </group>
    </group>
  );
}
