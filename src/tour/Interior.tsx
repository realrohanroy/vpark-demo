import { useMemo, type ReactElement } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import {
  BoxGeometry,
  Color,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  type Material,
} from 'three';
import { CEILING, OPENING, ROOMS, WALLS, type Wall } from '../data/interior2bhk';
import { bathTile, deck, floorTile, marble, rug } from './textures';

const stop = (e: ThreeEvent<PointerEvent | MouseEvent>) => e.stopPropagation();
/** Walls and furniture swallow pointer events so floor hotspots behind them cannot be clicked. */
const blockers = { onClick: stop, onPointerMove: stop, onPointerOver: stop } as const;

type R = [number, number, number, number]; // x1, z1, x2, z2 in plan feet

function useMaterials() {
  return useMemo(() => {
    const std = (color: string, roughness = 0.8, metalness = 0, extra: Partial<MeshStandardMaterial> = {}) =>
      Object.assign(new MeshStandardMaterial({ color, roughness, metalness }), extra);
    const marbleMap = marble();
    return {
      wall: std('#e9e4dd', 0.95),
      ceiling: std('#f7f5f1', 1),
      tile: std('#ffffff', 0.35, 0, { map: floorTile() }),
      bath: std('#ffffff', 0.7, 0, { map: bathTile() }),
      deck: std('#ffffff', 0.8, 0, { map: deck() }),
      ledge: std('#bdb7ad', 0.9),
      slab: std('#cfcac2', 0.95),
      marble: std('#ffffff', 0.22, 0, { map: marbleMap }),
      wood: std('#86603f', 0.6),
      lightWood: std('#b48b62', 0.65),
      lacquer: std('#6f737b', 0.38),
      fabric: std('#a8a59f', 1),
      beige: std('#cdbfa8', 1),
      blue: std('#5d6f86', 1),
      terracotta: std('#b4674d', 1),
      linen: std('#f3f1ec', 0.9),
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
      doorWood: std('#6a4630', 0.55),
      plant: std('#4d7444', 0.9),
      pot: std('#c9baa4', 0.85),
      painting: std('#c39867', 0.9),
      rugA: std('#ffffff', 1, 0, { map: rug('#cfc4b3', '#a8977c', 2) }),
      rugB: std('#ffffff', 1, 0, { map: rug('#a9b2b6', '#7d8a90', 9) }),
      glow: new MeshBasicMaterial({ color: '#fff4dc' }),
      lampShade: std('#efe3cc', 0.9, 0, { emissive: new Color('#ffd9a0'), emissiveIntensity: 0.6 }),
      ground: std('#c6b998', 1),
      city: std('#d9cfbd', 0.95),
    };
  }, []);
}
type Mats = ReturnType<typeof useMaterials>;

/* ---------- primitives ---------- */

function Bx({ r, y, m, cast = true }: { r: R; y: [number, number]; m: Material; cast?: boolean }) {
  const [x1, z1, x2, z2] = r;
  return (
    <mesh position={[(x1 + x2) / 2, (y[0] + y[1]) / 2, (z1 + z2) / 2]} material={m} castShadow={cast} receiveShadow>
      <boxGeometry args={[x2 - x1, y[1] - y[0], z2 - z1]} />
    </mesh>
  );
}

function Cy({ x, z, r, y, m, seg = 32 }: { x: number; z: number; r: number; y: [number, number]; m: Material; seg?: number }) {
  return (
    <mesh position={[x, (y[0] + y[1]) / 2, z]} material={m} castShadow receiveShadow>
      <cylinderGeometry args={[r, r, y[1] - y[0], seg]} />
    </mesh>
  );
}

