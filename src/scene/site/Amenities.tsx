/**
 * Built landscape from the traced plans: the drop-off loop and island, stairs from the drop-off up to the
 * courtyard deck, the pool with coping, deck, pergola and bollards, the rooftop courts with line markings and
 * fences, and the terraces on Block C. Planting is in Vegetation.
 */
import { useMemo } from 'react';
import { CanvasTexture, CylinderGeometry, DoubleSide, MeshStandardMaterial, RingGeometry, SRGBColorSpace } from 'three';
import { STILT_HEIGHT } from '../../data/project';
import { SITE, type Vec2 } from '../../data/site';
import { glowsAtDusk, unitBox } from '../materials';
import { prismGeometry } from '../prism';
import {
  alongEdges,
  DROP_OFF,
  ENTRY_DRIVE,
  LOOP_WIDTH,
  orientedRect,
  pergolaGeometry,
  ROOF_Y,
  scaleAbout,
  stairSpots,
  stairsGeometry,
  TERRACE_Y,
  yaw,
} from './geo';
import { Flat, Instances, noRaycast, type Inst } from './parts';


const mat = {
  drive: new MeshStandardMaterial({ color: '#8e8983', roughness: 0.95 }),
  kerb: new MeshStandardMaterial({ color: '#cfcac1', roughness: 0.85 }),
  concrete: new MeshStandardMaterial({ color: '#a7a39b', roughness: 0.9 }),
  timber: new MeshStandardMaterial({ color: '#8d5f3b', roughness: 0.7 }),
  deck: new MeshStandardMaterial({ color: '#a98461', roughness: 0.8 }),
  white: new MeshStandardMaterial({ color: '#f2f0ea', roughness: 0.6 }),
  bollard: new MeshStandardMaterial({ color: '#2f3236', roughness: 0.5, metalness: 0.4 }),
  bollardLight: glowsAtDusk(new MeshStandardMaterial({ color: '#efe6d2', emissive: '#ffd59a' }), 4),
  water: glowsAtDusk(new MeshStandardMaterial({ color: '#67c7e2', roughness: 0.08, metalness: 0.1, emissive: '#3fd0ff' }), 0.35),
  fence: new MeshStandardMaterial({ color: '#2c4a34', roughness: 0.6, transparent: true, opacity: 0.35, side: DoubleSide, depthWrite: false }),
};

export function Amenities() {
  return (
    <group>
      <DropOff />
      <CourtyardStairs />
      <Pool />
      <Court poly={SITE.tennisCourt} kind="tennis" y={ROOF_Y} fence />
      <Court poly={SITE.pickleballCourt} kind="pickleball" y={ROOF_Y} fence />
      <Court poly={SITE.court10} kind="multi" y={ROOF_Y} />
      <Terraces />
    </group>
  );
}

/** Asphalt drive from the entry gate and the loop around a raised, planted island. */
function DropOff() {
  const { c, r } = DROP_OFF;
  const geo = useMemo(
    () => ({
      ring: new RingGeometry(r, r + LOOP_WIDTH, 48).rotateX(-Math.PI / 2),
      island: new CylinderGeometry(r - 0.2, r, 0.45, 48).translate(0, 0.225, 0),
      lawn: new CylinderGeometry(r - 0.45, r - 0.45, 0.02, 48),
    }),
    [r],
  );
  return (
    <group>
      <Flat poly={ENTRY_DRIVE} y={0.06} color="#8e8983" roughness={0.95} />
      <mesh geometry={geo.ring} material={mat.drive} position={[c[0], 0.07, c[1]]} receiveShadow raycast={noRaycast} />
      <mesh geometry={geo.island} material={mat.kerb} position={[c[0], 0, c[1]]} castShadow receiveShadow raycast={noRaycast} />
      <mesh geometry={geo.lawn} position={[c[0], 0.46, c[1]]} receiveShadow raycast={noRaycast}>
        <meshStandardMaterial color="#7fa863" roughness={1} />
      </mesh>
    </group>
  );
}

