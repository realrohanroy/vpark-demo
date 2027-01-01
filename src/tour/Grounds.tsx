import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { CanvasTexture, Color, ConeGeometry, Matrix4, MeshStandardMaterial, Quaternion, RepeatWrapping, SRGBColorSpace, Shape, ShapeGeometry, Euler, Vector2, Vector3 } from 'three';
import { GATE_X, PLOT, ROAD } from '../data/cityLayout';
import { Instances, addGrain, cityMaterials } from '../scene/Neighbourhood';
import { unitBox } from '../scene/materials';
import { vehicleGeometry } from '../scene/vehicles';

const noRaycast = () => null;

// The simplified plot the walk-through's photos were rendered with (see data/windowView.ts). The aerial view shows
// the traced site instead (scene/Site.tsx).
const pw = PLOT.maxX - PLOT.minX;
const pd = PLOT.maxZ - PLOT.minZ;
const pcx = (PLOT.minX + PLOT.maxX) / 2;
const pcz = (PLOT.minZ + PLOT.maxZ) / 2;
const POOL = { x: -2, z: 36 };

const at = (x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0, rz = 0) =>
  new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(0, ry, rz)), new Vector3(sx, sy, sz));

/** The plot as seen from the flat's windows: lawns, driveway, pool, play area, gate. */
export function Grounds() {
  const M = useMemo(
    () => ({
      lawn: addGrain(new MeshStandardMaterial({ color: '#8c9f5c', roughness: 1 }), 'grass', 6, 1.3),
      drive: addGrain(new MeshStandardMaterial({ color: '#b3a894', roughness: 0.95 }), 'paver', 4, 0.8),
      path: addGrain(new MeshStandardMaterial({ color: '#d4c5aa', roughness: 0.95 }), 'paver', 3, 0.5),
      deck: addGrain(new MeshStandardMaterial({ color: '#dccfb8', roughness: 0.9 }), 'paver', 3, 0.5),
      rubber: addGrain(new MeshStandardMaterial({ color: '#d08a55', roughness: 1 }), 'soil', 3, 0.5),
    }),
    [],
  );
  return (
    <group>
      <Flat x={pcx} z={pcz} w={pw} d={pd} y={0.12} m={M.lawn} />
      {/* driveway loop and the entrance from the main road */}
      <Flat x={pcx} z={PLOT.maxZ - 7} w={pw - 12} d={6} y={0.17} m={M.drive} />
      <Flat x={pcx} z={PLOT.minZ + 6.5} w={pw - 12} d={5} y={0.17} m={M.drive} />
      <Flat x={PLOT.minX + 6.5} z={pcz} w={5} d={pd - 10} y={0.18} m={M.drive} />
      <Flat x={PLOT.maxX - 6.5} z={pcz} w={5} d={pd - 10} y={0.18} m={M.drive} />
      <Flat x={GATE_X} z={(PLOT.maxZ - 7 + ROAD.z - ROAD.half) / 2} w={10} d={ROAD.z - ROAD.half - PLOT.maxZ + 7} y={0.19} m={M.drive} />
      <GardenPath m={M.path} />
      <Pool deck={M.deck} />
      <PlayArea rubber={M.rubber} />
      <Boundary />
      <ParkedCars />
    </group>
  );
}

function Flat({ x, z, w, d, y, m }: { x: number; z: number; w: number; d: number; y: number; m: MeshStandardMaterial }) {
  // real-size geometry (not a scaled unit plane) so the paving pattern keeps its scale
  const ref = useMemo(() => {
    const s = new Shape([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([a, b]) => new Vector2(a, b)));
    return new ShapeGeometry(s).rotateX(-Math.PI / 2);
  }, [w, d]);
  return <mesh geometry={ref} material={m} position={[x, y, z]} receiveShadow raycast={noRaycast} />;
}

/** Winding walk through the garden, built as a ribbon along a gentle sine. */
function GardenPath({ m }: { m: MeshStandardMaterial }) {
  const geo = useMemo(() => {
    const top: [number, number][] = [];
    const low: [number, number][] = [];
    for (let i = 0; i <= 80; i++) {
      const x = -98 + (i / 80) * 128;
      const z = 21.5 + 2.2 * Math.sin(x * 0.11);
      top.push([x, -(z - 0.9)]);
      low.push([x, -(z + 0.9)]);
    }
    return new ShapeGeometry(new Shape([...low, ...top.reverse()].map(([a, b]) => new Vector2(a, b)))).rotateX(-Math.PI / 2);
  }, []);
  return <mesh geometry={geo} material={m} position={[0, 0.16, 0]} receiveShadow raycast={noRaycast} />;
}

