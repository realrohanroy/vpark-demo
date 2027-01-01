import { useEffect, useMemo, type ReactElement } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import {
  BoxGeometry,
  Color,
  Matrix4,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
  type Material,
} from 'three';
import { CEILING, OPENING, type FlatPlan, type Wall } from '../data/plans';
import { FLOORS, LAYOUTS, PODIUM_HEIGHT, UNIT_HEIGHT, floorY } from '../data/project';
import { Instances, Neighbourhood, setCityTime } from '../scene/Neighbourhood';
import { Grounds } from '../scene/Site';
import { applyTimeOfDay, facadeMaterial, slabMaterial, unitBox } from '../scene/materials';
import { useStore } from '../store';
import { FractalPlant, PlanterRow, Soft, softGeometry } from './soft';
import { bathTile, deck, floorTile, marble, rug, weaveBump, woodGrain } from './textures';

const stop = (e: ThreeEvent<PointerEvent | MouseEvent>) => e.stopPropagation();
/** Walls and furniture swallow pointer events so floor hotspots behind them cannot be clicked. */
const blockers = { onClick: stop, onPointerMove: stop, onPointerOver: stop } as const;

type R = [number, number, number, number]; // x1, z1, x2, z2 in plan feet

function useMaterials() {
  return useMemo(() => {
    const std = (color: string, roughness = 0.8, metalness = 0, extra: Partial<MeshStandardMaterial> = {}) =>
      Object.assign(new MeshStandardMaterial({ color, roughness, metalness }), extra);
    const marbleMap = marble();
    marbleMap.repeat.set(0.25, 0.25);
    const grain = woodGrain();
    const weave = weaveBump();
    const cloth = (color: string, sheen = 0.5) =>
      new MeshPhysicalMaterial({ color, roughness: 0.95, bumpMap: weave, bumpScale: 0.6, sheen, sheenRoughness: 0.5, sheenColor: new Color(color).lerp(new Color('#fff'), 0.5) });
    const timber = (color: string, roughness: number) => new MeshStandardMaterial({ color, roughness, map: grain, bumpMap: grain, bumpScale: 0.4 });
    return {
      wall: std('#e9e4dd', 0.95),
      ceiling: std('#f7f5f1', 1),
      tile: std('#ffffff', 0.35, 0, { map: floorTile() }),
      bath: std('#ffffff', 0.7, 0, { map: bathTile() }),
      deck: std('#ffffff', 0.8, 0, { map: deck() }),
      ledge: std('#bdb7ad', 0.9),
      slab: std('#cfcac2', 0.95),
      marble: std('#ffffff', 0.22, 0, { map: marbleMap }),
      wood: timber('#9a6f49', 0.55),
      lightWood: timber('#cfa377', 0.6),
      lacquer: std('#6f737b', 0.38),
      fabric: cloth('#a8a59f'),
      beige: cloth('#cdbfa8'),
      blue: cloth('#5d6f86'),
      terracotta: cloth('#b4674d'),
      linen: cloth('#f3f1ec', 0.2),
      ceramic: std('#fbfbfa', 0.12),
      chrome: std('#cfd3d8', 0.22, 1),
      mirror: std('#e6edf1', 0.04, 1),
      black: std('#1c1d20', 0.35),
      stone: std('#2c2e33', 0.28),
      kitchenBase: std('#5b6871', 0.5),
      kitchenUpper: std('#ece7de', 0.5),
      steel: std('#b9bec4', 0.3, 0.8),
      glass: std('#c7dbe3', 0.05, 0.1, { transparent: true, opacity: 0.16, depthWrite: false }),
      frame: std('#7f858c', 0.4, 0.6),
      doorWood: timber('#7c5339', 0.5),
      pot: std('#c9baa4', 0.85),
      painting: std('#c39867', 0.9),
      rugA: std('#ffffff', 1, 0, { map: rug('#cfc4b3', '#a8977c', 2) }),
      rugB: std('#ffffff', 1, 0, { map: rug('#a9b2b6', '#7d8a90', 9) }),
      glow: new MeshBasicMaterial({ color: '#fff4dc' }),
      lampShade: std('#efe3cc', 0.9, 0, { emissive: new Color('#ffd9a0'), emissiveIntensity: 0.6 }),
    };
  }, []);
}
type Mats = ReturnType<typeof useMaterials>;

/* ---------- primitives ---------- */

/** Box whose texture coordinates are in feet, so wood and cloth keep their real scale on every piece. */
function footBox(w: number, h: number, d: number) {
  const g = new BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  faces.forEach(([a, b], f) => {
    for (let i = f * 4; i < f * 4 + 4; i++) {
      const [u, v] = [uv.getX(i) * a, uv.getY(i) * b];
      // wood grain runs along u: turn it to follow the longer side
      if (a >= b) uv.setXY(i, u, v);
      else uv.setXY(i, v, u);
    }
  });
  return g;
}