function CourtyardStairs() {
  const geo = useMemo(() => stairsGeometry(2.8, STILT_HEIGHT), []);
  const items = useMemo<Inst[]>(() => stairSpots().map((s) => ({ p: [s.p[0], 0, s.p[1]], r: s.r })), []);
  return <Instances geometry={geo} material={mat.concrete} items={items} />;
}

/** Pool: stone coping, water, a lawn around it, a timber deck with a pergola and loungers at the east end, bollards. */
function Pool() {
  const pool = SITE.pool as readonly Vec2[];
  const layout = useMemo(() => {
    const west = pool[0];
    const east = pool[4];
    const len = Math.hypot(east[0] - west[0], east[1] - west[1]);
    const along: Vec2 = [(east[0] - west[0]) / len, (east[1] - west[1]) / len];
    const r = yaw(along[0], along[1]);
    const deck: Vec2 = [east[0] + along[0] * 2.6, east[1] + along[1] * 2.6 + 0.6];
    const side: Vec2 = [-along[1], along[0]];
    const loungers: Inst[] = [-0.9, 0.9].map((o) => ({
      p: [deck[0] - along[0] * 0.2 + side[0] * o, 0.38, deck[1] - along[1] * 0.2 + side[1] * o],
      r,
      s: [1.9, 0.3, 0.7],
    }));
    const bollards = alongEdges(scaleAbout(pool, 1.32), 3.4).map((p): Inst => ({ p: [p[0], 0.35, p[1]], s: [0.14, 0.7, 0.14] }));
    const tops = bollards.map((b): Inst => ({ p: [b.p[0], 0.74, b.p[2]], s: [0.16, 0.08, 0.16] }));
    return { r, deck, loungers, bollards, tops };
  }, [pool]);
  const pergola = useMemo(() => pergolaGeometry(3.6, 3.2), []);
  const water = useMemo(() => prismGeometry(pool, 0.05), [pool]);
  return (
    <group>
      <Flat poly={scaleAbout(pool, 1.55)} y={0.05} color="#7da760" />
      <Flat poly={scaleAbout(pool, 1.1)} y={0.11} color="#cfc7b9" roughness={0.8} />
      <mesh geometry={water} material={mat.water} position={[0, 0.1, 0]} receiveShadow raycast={noRaycast} />
      <mesh geometry={unitBox} material={mat.deck} position={[layout.deck[0], 0.1, layout.deck[1]]} rotation={[0, layout.r, 0]} scale={[5, 0.2, 4.4]} receiveShadow castShadow raycast={noRaycast} />
      <mesh geometry={pergola} material={mat.timber} position={[layout.deck[0], 0.2, layout.deck[1]]} rotation={[0, layout.r, 0]} castShadow raycast={noRaycast} />
      <Instances geometry={unitBox} material={mat.white} items={layout.loungers} />
      <Instances geometry={unitBox} material={mat.bollard} items={layout.bollards} />
      <Instances geometry={unitBox} material={mat.bollardLight} items={layout.tops} cast={false} />
    </group>
  );
}

type CourtKind = 'tennis' | 'pickleball' | 'multi';