function Ball({ x, y, z, r, m }: { x: number; y: number; z: number; r: number; m: Material }) {
  return (
    <mesh position={[x, y, z]} material={m} castShadow>
      <icosahedronGeometry args={[r, 1]} />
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

function Armchair({ x, z, rot, M }: { x: number; z: number; rot: number; M: Mats }) {
  return (
    <group position={[x, 0, z]} rotation={[0, rot, 0]}>
      <mesh position={[0, 0.75, 0]} material={M.beige} castShadow receiveShadow>
        <boxGeometry args={[2.3, 1.1, 2.2]} />
      </mesh>
      <mesh position={[0, 1.4, 0.1]} material={M.linen} castShadow>
        <boxGeometry args={[1.7, 0.25, 1.8]} />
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

function Plant({ x, z, r = 0.45, h = 1.4, M }: { x: number; z: number; r?: number; h?: number; M: Mats }) {
  return (
    <>
      <Cy x={x} z={z} r={r} y={[0, h]} m={M.pot} />
      <Ball x={x} y={h + 0.9} z={z} r={0.85} m={M.plant} />
      <Ball x={x + 0.35} y={h + 1.7} z={z - 0.2} r={0.6} m={M.plant} />
      <Ball x={x - 0.3} y={h + 1.5} z={z + 0.25} r={0.55} m={M.plant} />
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

function Furniture({ M }: { M: Mats }) {
  const dining = { x: 14.3, z: 22.6 };
  const diningChairs = [0, 1, 2, 3, 4].map((i) => (i / 5) * Math.PI * 2 + 0.3);
  return (
    <group {...blockers}>
      {/* ----- Bedroom 2 ----- */}
      <Bx r={[4.175, 3.3, 4.6, 9.5]} y={[0, 3.9]} m={M.beige} />
      <Bx r={[4.6, 3.6, 10.8, 9.2]} y={[0, 1.25]} m={M.wood} />
      <Bx r={[4.65, 3.65, 10.75, 9.15]} y={[1.25, 1.95]} m={M.linen} />
      <Bx r={[8.4, 3.55, 10.85, 9.25]} y={[1.95, 2.03]} m={M.blue} />
      <Bx r={[4.8, 4.0, 6.0, 6.2]} y={[1.95, 2.45]} m={M.linen} />
      <Bx r={[4.8, 6.6, 6.0, 8.8]} y={[1.95, 2.45]} m={M.linen} />
      <Bx r={[4.3, 1.9, 5.8, 3.15]} y={[0, 1.9]} m={M.wood} />
      <Lamp x={5.05} z={2.5} y0={1.9} M={M} />
      <Bx r={[4.175, 9.7, 6.3, 12.4]} y={[0, 7.6]} m={M.lightWood} />
      <Bx r={[12.2, 4.2, 13.5, 8.2]} y={[0, 2.8]} m={M.wood} />
      <Bx r={[13.44, 4.8, 13.5, 7.6]} y={[3.6, 6.4]} m={M.mirror} cast={false} />
      <Bx r={[6.0, 2.2, 11.9, 10.6]} y={[0.004, 0.03]} m={M.rugB} cast={false} />

      {/* ----- Passage storage ----- */}
      <Bx r={[12.2, 12.85, 13.5, 18.25]} y={[0, 7.5]} m={M.kitchenUpper} />

      {/* ----- Toilet 1 ----- */}
      <Bx r={[4.175, 13.1, 5.9, 15.0]} y={[0, 2.7]} m={M.wood} />
      <Bx r={[4.175, 13.05, 5.95, 15.05]} y={[2.7, 2.82]} m={M.marble} />
      <Bx r={[4.5, 13.5, 5.6, 14.6]} y={[2.82, 3.1]} m={M.ceramic} />
      <Bx r={[4.18, 13.3, 4.22, 14.8]} y={[3.6, 6.2]} m={M.mirror} cast={false} />
      <Bx r={[4.175, 15.55, 4.85, 17.05]} y={[0, 2.6]} m={M.ceramic} />
      <Bx r={[4.85, 15.75, 6.45, 16.85]} y={[0, 1.35]} m={M.ceramic} />
      <Bx r={[4.175, 18.15, 6.8, 18.21]} y={[0, 6.8]} m={M.glass} cast={false} />
      <Cy x={4.55} z={19.3} r={0.3} y={[6.3, 6.4]} m={M.chrome} />

      {/* ----- Toilet 2 ----- */}
      <Bx r={[4.05, 20.8, 5.8, 22.6]} y={[0, 2.7]} m={M.wood} />
      <Bx r={[4.05, 20.75, 5.85, 22.65]} y={[2.7, 2.82]} m={M.marble} />
      <Bx r={[4.4, 21.15, 5.5, 22.25]} y={[2.82, 3.1]} m={M.ceramic} />
      <Bx r={[4.06, 21.0, 4.1, 22.4]} y={[3.6, 6.2]} m={M.mirror} cast={false} />
      <Bx r={[4.05, 23.1, 4.75, 24.6]} y={[0, 2.6]} m={M.ceramic} />
      <Bx r={[4.75, 23.3, 6.35, 24.4]} y={[0, 1.35]} m={M.ceramic} />
      <Bx r={[4.05, 25.15, 6.4, 25.21]} y={[0, 6.8]} m={M.glass} cast={false} />
      <Cy x={4.4} z={26.5} r={0.3} y={[6.3, 6.4]} m={M.chrome} />

      {/* ----- Kitchen ----- */}
      <Bx r={[14.0, 9.0, 16.0, 16.5]} y={[0.3, 2.85]} m={M.kitchenBase} />
      <Bx r={[14.0, 8.95, 16.1, 16.5]} y={[2.85, 3.0]} m={M.stone} />
      <Bx r={[16.0, 8.95, 19.55, 10.95]} y={[0.3, 2.85]} m={M.kitchenBase} />
      <Bx r={[16.0, 8.95, 19.55, 11.05]} y={[2.85, 3.0]} m={M.stone} />
      <Bx r={[14.0, 9.0, 16.0, 16.5]} y={[0, 0.3]} m={M.black} />
      <Bx r={[16.0, 8.95, 19.55, 10.85]} y={[0, 0.3]} m={M.black} />
      <Bx r={[14.3, 14.0, 15.6, 15.6]} y={[2.95, 3.02]} m={M.steel} cast={false} />
      <Cy x={14.2} z={14.8} r={0.06} y={[3.0, 4.1]} m={M.chrome} seg={8} />
      <Bx r={[17.3, 9.3, 19.1, 10.6]} y={[3.0, 3.06]} m={M.black} />
      <Bx r={[17.3, 8.95, 19.1, 10.4]} y={[6.0, 6.9]} m={M.steel} />
      <Bx r={[17.85, 8.95, 18.55, 9.6]} y={[6.9, CEILING]} m={M.steel} />
      <Bx r={[14.0, 11.3, 15.25, 16.4]} y={[5.2, 7.9]} m={M.kitchenUpper} />
      <Bx r={[14.0, 16.6, 16.4, 18.28]} y={[0, 6.3]} m={M.steel} />

      {/* ----- Balcony ----- */}
      <Bx r={[14.3, 3.2, 19.8, 4.0]} y={[0, 1.4]} m={M.pot} />
      {[15.0, 16.4, 17.8, 19.2].map((x) => (
        <Ball key={x} x={x} y={1.9} z={3.6} r={0.7} m={M.plant} />
      ))}
      <Cy x={18.2} z={6.0} r={0.08} y={[0, 2.3]} m={M.black} seg={8} />
      <Cy x={18.2} z={6.0} r={0.95} y={[2.3, 2.4]} m={M.lightWood} />
      <Chair x={16.9} z={6.1} rot={-Math.PI / 2} M={M} seat={M.lightWood} />
      <Chair x={19.5} z={6.1} rot={Math.PI / 2} M={M} seat={M.lightWood} />
      <Plant x={22.4} z={13.5} M={M} />

      {/* ----- Dining ----- */}
      <Cy x={dining.x} z={dining.z} r={1.8} y={[2.45, 2.55]} m={M.marble} seg={48} />
      <Cy x={dining.x} z={dining.z} r={0.22} y={[0.08, 2.45]} m={M.black} />
      <Cy x={dining.x} z={dining.z} r={0.9} y={[0, 0.08]} m={M.black} />
      {diningChairs.map((a, i) => (
        <Chair key={i} x={dining.x + Math.sin(a) * 2.35} z={dining.z + Math.cos(a) * 2.35} rot={a} M={M} seat={M.fabric} />
      ))}
      <Cy x={dining.x} z={dining.z} r={0.03} y={[7.3, CEILING]} m={M.black} seg={6} />
      <Cy x={dining.x} z={dining.z} r={0.85} y={[6.7, 7.3]} m={M.black} />
      <Cy x={dining.x} z={dining.z} r={0.78} y={[6.68, 6.71]} m={M.glow} />
      <Bx r={[21.4, 19.6, 22.875, 24.6]} y={[0.3, 2.7]} m={M.wood} />
      <Bx r={[21.35, 19.55, 22.875, 24.65]} y={[2.7, 2.8]} m={M.marble} />
      <Bx r={[22.83, 20.3, 22.875, 23.9]} y={[4.0, 6.6]} m={M.painting} cast={false} />

      {/* ----- Drawing room ----- */}
      <Bx r={[12.15, 29.4, 12.4, 35.8]} y={[0, CEILING]} m={M.marble} />
      <Bx r={[12.4, 30.2, 13.7, 35.0]} y={[1.0, 1.85]} m={M.lacquer} />
      <Bx r={[12.4, 31.0, 12.5, 34.2]} y={[3.3, 5.15]} m={M.black} />
      <Bx r={[12.15, 36.0, 13.4, 37.625]} y={[0.2, 3.2]} m={M.wood} />
      <Bx r={[20.7, 29.4, 22.875, 36.6]} y={[0.2, 1.45]} m={M.fabric} />
      <Bx r={[22.15, 29.4, 22.875, 36.6]} y={[1.45, 2.5]} m={M.fabric} />
      <Bx r={[20.7, 29.4, 22.875, 29.95]} y={[1.45, 2.05]} m={M.fabric} />
      <Bx r={[20.7, 36.05, 22.875, 36.6]} y={[1.45, 2.05]} m={M.fabric} />
      <Bx r={[20.8, 29.95, 22.15, 32.95]} y={[1.45, 1.75]} m={M.linen} />
      <Bx r={[20.8, 33.05, 22.15, 36.05]} y={[1.45, 1.75]} m={M.linen} />
      <Bx r={[21.6, 30.3, 22.1, 31.5]} y={[1.75, 2.8]} m={M.terracotta} />
      <Bx r={[21.6, 34.6, 22.1, 35.8]} y={[1.75, 2.8]} m={M.blue} />
      <Armchair x={19.0} z={29.0} rot={2.2} M={M} />
      <Cy x={17.4} z={33.0} r={1.0} y={[0, 1.15]} m={M.wood} />
      <Cy x={17.4} z={33.0} r={1.3} y={[1.15, 1.3]} m={M.marble} seg={48} />
      <Bx r={[14.6, 30.0, 20.5, 36.2]} y={[0.004, 0.03]} m={M.rugA} cast={false} />
      <Bx r={[22.55, 28.7, 22.75, 29.25]} y={[0.1, 8.9]} m={M.linen} />
      <Bx r={[22.55, 36.75, 22.75, 37.4]} y={[0.1, 8.9]} m={M.linen} />
      <Plant x={22.2} z={25.7} M={M} />

      {/* ----- Bedroom 1 ----- */}
      <Bx r={[2.6, 37.2, 8.9, 37.625]} y={[0, 3.9]} m={M.beige} />
      <Bx r={[2.8, 31.0, 8.7, 37.2]} y={[0, 1.25]} m={M.wood} />
      <Bx r={[2.85, 31.05, 8.65, 37.15]} y={[1.25, 1.95]} m={M.linen} />
      <Bx r={[2.75, 30.95, 8.75, 33.2]} y={[1.95, 2.03]} m={M.terracotta} />
      <Bx r={[3.3, 35.7, 5.5, 36.9]} y={[1.95, 2.45]} m={M.linen} />
      <Bx r={[6.0, 35.7, 8.2, 36.9]} y={[1.95, 2.45]} m={M.linen} />
      <Bx r={[1.3, 36.2, 2.5, 37.5]} y={[0, 1.9]} m={M.wood} />
      <Bx r={[8.95, 36.2, 9.95, 37.5]} y={[0, 1.9]} m={M.wood} />
      <Lamp x={1.9} z={36.85} y0={1.9} M={M} />
      <Lamp x={9.45} z={36.85} y0={1.9} M={M} />
      <Bx r={[10.1, 32.4, 11.65, 37.625]} y={[0, 7.6]} m={M.lightWood} />
      <Bx r={[2.0, 28.4, 9.6, 33.4]} y={[0.004, 0.03]} m={M.rugA} cast={false} />
      <Bx r={[0.4, 28.7, 0.6, 29.4]} y={[0.1, 8.9]} m={M.linen} />
      <Bx r={[0.4, 35.9, 0.6, 36.6]} y={[0.1, 8.9]} m={M.linen} />

      {/* ----- Utility balcony ----- */}
      <Bx r={[0.4, 25.0, 2.4, 27.0]} y={[0, 2.8]} m={M.ceramic} />
    </group>
  );
}

/* ---------- lights ---------- */

function RoomLights({ M, showCeiling }: { M: Mats; showCeiling: boolean }) {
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
      <pointLight position={[14.3, 6.2, 22.6]} intensity={10} distance={18} decay={1.4} color="#ffd9a6" />
    </>
  );
}

/* ---------- surroundings seen through the windows ---------- */

function Outside({ drop, M }: { drop: number; M: Mats }) {
  const city = useMemo(() => {
    const n = 140;
    const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), M.city, n);
    const m = new Matrix4();
    let s = 99;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const d = 260 + r() * 1300;
      const w = 50 + r() * 90;
      const h = 25 + r() * (r() > 0.85 ? 160 : 60);
      m.makeScale(w, h, 40 + r() * 80);
      m.setPosition(11 + Math.cos(a) * d, -drop + h / 2, 19 + Math.sin(a) * d);
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
    return mesh;
  }, [drop, M.city]);
  return (
    <>
      <mesh position={[11, -drop, 19]} rotation={[-Math.PI / 2, 0, 0]} material={M.ground}>
        <planeGeometry args={[6000, 6000]} />
      </mesh>
      <primitive object={city} />
    </>
  );
}

/* ---------- whole flat ---------- */

export function Interior({ showCeiling, drop }: { showCeiling: boolean; drop: number }) {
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
        {WALLS.map((w, i) => (
          <WallView key={i} w={w} M={M} />
        ))}
      </group>
      <Furniture M={M} />
      <RoomLights M={M} showCeiling={showCeiling} />
      <Outside drop={drop} M={M} />
    </>
  );
}