function Bx({ r, y, m, cast = true, fit = false }: { r: R; y: [number, number]; m: Material; cast?: boolean; fit?: boolean }) {
  const [x1, z1, x2, z2] = r;
  const geo = useMemo(
    () => (fit ? new BoxGeometry(x2 - x1, y[1] - y[0], z2 - z1) : footBox(x2 - x1, y[1] - y[0], z2 - z1)),
    [x1, z1, x2, z2, y[0], y[1], fit],
  );
  return <mesh geometry={geo} position={[(x1 + x2) / 2, (y[0] + y[1]) / 2, (z1 + z2) / 2]} material={m} castShadow={cast} receiveShadow />;
}

function Cy({ x, z, r, y, m, seg = 32 }: { x: number; z: number; r: number; y: [number, number]; m: Material; seg?: number }) {
  return (
    <mesh position={[x, (y[0] + y[1]) / 2, z]} material={m} castShadow receiveShadow>
      <cylinderGeometry args={[r, r, y[1] - y[0], seg]} />
    </mesh>
  );
}

/** Floor plane whose UVs are in world feet, so tiles line up across rooms. */
function Floor({ r, m, tile }: { r: R; m: Material; tile: number }) {
  const geo = useMemo(() => {
    const [x1, z1, x2, z2] = r;
    const g = new PlaneGeometry(x2 - x1, z2 - z1);
    g.rotateX(-Math.PI / 2);
    g.translate((x1 + x2) / 2, 0.002, (z1 + z2) / 2);
    const p = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / tile, -p.getZ(i) / tile);
    return g;
  }, [r, tile]);
  return <mesh geometry={geo} material={m} receiveShadow />;
}

/* ---------- walls ---------- */

function wallFrame(w: Wall) {
  const [ax, az] = w.a;
  const [bx, bz] = w.b;
  const len = Math.hypot(bx - ax, bz - az);
  const rot = -Math.atan2(bz - az, bx - ax);
  const H = w.h ?? CEILING;
  const ext = w.t / 2; // run past both ends so corners close
  const pieces: { s0: number; s1: number; y0: number; y1: number }[] = [];
  let cur = -ext;
  const ops = [...(w.openings ?? [])].sort((p, q) => p.o - q.o);
  for (const op of ops) {
    const k = OPENING[op.kind];
    pieces.push({ s0: cur, s1: op.o, y0: 0, y1: H });
    if (k.sill > 0) pieces.push({ s0: op.o, s1: op.o + op.w, y0: 0, y1: k.sill });
    if (k.head < H) pieces.push({ s0: op.o, s1: op.o + op.w, y0: k.head, y1: H });
    cur = op.o + op.w;
  }
  pieces.push({ s0: cur, s1: len + ext, y0: 0, y1: H });
  return { ax, az, rot, H, ops, pieces: pieces.filter((p) => p.s1 - p.s0 > 0.02) };
}

function WallView({ w, M }: { w: Wall; M: Mats }) {
  const f = useMemo(() => wallFrame(w), [w]);
  return (
    <group position={[f.ax, 0, f.az]} rotation={[0, f.rot, 0]}>
      {f.pieces.map((p, i) => (
        <mesh
          key={i}
          position={[(p.s0 + p.s1) / 2, (p.y0 + p.y1) / 2, 0]}
          material={M.wall}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[p.s1 - p.s0, p.y1 - p.y0, w.t]} />
        </mesh>
      ))}
      {w.h && w.h < CEILING && (
        // stone coping on balcony parapets
        <mesh position={[(f.pieces[0].s0 + f.pieces[f.pieces.length - 1].s1) / 2, w.h + 0.06, 0]} material={M.slab} castShadow>
          <boxGeometry args={[f.pieces[f.pieces.length - 1].s1 - f.pieces[0].s0, 0.12, w.t + 0.2]} />
        </mesh>
      )}
      {f.ops.map((op, i) => (
        <OpeningView key={i} o={op.o} w={op.w} kind={op.kind} t={w.t} M={M} />
      ))}
    </group>
  );
}

function OpeningView({ o, w, kind, t, M }: { o: number; w: number; kind: keyof typeof OPENING; t: number; M: Mats }) {
  const { sill, head, glazed } = OPENING[kind];
  const h = head - sill;
  const cx = o + w / 2;
  const fr = 0.14;
  const parts: ReactElement[] = [];
  const bar = (key: string, x: number, y: number, sx: number, sy: number, depth: number, m: Material) =>
    parts.push(
      <mesh key={key} position={[x, y, 0]} material={m} castShadow>
        <boxGeometry args={[sx, sy, depth]} />
      </mesh>,
    );

  if (glazed) {
    parts.push(
      <mesh key="glass" position={[cx, sill + h / 2, 0]} material={M.glass}>
        <boxGeometry args={[w, h, 0.04]} />
      </mesh>,
    );
    const d = 0.22;
    bar('l', o + fr / 2, sill + h / 2, fr, h, d, M.frame);
    bar('r', o + w - fr / 2, sill + h / 2, fr, h, d, M.frame);
    bar('t', cx, head - fr / 2, w, fr, d, M.frame);
    bar('b', cx, sill + fr / 2, w, fr, d, M.frame);
    const panes = Math.max(1, Math.round(w / 3));
    for (let i = 1; i < panes; i++) bar('m' + i, o + (w * i) / panes, sill + h / 2, fr * 0.8, h, d, M.frame);
    if (kind === 'window' && h > 4) bar('tr', cx, head - 1.4, w, fr * 0.8, d, M.frame);
  } else {
    // timber door frame (architrave) on both faces
    const d = t + 0.12;
    bar('jl', o + 0.09, head / 2, 0.18, head, d, M.lightWood);
    bar('jr', o + w - 0.09, head / 2, 0.18, head, d, M.lightWood);
    bar('jt', cx, head - 0.09, w, 0.18, d, M.lightWood);
    if (kind === 'mainDoor') {
      bar('leaf', cx, head / 2, w - 0.36, head - 0.18, 0.18, M.doorWood);
      bar('handle', o + w - 0.6, 3.4, 0.08, 1.1, 0.34, M.chrome);
    }
  }
  return <>{parts}</>;
}