/** Court surface and line markings drawn on a canvas (long axis along u). */
function courtTexture(kind: CourtKind, len: number, width: number) {
  const px = 24; // pixels per metre
  const c = document.createElement('canvas');
  c.width = Math.round(len * px);
  c.height = Math.round(width * px);
  const g = c.getContext('2d')!;
  const surround = kind === 'tennis' ? '#3f7a58' : kind === 'pickleball' ? '#3d6f8c' : '#7a8a96';
  const play = kind === 'tennis' ? '#2f68b3' : kind === 'pickleball' ? '#3aa17a' : '#4f8fc0';
  g.fillStyle = surround;
  g.fillRect(0, 0, c.width, c.height);
  // playing area: real dimensions, centred and clamped to the slab
  const [pl, pw] = kind === 'tennis' ? [23.77, 10.97] : kind === 'pickleball' ? [13.41, 6.1] : [Math.min(13.4, len - 1), Math.min(6.1, width - 0.6)];
  const L = Math.min(pl, len - 0.6) * px;
  const W = Math.min(pw, width - 0.6) * px;
  const x0 = (c.width - L) / 2;
  const y0 = (c.height - W) / 2;
  g.fillStyle = play;
  g.fillRect(x0, y0, L, W);
  g.strokeStyle = '#f4f4f0';
  g.lineWidth = Math.max(2, 0.06 * px);
  g.strokeRect(x0, y0, L, W);
  const line = (xa: number, ya: number, xb: number, yb: number) => {
    g.beginPath();
    g.moveTo(xa, ya);
    g.lineTo(xb, yb);
    g.stroke();
  };
  line(x0 + L / 2, y0 - 6, x0 + L / 2, y0 + W + 6); // net
  if (kind === 'tennis') {
    const alley = (1.37 / 10.97) * W;
    line(x0, y0 + alley, x0 + L, y0 + alley);
    line(x0, y0 + W - alley, x0 + L, y0 + W - alley);
    const service = (6.4 / 23.77) * L;
    line(x0 + L / 2 - service, y0 + alley, x0 + L / 2 - service, y0 + W - alley);
    line(x0 + L / 2 + service, y0 + alley, x0 + L / 2 + service, y0 + W - alley);
    line(x0 + L / 2 - service, y0 + W / 2, x0 + L / 2 + service, y0 + W / 2);
  } else {
    const kitchen = (2.13 / 13.41) * L;
    line(x0 + L / 2 - kitchen, y0, x0 + L / 2 - kitchen, y0 + W);
    line(x0 + L / 2 + kitchen, y0, x0 + L / 2 + kitchen, y0 + W);
    line(x0, y0 + W / 2, x0 + L / 2 - kitchen, y0 + W / 2);
    line(x0 + L / 2 + kitchen, y0 + W / 2, x0 + L, y0 + W / 2);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function Court({ poly, kind, y, fence = false }: { poly: readonly Vec2[]; kind: CourtKind; y: number; fence?: boolean }) {
  const rect = useMemo(() => orientedRect(poly), [poly]);
  const map = useMemo(() => courtTexture(kind, rect.len, rect.width), [kind, rect]);
  const r = yaw(rect.along[0], rect.along[1]);
  const h = 3;
  return (
    <group position={[rect.centre[0], y, rect.centre[1]]} rotation={[0, r, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow raycast={noRaycast}>
        <planeGeometry args={[rect.len, rect.width]} />
        <meshStandardMaterial map={map} roughness={0.85} />
      </mesh>
      {/* net */}
      <mesh geometry={unitBox} material={mat.white} position={[0, 0.46, 0]} scale={[0.04, 0.92, rect.width * 0.85]} raycast={noRaycast} />
      {fence && (
        <>
          {[-1, 1].map((s) => (
            <mesh key={`l${s}`} geometry={unitBox} material={mat.fence} position={[0, h / 2, (s * rect.width) / 2]} scale={[rect.len, h, 0.03]} raycast={noRaycast} />
          ))}
          {[-1, 1].map((s) => (
            <mesh key={`w${s}`} geometry={unitBox} material={mat.fence} position={[(s * rect.len) / 2, h / 2, 0]} scale={[0.03, h, rect.width]} raycast={noRaycast} />
          ))}
        </>
      )}
    </group>
  );
}

/** Block C: roof garden on the top arm, sit-out terrace with pergolas on the lower arm's roof. */
function Terraces() {
  const garden = SITE.cRoofGarden as readonly Vec2[];
  const terrace = SITE.cSitOutTerrace as readonly Vec2[];
  const pergolas = useMemo(() => {
    const rect = orientedRect(terrace);
    const r = yaw(rect.along[0], rect.along[1]);
    return [-0.25, 0.2].map((t): Inst => ({
      p: [rect.centre[0] + rect.along[0] * rect.len * t, TERRACE_Y, rect.centre[1] + rect.along[1] * rect.len * t],
      r,
    }));
  }, [terrace]);
  const pergola = useMemo(() => pergolaGeometry(4.2, 3.2), []);
  return (
    <group>
      <Flat poly={garden} y={ROOF_Y} color="#77a159" />
      <Flat poly={scaleAbout(terrace, 0.96)} y={TERRACE_Y} color="#c8bba6" roughness={0.85} />
      <Instances geometry={pergola} material={mat.timber} items={pergolas} />
    </group>
  );
}