let ripples: CanvasTexture | null = null;
/** Bump for moving water: overlapping soft rings. */
function rippleTexture() {
  if (ripples) return ripples;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const img = g.createImageData(256, 256);
  const k = (Math.PI * 2) / 256;
  for (let y = 0; y < 256; y++)
    for (let x = 0; x < 256; x++) {
      const v =
        Math.sin((x * 3 + y * 2) * k + 2 * Math.sin(y * 3 * k)) + Math.sin((x * -2 + y * 5) * k + 1.6 * Math.sin(x * 2 * k)) + 0.5 * Math.sin((x * 7 + y * 6) * k);
      const l = 128 + v * 44;
      img.data.set([l, l, l, 255], (y * 256 + x) * 4);
    }
  g.putImageData(img, 0, 0);
  ripples = new CanvasTexture(c);
  ripples.wrapS = ripples.wrapT = RepeatWrapping;
  ripples.repeat.set(5, 2);
  return ripples;
}

function Pool({ deck }: { deck: MeshStandardMaterial }) {
  const water = useMemo(
    () => new MeshStandardMaterial({ color: '#2f9fc4', roughness: 0.08, metalness: 0.1, bumpMap: rippleTexture(), bumpScale: 1.2 }),
    [],
  );
  useFrame((_, dt) => {
    water.bumpMap!.offset.x += dt * 0.025;
    water.bumpMap!.offset.y += dt * 0.04;
  });
  const C = cityMaterials();
  const { beds, poles, shades } = useMemo(() => {
    const beds = [];
    const poles = [];
    const shades = [];
    for (let i = 0; i < 8; i++) {
      const x = POOL.x - 11 + i * 3.1;
      const white = new Color('#f6f3ec');
      beds.push({ m: at(x, 0.5, POOL.z - 6.1, 0.7, 0.12, 1.9), c: white });
      beds.push({ m: at(x, 0.72, POOL.z - 6.85, 0.7, 0.5, 0.1), c: white });
      if (i % 2) {
        poles.push({ m: at(x - 1.55, 1.35, POOL.z - 6.2, 0.07, 2.5, 0.07) });
        shades.push({ m: at(x - 1.55, 2.65, POOL.z - 6.2, 1.5, 0.6, 1.5), c: new Color(i % 4 === 1 ? '#e9e2d2' : '#c96f4a') });
      }
    }
    return { beds, poles, shades };
  }, []);
  const cone = useMemo(() => new ConeGeometry(1, 1, 8), []);
  return (
    <>
      <Flat x={POOL.x} z={POOL.z} w={31} d={16} y={0.2} m={deck} />
      <mesh position={[POOL.x, 0.24, POOL.z + 0.6]} raycast={noRaycast}>
        <boxGeometry args={[24.8, 0.1, 9.8]} />
        <meshStandardMaterial color="#f2eee5" roughness={0.6} />
      </mesh>
      <mesh position={[POOL.x, 0.28, POOL.z + 0.6]} material={water} receiveShadow raycast={noRaycast}>
        <boxGeometry args={[24, 0.1, 9]} />
      </mesh>
      <Instances geometry={unitBox} material={C.part} items={beds} cast />
      <Instances geometry={unitBox} material={C.pole} items={poles} />
      <Instances geometry={cone} material={C.part} items={shades} cast />
    </>
  );
}

function PlayArea({ rubber }: { rubber: MeshStandardMaterial }) {
  const C = cityMaterials();
  const items = useMemo(() => {
    const c = (h: string) => new Color(h);
    const px = -78;
    const pz = 30;
    return [
      // slide tower
      ...[-1, 1].flatMap((a) => [-1, 1].map((b) => ({ m: at(px - 4 + a * 0.8, 1.5, pz + b * 0.8, 0.14, 3, 0.14), c: c('#3a6ea5') }))),
      { m: at(px - 4, 1.6, pz, 1.8, 0.12, 1.8), c: c('#e6b32e') },
      { m: at(px - 4, 3.1, pz, 2.2, 0.14, 2.2), c: c('#d0473a') },
      { m: at(px - 1.9, 0.95, pz, 3, 0.1, 0.9, 0, -0.5), c: c('#3f9c5b') },
      // swings
      { m: at(px + 3.5, 2.4, pz - 2, 4.4, 0.12, 0.12), c: c('#d0473a') },
      ...[-2.1, 2.1].flatMap((a) => [-0.7, 0.7].map((b) => ({ m: at(px + 3.5 + a, 1.2, pz - 2 + b, 0.1, 2.5, 0.1), c: c('#d0473a') }))),
      ...[-1, 1].map((a) => ({ m: at(px + 3.5 + a, 0.6, pz - 2, 0.6, 0.06, 0.3), c: c('#2b2b2b') })),
      // see-saw
      { m: at(px + 3.5, 0.6, pz + 2.6, 3.2, 0.1, 0.35, 0, 0.16), c: c('#e6b32e') },
      { m: at(px + 3.5, 0.35, pz + 2.6, 0.3, 0.6, 0.3), c: c('#3a6ea5') },
    ];
  }, []);
  return (
    <>
      <Flat x={-78} z={30} w={17} d={12} y={0.18} m={rubber} />
      <Instances geometry={unitBox} material={C.part} items={items} cast />
    </>
  );
}