/* ---------- furniture ---------- */

function Chair({ x, z, rot, M, seat }: { x: number; z: number; rot: number; M: Mats; seat: Material }) {
  return (
    <group position={[x, 0, z]} rotation={[0, rot, 0]}>
      <mesh position={[0, 1.55, 0]} material={seat} castShadow receiveShadow>
        <boxGeometry args={[1.45, 0.22, 1.4]} />
      </mesh>
      <mesh position={[0, 2.45, 0.63]} rotation={[-0.08, 0, 0]} material={seat} castShadow>
        <boxGeometry args={[1.45, 1.6, 0.16]} />
      </mesh>
      {[
        [-0.6, -0.58],
        [0.6, -0.58],
        [-0.6, 0.58],
        [0.6, 0.58],
      ].map(([lx, lz], i) => (
        <mesh key={i} position={[lx, 0.72, lz]} material={M.black} castShadow>
          <boxGeometry args={[0.09, 1.44, 0.09]} />
        </mesh>
      ))}
    </group>
  );
}

const SEAT = softGeometry(1.7, 0.3, 1.8, 'pad', 7);
function Armchair({ x, z, rot, M }: { x: number; z: number; rot: number; M: Mats }) {
  return (
    <group position={[x, 0, z]} rotation={[0, rot, 0]}>
      <mesh position={[0, 0.75, 0]} material={M.beige} castShadow receiveShadow>
        <boxGeometry args={[2.3, 1.1, 2.2]} />
      </mesh>
      <mesh position={[0, 1.4, 0.1]} material={M.linen} castShadow>
        <primitive object={SEAT} attach="geometry" />
      </mesh>
      <mesh position={[0, 2.1, 0.95]} material={M.beige} castShadow>
        <boxGeometry args={[2.3, 1.6, 0.35]} />
      </mesh>
      {[-1.0, 1.0].map((ax) => (
        <mesh key={ax} position={[ax, 1.55, 0.05]} material={M.beige} castShadow>
          <boxGeometry args={[0.32, 0.55, 2.1]} />
        </mesh>
      ))}
      {[-0.95, 0.95].map((lx) =>
        [-0.9, 0.9].map((lz) => (
          <mesh key={`${lx}${lz}`} position={[lx, 0.1, lz]} material={M.wood}>
            <boxGeometry args={[0.12, 0.2, 0.12]} />
          </mesh>
        )),
      )}
    </group>
  );
}

function Plant({ x, z, r = 0.45, h = 1.4, kind, M }: { x: number; z: number; r?: number; h?: number; kind: 'ficus' | 'areca'; M: Mats }) {
  return (
    <>
      <Cy x={x} z={z} r={r} y={[0, h]} m={M.pot} />
      <FractalPlant kind={kind} x={x} y={h - 0.05} z={z} turn={x} />
    </>
  );
}

function Lamp({ x, z, y0, M }: { x: number; z: number; y0: number; M: Mats }) {
  return (
    <>
      <Cy x={x} z={z} r={0.08} y={[y0, y0 + 0.8]} m={M.chrome} seg={8} />
      <Cy x={x} z={z} r={0.38} y={[y0 + 0.8, y0 + 1.45]} m={M.lampShade} />
    </>
  );
}

const PLANTER = Array.from({ length: 12 }, (_, i): [number, number, number, number] => [16.75 + i * 0.6, 1.35, 2.52 + (i % 2) * 0.18, 0.9 + (i % 3) * 0.15]);

const PLANTER_1RK = Array.from({ length: 16 }, (_, i): [number, number, number, number] => [0.9 + i * 0.62, 1.35, 2.75 + (i % 2) * 0.18, 0.9 + (i % 3) * 0.15]);

/** Two bedrooms, hall and kitchen, laid out as on the builder's 2 BHK plan (same pieces as furniture() in Blender). */
function Furniture2BHK({ M }: { M: Mats }) {
  const dining = { x: 15.1, z: 22.43 };
  const diningChairs = [0, 1, 2, 3, 4].map((i) => ((i + 0.5) / 5) * Math.PI * 2);
  return (
    <group {...blockers}>
      {/* ----- Bedroom 2 ----- */}
      <Bx r={[4.08, 2.95, 4.5, 9.15]} y={[0, 3.9]} m={M.beige} />
      <Bx r={[4.5, 3.25, 10.7, 8.85]} y={[0, 1.25]} m={M.wood} />
      <Soft r={[4.55, 3.3, 10.65, 8.8]} y={[1.25, 1.95]} m={M.linen} seed={1} />
      <Soft r={[8.3, 3.2, 10.75, 8.9]} y={[1.95, 2.03]} m={M.blue} seed={4} />
      <Soft r={[4.7, 3.65, 5.9, 5.85]} y={[1.95, 2.45]} m={M.linen} kind="pillow" seed={2} />
      <Soft r={[4.7, 6.25, 5.9, 8.45]} y={[1.95, 2.45]} m={M.linen} kind="pillow" seed={3} />
      <Bx r={[4.2, 1.35, 5.7, 2.8]} y={[0, 1.9]} m={M.wood} />
      <Lamp x={4.95} z={2.1} y0={1.9} M={M} />
      <Bx r={[6.6, 2.0, 12.2, 9.6]} y={[0.004, 0.03]} m={M.rugB} cast={false} fit />
      <Bx r={[4.08, 9.35, 5.75, 12.2]} y={[2.35, 2.5]} m={M.wood} />
      <Bx r={[4.08, 9.35, 5.75, 9.45]} y={[0, 2.35]} m={M.wood} />
      <Bx r={[4.08, 12.1, 5.75, 12.2]} y={[0, 2.35]} m={M.wood} />
      <Bx r={[4.08, 9.75, 4.13, 11.8]} y={[3.3, 6.1]} m={M.mirror} cast={false} />
      <Chair x={6.55} z={10.75} rot={Math.PI / 2} M={M} seat={M.fabric} />
      <Bx r={[13.93, 6.0, 14.08, 12.0]} y={[0, CEILING]} m={M.kitchenUpper} />
      <Bx r={[13.05, 6.3, 13.93, 10.2]} y={[1.15, 1.6]} m={M.lacquer} />
      <Bx r={[13.82, 6.6, 13.93, 9.5]} y={[3.2, 4.85]} m={M.black} />
      <Bx r={[4.2, 0.6, 5.35, 0.85]} y={[0.1, 9.2]} m={M.linen} />
      <Bx r={[12.8, 0.6, 13.95, 0.85]} y={[0.1, 9.2]} m={M.linen} />

      {/* ----- Dressing area ----- */}
      <Bx r={[12.15, 12.5, 14.08, 17.5]} y={[0, 7.8]} m={M.lightWood} />

      {/* ----- Toilet 1 ----- */}
      <Bx r={[4.08, 12.95, 5.75, 14.65]} y={[0, 2.7]} m={M.wood} />
      <Bx r={[4.08, 12.9, 5.8, 14.7]} y={[2.7, 2.82]} m={M.marble} />
      <Bx r={[4.4, 13.25, 5.5, 14.35]} y={[2.82, 3.1]} m={M.ceramic} />
      <Bx r={[4.08, 13.05, 4.13, 14.55]} y={[3.6, 6.2]} m={M.mirror} cast={false} />
      <Bx r={[4.08, 15.2, 4.75, 16.7]} y={[0, 2.6]} m={M.ceramic} />
      <Bx r={[4.75, 15.4, 6.35, 16.5]} y={[0, 1.35]} m={M.ceramic} />
      <Bx r={[4.08, 17.3, 6.7, 17.36]} y={[0, 6.8]} m={M.glass} cast={false} />
      <Cy x={5.08} z={18.5} r={0.3} y={[6.3, 6.4]} m={M.chrome} />

      {/* ----- Toilet 2 ----- */}
      <Bx r={[4.08, 25.4, 5.75, 27.1]} y={[0, 2.7]} m={M.wood} />
      <Bx r={[4.08, 25.35, 5.8, 27.15]} y={[2.7, 2.82]} m={M.marble} />
      <Bx r={[4.4, 25.7, 5.5, 26.8]} y={[2.82, 3.1]} m={M.ceramic} />
      <Bx r={[4.08, 25.5, 4.13, 27.0]} y={[3.6, 6.2]} m={M.mirror} cast={false} />
      <Bx r={[4.08, 23.2, 4.75, 24.7]} y={[0, 2.6]} m={M.ceramic} />
      <Bx r={[4.75, 23.4, 6.35, 24.5]} y={[0, 1.35]} m={M.ceramic} />
      <Bx r={[4.08, 22.64, 6.7, 22.7]} y={[0, 6.8]} m={M.glass} cast={false} />
      <Cy x={5.08} z={21.4} r={0.3} y={[6.3, 6.4]} m={M.chrome} />

      {/* ----- Kitchen ----- */}
      <Bx r={[14.58, 8.653, 16.55, 15.4]} y={[0.3, 2.85]} m={M.kitchenBase} />
      <Bx r={[14.58, 8.653, 16.65, 15.4]} y={[2.85, 3.0]} m={M.stone} />
      <Bx r={[16.55, 8.653, 20.0, 10.6]} y={[0.3, 2.85]} m={M.kitchenBase} />
      <Bx r={[16.55, 8.653, 20.0, 10.7]} y={[2.85, 3.0]} m={M.stone} />
      <Bx r={[14.58, 8.653, 16.5, 15.4]} y={[0, 0.3]} m={M.black} />
      <Bx r={[16.5, 8.653, 20.0, 10.5]} y={[0, 0.3]} m={M.black} />
      <Bx r={[14.9, 13.2, 16.2, 14.8]} y={[2.95, 3.02]} m={M.steel} cast={false} />
      <Cy x={14.8} z={14.0} r={0.06} y={[3.0, 4.1]} m={M.chrome} seg={8} />
      <Bx r={[17.1, 9.0, 18.95, 10.3]} y={[3.0, 3.06]} m={M.black} />
      <Bx r={[17.1, 8.653, 18.95, 10.1]} y={[7.15, 7.75]} m={M.steel} />
      <Bx r={[17.7, 8.653, 18.35, 9.3]} y={[7.75, CEILING]} m={M.steel} />
      <Bx r={[14.58, 10.75, 15.8, 15.4]} y={[5.2, 7.9]} m={M.kitchenUpper} />
      <Bx r={[14.58, 15.45, 16.75, 17.5]} y={[6.45, 7.9]} m={M.kitchenUpper} />
      <Bx r={[14.58, 15.5, 16.67, 17.45]} y={[0, 6.3]} m={M.steel} />

      {/* ----- Balcony ----- */}
      <Bx r={[16.3, 2.25, 23.9, 3.0]} y={[0, 1.4]} m={M.pot} />
      <PlanterRow spots={PLANTER} />
      <Cy x={19.5} z={5.0} r={0.08} y={[0, 2.3]} m={M.black} seg={8} />
      <Cy x={19.5} z={5.0} r={0.95} y={[2.3, 2.4]} m={M.lightWood} />
      <Chair x={17.7} z={5.7} rot={-1.107} M={M} seat={M.lightWood} />
      <Chair x={21.3} z={5.7} rot={1.107} M={M} seat={M.lightWood} />
      <Plant x={23.35} z={4.1} kind="areca" M={M} />

      {/* ----- Dining ----- */}
      <Cy x={dining.x} z={dining.z} r={1.75} y={[2.45, 2.55]} m={M.marble} seg={48} />
      <Cy x={dining.x} z={dining.z} r={0.22} y={[0.08, 2.45]} m={M.black} />
      <Cy x={dining.x} z={dining.z} r={0.9} y={[0, 0.08]} m={M.black} />
      {diningChairs.map((a, i) => (
        <Chair key={i} x={dining.x + Math.sin(a) * 2.25} z={dining.z + Math.cos(a) * 2.25} rot={a} M={M} seat={M.fabric} />
      ))}
      <Cy x={dining.x} z={dining.z} r={0.03} y={[7.3, CEILING]} m={M.black} seg={6} />
      <Cy x={dining.x} z={dining.z} r={0.85} y={[6.7, 7.3]} m={M.black} />
      <Cy x={dining.x} z={dining.z} r={0.78} y={[6.68, 6.71]} m={M.glow} />
      <Bx r={[22.7, 19.4, 24.08, 24.5]} y={[0.3, 2.7]} m={M.wood} />
      <Bx r={[22.65, 19.35, 24.08, 24.55]} y={[2.7, 2.8]} m={M.marble} />
      <Bx r={[24.03, 20.1, 24.08, 23.7]} y={[4.0, 6.6]} m={M.painting} cast={false} />

      {/* ----- Drawing room ----- */}
      <Bx r={[12.955, 28.9, 13.2, 35.9]} y={[0, CEILING]} m={M.marble} />
      <Bx r={[13.2, 28.6, 14.25, 36.3]} y={[1.0, 1.7]} m={M.lacquer} />
      <Bx r={[13.2, 30.7, 13.3, 34.3]} y={[3.2, 5.2]} m={M.black} />
      <Bx r={[12.955, 36.6, 13.95, 37.755]} y={[0.2, 3.2]} m={M.wood} />
      <Bx r={[21.9, 29.6, 24.08, 37.755]} y={[0.2, 1.3]} m={M.fabric} />
      <Bx r={[19.0, 35.45, 21.9, 37.755]} y={[0.2, 1.3]} m={M.fabric} />
      <Bx r={[23.4, 29.6, 24.08, 37.755]} y={[1.3, 2.5]} m={M.fabric} />
      <Bx r={[19.0, 37.08, 23.4, 37.755]} y={[1.3, 2.5]} m={M.fabric} />
      <Bx r={[21.9, 29.6, 23.4, 30.15]} y={[1.3, 2.05]} m={M.fabric} />
      <Bx r={[19.0, 35.45, 19.5, 37.08]} y={[1.3, 2.05]} m={M.fabric} />
      <Soft r={[21.9, 30.15, 23.4, 32.77]} y={[1.3, 1.75]} m={M.linen} seed={5} />
      <Soft r={[21.9, 32.8, 23.4, 35.42]} y={[1.3, 1.75]} m={M.linen} seed={6} />
      <Soft r={[19.5, 35.45, 21.45, 37.08]} y={[1.3, 1.75]} m={M.linen} seed={13} />
      <Soft r={[21.5, 35.45, 23.4, 37.08]} y={[1.3, 1.75]} m={M.linen} seed={14} />
      <Soft r={[22.85, 30.3, 23.35, 31.5]} y={[1.75, 2.8]} m={M.terracotta} kind="pillow" seed={7} />
      <Soft r={[19.8, 36.55, 21.0, 37.05]} y={[1.75, 2.8]} m={M.blue} kind="pillow" seed={8} />
      <Armchair x={19.85} z={27.9} rot={Math.PI} M={M} />
      <Armchair x={22.35} z={27.9} rot={Math.PI} M={M} />
      <Cy x={19.6} z={32.3} r={0.95} y={[0, 1.15]} m={M.wood} />
      <Cy x={19.6} z={32.3} r={1.25} y={[1.15, 1.3]} m={M.marble} seg={48} />
      <Bx r={[17.6, 29.4, 22.6, 35.2]} y={[0.004, 0.03]} m={M.rugA} cast={false} fit />
      <Bx r={[23.99, 30.15, 24.08, 36.2]} y={[0.33, CEILING - 0.83]} m={M.lightWood} cast={false} />
      <Plant x={23.3} z={25.6} kind="ficus" M={M} />

      {/* ----- Bedroom 1 ----- */}
      <Bx r={[3.35, 37.3, 9.15, 37.755]} y={[0, 3.9]} m={M.beige} />
      <Bx r={[3.5, 31.1, 9.0, 37.3]} y={[0, 1.25]} m={M.wood} />
      <Soft r={[3.55, 31.15, 8.95, 37.25]} y={[1.25, 1.95]} m={M.linen} seed={9} />
      <Soft r={[3.45, 31.05, 9.05, 33.3]} y={[1.95, 2.03]} m={M.terracotta} seed={10} />
      <Soft r={[3.85, 35.8, 6.05, 37.0]} y={[1.95, 2.45]} m={M.linen} kind="pillow" seed={11} />
      <Soft r={[6.4, 35.8, 8.6, 37.0]} y={[1.95, 2.45]} m={M.linen} kind="pillow" seed={12} />
      <Bx r={[9.25, 36.3, 10.55, 37.755]} y={[0, 1.9]} m={M.wood} />
      <Lamp x={9.9} z={37.05} y0={1.9} M={M} />
      <Bx r={[10.85, 33.2, 12.375, 37.755]} y={[0, 7.8]} m={M.lightWood} />
      <Bx r={[0.375, 36.3, 3.2, 37.755]} y={[2.35, 2.5]} m={M.wood} />
      <Bx r={[0.375, 36.3, 0.475, 37.755]} y={[0, 2.35]} m={M.wood} />
      <Bx r={[3.1, 36.3, 3.2, 37.755]} y={[0, 2.35]} m={M.wood} />
      <Bx r={[1.0, 37.7, 2.6, 37.755]} y={[3.3, 6.1]} m={M.mirror} cast={false} />
      <Chair x={1.85} z={35.5} rot={Math.PI} M={M} seat={M.fabric} />
      <Bx r={[4.0, 27.755, 8.3, 28.7]} y={[1.15, 1.6]} m={M.lacquer} />
      <Bx r={[4.7, 27.755, 7.6, 27.865]} y={[3.2, 4.85]} m={M.black} />
      <Bx r={[0.375, 30.5, 0.43, 33.7]} y={[3.8, 6.2]} m={M.painting} cast={false} />
      <Bx r={[2.7, 29.3, 9.8, 33.4]} y={[0.004, 0.03]} m={M.rugA} cast={false} fit />
      <Bx r={[0.42, 27.9, 1.0, 28.1]} y={[0.1, 8.9]} m={M.linen} />
      <Bx r={[2.9, 27.9, 3.5, 28.1]} y={[0.1, 8.9]} m={M.linen} />

      {/* ----- Utility balcony ----- */}
      <Bx r={[0.45, 22.75, 2.45, 24.75]} y={[0, 2.8]} m={M.ceramic} />
    </group>
  );
}