/** Compound wall with piers and coping, gate posts, guard cabin and a boom barrier. */
function Boundary() {
  const C = cityMaterials();
  const items = useMemo(() => {
    const wall = new Color('#e4d6bd');
    const pier = new Color('#c79f7c');
    const cap = new Color('#f6f1e6');
    const out: { m: Matrix4; c: Color }[] = [];
    const gate = 7;
    const run = (x1: number, z1: number, x2: number, z2: number) => {
      const len = Math.hypot(x2 - x1, z2 - z1);
      const alongX = Math.abs(x2 - x1) > Math.abs(z2 - z1);
      const cx = (x1 + x2) / 2;
      const cz = (z1 + z2) / 2;
      out.push({ m: at(cx, 1, cz, alongX ? len : 0.25, 2, alongX ? 0.25 : len), c: wall });
      out.push({ m: at(cx, 2.05, cz, alongX ? len : 0.4, 0.12, alongX ? 0.4 : len), c: cap });
      const n = Math.round(len / 6);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const x = x1 + (x2 - x1) * t;
        const z = z1 + (z2 - z1) * t;
        out.push({ m: at(x, 1.2, z, 0.5, 2.4, 0.5), c: pier }, { m: at(x, 2.46, z, 0.62, 0.12, 0.62), c: cap });
      }
    };
    run(PLOT.minX, PLOT.minZ, PLOT.maxX, PLOT.minZ);
    run(PLOT.minX, PLOT.minZ, PLOT.minX, PLOT.maxZ);
    run(PLOT.maxX, PLOT.minZ, PLOT.maxX, PLOT.maxZ);
    run(PLOT.minX, PLOT.maxZ, GATE_X - gate, PLOT.maxZ);
    run(GATE_X + gate, PLOT.maxZ, PLOT.maxX, PLOT.maxZ);
    // entrance portal
    const gz = PLOT.maxZ;
    for (const s of [-1, 1]) out.push({ m: at(GATE_X + s * (gate + 0.6), 2.9, gz, 1.6, 5.8, 1.6), c: pier });
    out.push({ m: at(GATE_X, 5.9, gz, gate * 2 + 4, 0.7, 2.6), c: cap });
    // guard cabin and barrier
    out.push({ m: at(GATE_X, 1.3, gz - 1.5, 1.7, 2.6, 2.2), c: wall }, { m: at(GATE_X, 2.7, gz - 1.5, 2.3, 0.14, 2.8), c: cap });
    out.push({ m: at(GATE_X, 1.6, gz - 1.5, 1.74, 0.9, 1.7), c: new Color('#33424c') });
    out.push({ m: at(GATE_X - 4, 1.05, gz - 3, 5.4, 0.12, 0.1), c: new Color('#d0473a') });
    return out;
  }, []);
  return <Instances geometry={unitBox} material={C.part} items={items} cast receive />;
}

const carGeo = vehicleGeometry('car');
function ParkedCars() {
  const C = cityMaterials();
  const items = useMemo(() => {
    const paint = ['#f4f4f2', '#c9ccd0', '#3a3f47', '#7b1f24', '#eceae6', '#22406b', '#b9a98c'];
    const out = [];
    for (let i = 0; i < 26; i++) {
      if ((i * 7) % 5 === 0) continue;
      out.push({ m: at(-96 + i * 7, 0.18, PLOT.minZ + 10.5, 1, 1, 1, Math.PI / 2), c: new Color(paint[(i * 5) % 7]) });
    }
    return out;
  }, []);
  return <Instances geometry={carGeo} material={C.vehicle} items={items} cast />;
}

/** Draws one flat's facade: wall, a large glazed opening with mullions, and a balcony rail. */
function facadeCanvas() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const win = { x: size * 0.1, y: size * 0.16, w: size * 0.8, h: size * 0.76 };

  g.fillStyle = '#efeae2';
  g.fillRect(0, 0, size, size);
  const grad = g.createLinearGradient(0, win.y, 0, win.y + win.h);
  grad.addColorStop(0, '#9fb4c4');
  grad.addColorStop(1, '#4d6477');
  g.fillStyle = grad;
  g.fillRect(win.x, win.y, win.w, win.h);
  // sky reflection streak
  g.fillStyle = 'rgba(255,255,255,0.18)';
  g.beginPath();
  g.moveTo(win.x + win.w * 0.55, win.y);
  g.lineTo(win.x + win.w * 0.75, win.y);
  g.lineTo(win.x + win.w * 0.45, win.y + win.h);
  g.lineTo(win.x + win.w * 0.25, win.y + win.h);
  g.fill();
  // mullions and balcony rail
  g.fillStyle = '#d8d2c8';
  g.fillRect(win.x + win.w / 3 - 3, win.y, 6, win.h);
  g.fillRect(win.x + (2 * win.w) / 3 - 3, win.y, 6, win.h);
  g.fillRect(win.x, win.y + win.h * 0.58, win.w, 7);
  g.strokeStyle = '#cfc8bd';
  g.lineWidth = 6;
  g.strokeRect(win.x, win.y, win.w, win.h);

  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Front of the neighbouring blocks (see NextBlocks in Interior.tsx). */
export const nextFacade = new MeshStandardMaterial({ map: facadeCanvas(), roughness: 0.55, metalness: 0.05 });