/** One room + kitchen, laid out as on the builder's 1 RK plan (same pieces as furniture_1rk() in Blender). */
function Furniture1RK({ M }: { M: Mats }) {
  return (
    <group {...blockers}>
      {/* ----- Room ----- */}
      <Bx r={[15.32, 10.75, 15.765, 15.91]} y={[0, 3.9]} m={M.beige} />
      <Bx r={[9.3, 10.9, 15.34, 15.75]} y={[0, 1.25]} m={M.wood} />
      <Soft r={[9.35, 10.95, 15.29, 15.7]} y={[1.25, 1.95]} m={M.linen} seed={21} />
      <Soft r={[9.3, 10.85, 11.2, 15.8]} y={[1.95, 2.03]} m={M.blue} seed={22} />
      <Soft r={[13.84, 11.2, 15.04, 13.2]} y={[1.95, 2.45]} m={M.linen} kind="pillow" seed={23} />
      <Soft r={[13.84, 13.4, 15.04, 15.4]} y={[1.95, 2.45]} m={M.linen} kind="pillow" seed={24} />
      <Bx r={[14.49, 9.3, 15.765, 10.6]} y={[0, 1.9]} m={M.wood} />
      <Lamp x={15.14} z={9.95} y0={1.9} M={M} />
      <Bx r={[8.2, 10.0, 13.6, 16.6]} y={[0.004, 0.03]} m={M.rugA} cast={false} fit />
      <Bx r={[14.39, 16.2, 15.765, 19.1]} y={[2.3, 2.5]} m={M.wood} />
      <Bx r={[14.39, 16.2, 15.765, 16.3]} y={[0, 2.3]} m={M.wood} />
      <Bx r={[14.39, 19.0, 15.765, 19.1]} y={[0, 2.3]} m={M.wood} />
      <Bx r={[15.71, 16.6, 15.765, 18.7]} y={[3.2, 6.2]} m={M.mirror} cast={false} />
      <Bx r={[13.14, 17.0, 14.34, 18.2]} y={[0.1, 1.5]} m={M.fabric} />
      <Bx r={[10.64, 19.4, 15.765, 21.245]} y={[0, 7.6]} m={M.lightWood} />
      <Bx r={[5.765, 10.9, 5.985, 16.4]} y={[0, CEILING]} m={M.marble} />
      <Bx r={[5.985, 11.3, 7.06, 16.1]} y={[1.0, 1.75]} m={M.lacquer} />
      <Bx r={[5.985, 12.1, 6.085, 15.2]} y={[3.3, 5.05]} m={M.black} />
      <Bx r={[5.765, 20.1, 6.665, 21.245]} y={[0.2, 2.9]} m={M.wood} />
      <Plant x={15.1} z={8.5} kind="ficus" r={0.36} h={1.1} M={M} />
      <Bx r={[5.9, 7.9, 6.45, 8.1]} y={[0.1, 8.9]} m={M.linen} />
      <Bx r={[10.3, 7.9, 10.95, 8.1]} y={[0.1, 8.9]} m={M.linen} />

      {/* ----- Kitchen ----- */}
      <Bx r={[0.375, 11.25, 2.35, 19.3]} y={[0.3, 2.85]} m={M.kitchenBase} />
      <Bx r={[0.375, 11.25, 2.45, 19.3]} y={[2.85, 3.0]} m={M.stone} />
      <Bx r={[0.375, 11.25, 2.25, 19.3]} y={[0, 0.3]} m={M.black} />
      <Bx r={[0.7, 11.6, 2.0, 13.2]} y={[2.95, 3.02]} m={M.steel} cast={false} />
      <Cy x={0.55} z={12.4} r={0.06} y={[3.0, 4.1]} m={M.chrome} seg={8} />
      <Bx r={[0.65, 15.0, 2.05, 16.8]} y={[3.0, 3.06]} m={M.black} />
      <Bx r={[0.375, 15.0, 1.9, 16.8]} y={[6.0, 6.8]} m={M.steel} />
      <Bx r={[0.375, 15.5, 1.1, 16.3]} y={[6.8, CEILING]} m={M.steel} />
      <Bx r={[0.375, 13.5, 1.6, 14.95]} y={[5.2, 7.9]} m={M.kitchenUpper} />
      <Bx r={[0.375, 16.85, 1.6, 19.3]} y={[5.2, 7.9]} m={M.kitchenUpper} />
      <Bx r={[0.375, 19.35, 2.62, 21.245]} y={[0, 6.3]} m={M.steel} />

      {/* ----- Balcony ----- */}
      <Bx r={[0.45, 2.45, 10.7, 3.2]} y={[0, 1.4]} m={M.pot} />
      <PlanterRow spots={PLANTER_1RK} />
      <Cy x={5.3} z={5.0} r={0.08} y={[0, 2.1]} m={M.black} seg={8} />
      <Cy x={5.3} z={5.0} r={0.85} y={[2.1, 2.2]} m={M.lightWood} />
      <Chair x={3.5} z={5.1} rot={-Math.PI / 2} M={M} seat={M.lightWood} />
      <Chair x={7.1} z={5.1} rot={Math.PI / 2} M={M} seat={M.lightWood} />
      <Plant x={1.3} z={9.6} kind="areca" h={1.1} M={M} />

      {/* ----- Toilet ----- */}
      <Bx r={[14.1, 5.2, 15.765, 7.05]} y={[0, 2.7]} m={M.wood} />
      <Bx r={[14.05, 5.15, 15.765, 7.1]} y={[2.7, 2.82]} m={M.marble} />
      <Bx r={[14.38, 5.6, 15.48, 6.65]} y={[2.82, 3.1]} m={M.ceramic} />
      <Bx r={[15.72, 5.4, 15.765, 6.85]} y={[3.6, 6.2]} m={M.mirror} cast={false} />
      <Bx r={[15.09, 3.4, 15.765, 4.85]} y={[0, 2.6]} m={M.ceramic} />
      <Bx r={[13.49, 3.6, 15.09, 4.65]} y={[0, 1.35]} m={M.ceramic} />
      <Bx r={[13.14, 2.85, 15.765, 2.91]} y={[0, 6.8]} m={M.glass} cast={false} />
      <Cy x={14.8} z={1.6} r={0.3} y={[6.3, 6.4]} m={M.chrome} />
    </group>
  );
}

/* ---------- lights ---------- */

function RoomLights({ M, showCeiling, plan }: { M: Mats; showCeiling: boolean; plan: FlatPlan }) {
  const ROOMS = plan.rooms;
  return (
    <>
      {ROOMS.filter((r) => r.light && !['balcony', 'passage'].includes(r.id)).map((r) => (
        <pointLight
          key={r.id}
          position={[r.light![0], CEILING - 0.9, r.light![1]]}
          intensity={r.id.startsWith('toilet') ? 9 : 16}
          distance={24}
          decay={1.4}
          color="#ffe4c2"
        />
      ))}
      {showCeiling &&
        ROOMS.filter((r) => r.light && r.id !== 'dining').map((r) => (
          <mesh key={r.id} position={[r.light![0], CEILING - 0.01, r.light![1]]} rotation={[Math.PI / 2, 0, 0]} material={M.glow}>
            <circleGeometry args={[0.32, 24]} />
          </mesh>
        ))}
      {plan.type === '2BHK' && <pointLight position={[15.1, 6.2, 22.43]} intensity={10} distance={18} decay={1.4} color="#ffd9a6" />}
    </>
  );
}

/* ---------- surroundings seen through the windows ---------- */

const FT = 0.3048;

/** The same neighbourhood as the aerial view, seen from this flat's height. */
function Outside({ drop, flat }: { drop: number; flat: FlatPlan['flat'] }) {
  useEffect(() => {
    // the tour is always by day; give the aerial view its own time of day back on the way out
    const set = (t: 'day' | 'dusk') => {
      applyTimeOfDay(t);
      setCityTime(t);
    };
    set('day');
    return () => set(useStore.getState().time);
  }, []);
  return (
    <group position={[flat.planX + flat.x / FT, -drop, flat.planZ + flat.z / FT]} rotation={[0, Math.PI, 0]} scale={1 / FT}>
      <Neighbourhood shadows={false} traffic={false} />
      <Grounds />
      <NextTowers />
    </group>
  );
}

/** Towers A and C as seen from Tower B. */
function NextTowers() {
  const { flats, slabs } = useMemo(() => {
    const flats: { m: Matrix4 }[] = [];
    const slabs: { m: Matrix4 }[] = [];
    const turn = new Quaternion();
    for (const l of LAYOUTS) {
      if (l.def.id === 'B') continue;
      turn.setFromAxisAngle(new Vector3(0, 1, 0), l.def.rotation);
      for (const u of l.units) flats.push({ m: new Matrix4().compose(new Vector3(u.wx, u.wy, u.wz), turn, new Vector3(u.w - 0.22, UNIT_HEIGHT, u.d)) });
      const w = l.bounds.maxX - l.bounds.minX;
      const d = l.bounds.maxZ - l.bounds.minZ;
      for (let f = 1; f <= FLOORS + 1; f++)
        slabs.push({ m: new Matrix4().compose(new Vector3(l.center.x, floorY(f) + 0.13, l.center.z), turn, new Vector3(w + 1.2, 0.25, d + 1.6)) });
      slabs.push({ m: new Matrix4().compose(new Vector3(l.center.x, PODIUM_HEIGHT / 2, l.center.z), turn, new Vector3(w + 5, PODIUM_HEIGHT, d + 4)) });
    }
    return { flats, slabs };
  }, []);
  return (
    <>
      <Instances geometry={unitBox} material={facadeMaterial} items={flats} />
      <Instances geometry={unitBox} material={slabMaterial} items={slabs} />
    </>
  );
}

/* ---------- whole flat ---------- */

export function Interior({ plan, showCeiling, drop }: { plan: FlatPlan; showCeiling: boolean; drop: number }) {
  const ROOMS = plan.rooms;
  const M = useMaterials();
  const floorMat = { tile: M.tile, bath: M.bath, deck: M.deck, ledge: M.ledge } as const;
  return (
    <>
      {ROOMS.map((room) =>
        room.rects.map((r, i) => (
          <group key={room.id + i}>
            <Floor r={r} m={floorMat[room.floor]} tile={room.floor === 'bath' ? 1 : 2} />
            <Bx r={[r[0] - 0.3, r[1] - 0.3, r[2] + 0.3, r[3] + 0.3]} y={[-0.8, 0]} m={M.slab} cast={false} />
            {showCeiling && <Bx r={[r[0] - 0.4, r[1] - 0.4, r[2] + 0.4, r[3] + 0.4]} y={[CEILING, CEILING + 0.8]} m={M.ceiling} />}
          </group>
        )),
      )}
      <group {...blockers}>
        {plan.walls.map((w, i) => (
          <WallView key={i} w={w} M={M} />
        ))}
      </group>
      {plan.type === '1RK' ? <Furniture1RK M={M} /> : <Furniture2BHK M={M} />}
      <RoomLights M={M} showCeiling={showCeiling} plan={plan} />
      <Outside drop={drop} flat={plan.flat} />
    </>
  );
}
