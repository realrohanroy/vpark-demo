/**
 * Site around the building, laid out from the traced stilt, ground and terrace plans (src/data/site.ts).
 * Simple shapes for now: the landscaping proper comes in the exterior "site" phase.
 */
import { useLayoutEffect, useMemo, useRef } from 'react';
import { Color, CylinderGeometry, IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { STILT_HEIGHT, TOWER_TOP } from '../data/project';
import { MASSES, ROAD_WIDTH, SITE, type Vec2 } from '../data/site';
import { unitBox } from './materials';
import { flatGeometry, inside, prismGeometry } from './prism';

const noRaycast = () => null;

const BOUNDARY = SITE.boundary;
const ROAD_Z = SITE.roadEdge[0][1] + ROAD_WIDTH / 2; // centre line of the 24 m road
const bounds = {
  minX: Math.min(...BOUNDARY.map((p) => p[0])),
  maxX: Math.max(...BOUNDARY.map((p) => p[0])),
  minZ: Math.min(...BOUNDARY.map((p) => p[1])),
  maxZ: Math.max(...BOUNDARY.map((p) => p[1])),
};
const PLATE = MASSES.slab[0];
const GATES = [SITE.entryGate, SITE.exitGate];

function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function Flat({ poly, y, color, roughness = 1 }: { poly: readonly Vec2[]; y: number; color: string; roughness?: number }) {
  const geo = useMemo(() => flatGeometry(poly, y), [poly, y]);
  return (
    <mesh geometry={geo} receiveShadow raycast={noRaycast}>
      <meshStandardMaterial color={color} roughness={roughness} />
    </mesh>
  );
}

function circle(c: Vec2, rim: Vec2, n = 40): Vec2[] {
  const r = Math.hypot(rim[0] - c[0], rim[1] - c[1]);
  return Array.from({ length: n }, (_, i) => [c[0] + r * Math.cos((i / n) * Math.PI * 2), c[1] + r * Math.sin((i / n) * Math.PI * 2)] as Vec2);
}

export function Site() {
  const [dc, drim] = SITE.dropOff;
  const entryMid: Vec2 = [(SITE.entryGate[0][0] + SITE.entryGate[1][0]) / 2, SITE.roadEdge[0][1]];
  const entryDrive: Vec2[] = [
    [entryMid[0] - 4, entryMid[1] + 0.5],
    [entryMid[0] + 4, entryMid[1] + 0.5],
    [dc[0] + 4, dc[1]],
    [dc[0] - 4, dc[1]],
  ];
  return (
    <group>
      {/* surrounding land */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow raycast={noRaycast}>
        <planeGeometry args={[3000, 3000]} />
        <meshStandardMaterial color="#d9ccb4" roughness={1} />
      </mesh>
      {/* site: mostly paved driveways and parking around the podium */}
      <Flat poly={BOUNDARY} y={0.03} color="#bdb6aa" />
      <Flat poly={SITE.jdaPlot} y={0.03} color="#9fbb84" />
      <Flat poly={SITE.frontGarden} y={0.05} color="#8fb174" />
      <Flat poly={SITE.featureGarden} y={0.05} color="#8fb174" />
      <Flat poly={entryDrive} y={0.06} color="#9e9890" />
      <Flat poly={circle(dc, drim)} y={0.07} color="#a7a197" />
      <Flat poly={SITE.rampWest} y={0.06} color="#77736d" />
      <Flat poly={SITE.rampEast} y={0.06} color="#77736d" />
      {/* main road along the front (24 m, from the stilt plan) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, ROAD_Z]} receiveShadow raycast={noRaycast}>
        <planeGeometry args={[2400, ROAD_WIDTH]} />
        <meshStandardMaterial color="#5b5d60" roughness={1} />
      </mesh>

      {/* swimming pool with its deck */}
      <Flat poly={scaleAbout(SITE.pool, 1.25)} y={0.08} color="#e6ddcc" />
      <Flat poly={SITE.pool} y={0.16} color="#3fb0d8" roughness={0.15} />

      <CourtyardDeck />
      <RoofCourts />
      <Gatehouses />
      <CompoundWall />
      <Trees />
      <Neighbourhood />
    </group>
  );
}

function scaleAbout(poly: readonly Vec2[], s: number): Vec2[] {
  const cx = poly.reduce((a, p) => a + p[0], 0) / poly.length;
  const cz = poly.reduce((a, p) => a + p[1], 0) / poly.length;
  return poly.map(([x, z]) => [cx + (x - cx) * s, cz + (z - cz) * s]);
}

/** The raised garden between Blocks B and C, on the stilt parking's roof (from the ground floor plan). */
function CourtyardDeck() {
  const geo = useMemo(() => prismGeometry(SITE.courtyardLawn, STILT_HEIGHT), []);
  return (
    <group>
      <mesh geometry={geo} castShadow receiveShadow raycast={noRaycast}>
        <meshStandardMaterial color="#9a958e" roughness={0.9} />
      </mesh>
      <Flat poly={SITE.courtyardLawn} y={STILT_HEIGHT + 0.02} color="#86ad6a" />
    </group>
  );
}

/** Tennis, pickleball and a third court on Block B's roof; a garden on Block C's (from the terrace plan). */
function RoofCourts() {
  const y = TOWER_TOP + 0.72;
  return (
    <group>
      <Flat poly={SITE.tennisCourt} y={y} color="#4a7fbf" roughness={0.8} />
      <Flat poly={SITE.pickleballCourt} y={y} color="#5aa36a" roughness={0.8} />
      <Flat poly={SITE.court10} y={y} color="#8cb7d6" roughness={0.8} />
      <Flat poly={SITE.cRoofGarden} y={y} color="#79a35c" />
    </group>
  );
}

function Gatehouses() {
  const geos = useMemo(() => [SITE.gatehouse1, SITE.gatehouse2, SITE.gatehouse3].map((p) => prismGeometry(p, 3)), []);
  return (
    <>
      {geos.map((g, i) => (
        <mesh key={i} geometry={g} castShadow receiveShadow raycast={noRaycast}>
          <meshStandardMaterial color="#efece6" roughness={0.8} />
        </mesh>
      ))}
    </>
  );
}

/** Compound wall along the site edge, open at the two gates on the road. */
function CompoundWall() {
  const h = 2.2;
  const t = 0.4;
  const mat = useMemo(() => new MeshStandardMaterial({ color: '#cdbfa6', roughness: 0.9 }), []);
  const pieces = useMemo(() => {
    const out: { x: number; z: number; len: number; angle: number }[] = [];
    for (let i = 0; i < BOUNDARY.length; i++) {
      const a = BOUNDARY[i];
      const b = BOUNDARY[(i + 1) % BOUNDARY.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const dir: Vec2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      // cut out the gates where they lie on this edge
      let spans: [number, number][] = [[0, len]];
      for (const g of GATES) {
        const s = g.map((p) => (p[0] - a[0]) * dir[0] + (p[1] - a[1]) * dir[1]);
        const off = Math.abs((g[0][0] - a[0]) * dir[1] - (g[0][1] - a[1]) * dir[0]);
        if (off > 0.5) continue;
        const [g0, g1] = [Math.min(...s), Math.max(...s)];
        spans = spans.flatMap(([s0, s1]): [number, number][] =>
          g1 <= s0 || g0 >= s1 ? [[s0, s1]] : [[s0, g0], [g1, s1]],
        );
        spans = spans.filter(([p, q]) => q - p > 0.2);
      }
      for (const [s0, s1] of spans) {
        const m = (s0 + s1) / 2;
        out.push({ x: a[0] + dir[0] * m, z: a[1] + dir[1] * m, len: s1 - s0, angle: Math.atan2(-dir[1], dir[0]) });
      }
    }
    return out;
  }, []);
  return (
    <>
      {pieces.map((p, i) => (
        <mesh key={i} geometry={unitBox} material={mat} position={[p.x, h / 2, p.z]} rotation={[0, p.angle, 0]} scale={[p.len + t, h, t]} castShadow raycast={noRaycast} />
      ))}
    </>
  );
}

function Trees() {
  const trunks = useRef<InstancedMesh>(null!);
  const crowns = useRef<InstancedMesh>(null!);
  const trees = useMemo(() => {
    const r = seeded(42);
    const list: { x: number; y: number; z: number; s: number }[] = [];
    const clear = (p: Vec2) => !inside(p, PLATE) && !inside(p, SITE.courtyardLawn) && !inside(p, scaleAbout(SITE.pool, 1.4));
    // along the inside of the compound wall, except the front (that gets the garden) and the gates
    for (let i = 0; i < BOUNDARY.length; i++) {
      const a = BOUNDARY[i];
      const b = BOUNDARY[(i + 1) % BOUNDARY.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let s = 3; s < len - 2; s += 7) {
        const t = s / len;
        const x = a[0] + (b[0] - a[0]) * t;
        const z = a[1] + (b[1] - a[1]) * t;
        // step 2.5 m inwards
        const nx = -(b[1] - a[1]) / len;
        const nz = (b[0] - a[0]) / len;
        const p1: Vec2 = [x + nx * 2.5, z + nz * 2.5];
        const p2: Vec2 = [x - nx * 2.5, z - nz * 2.5];
        const p = inside(p1, BOUNDARY) ? p1 : p2;
        if (p[1] > SITE.roadEdge[0][1] - 4) continue;
        if (clear(p)) list.push({ x: p[0], y: 0, z: p[1], s: 0.9 + r() * 0.5 });
      }
    }
    // gardens: front garden, feature garden, the J.D.A. plot, the courtyard deck
    const scatter = (poly: readonly Vec2[], n: number, y: number, s0: number) => {
      const xs = poly.map((p) => p[0]);
      const zs = poly.map((p) => p[1]);
      for (let k = 0, tries = 0; k < n && tries < n * 30; tries++) {
        const p: Vec2 = [Math.min(...xs) + r() * (Math.max(...xs) - Math.min(...xs)), Math.min(...zs) + r() * (Math.max(...zs) - Math.min(...zs))];
        if (!inside(p, poly)) continue;
        list.push({ x: p[0], y, z: p[1], s: s0 + r() * 0.5 });
        k++;
      }
    };
    scatter(SITE.frontGarden, 22, 0, 0.7);
    scatter(SITE.featureGarden, 8, 0, 0.6);
    scatter(SITE.jdaPlot, 10, 0, 0.8);
    scatter(SITE.courtyardLawn, 7, STILT_HEIGHT, 0.6);
    // roadside avenue
    for (let x = -600; x <= 600; x += 12) {
      list.push({ x, y: 0, z: ROAD_Z - ROAD_WIDTH / 2 - 2, s: 1 + r() * 0.4 });
      list.push({ x: x + 6, y: 0, z: ROAD_Z + ROAD_WIDTH / 2 + 2, s: 1 + r() * 0.4 });
    }
    // scattered surroundings
    for (let i = 0; i < 260; i++) {
      const x = -700 + r() * 1400;
      const z = -700 + r() * 1400;
      if (x > bounds.minX - 20 && x < bounds.maxX + 20 && z > bounds.minZ - 20 && z < ROAD_Z + ROAD_WIDTH / 2 + 6) continue;
      list.push({ x, y: 0, z, s: 0.8 + r() * 0.9 });
    }
    return list;
  }, []);

  const trunkGeo = useMemo(() => new CylinderGeometry(0.18, 0.28, 1, 6), []);
  const crownGeo = useMemo(() => new IcosahedronGeometry(1, 1), []);

  useLayoutEffect(() => {
    const m = new Matrix4();
    const q = new Quaternion();
    const c = new Color();
    const r = seeded(7);
    trees.forEach((t, i) => {
      m.compose(new Vector3(t.x, t.y + 1.3 * t.s, t.z), q, new Vector3(t.s, 2.6 * t.s, t.s));
      trunks.current.setMatrixAt(i, m);
      m.compose(new Vector3(t.x, t.y + 3.6 * t.s, t.z), q, new Vector3(2.4 * t.s, 2.1 * t.s, 2.4 * t.s));
      crowns.current.setMatrixAt(i, m);
      c.setHSL(0.24 + r() * 0.06, 0.38 + r() * 0.15, 0.3 + r() * 0.1);
      crowns.current.setColorAt(i, c);
    });
    trunks.current.instanceMatrix.needsUpdate = true;
    crowns.current.instanceMatrix.needsUpdate = true;
    crowns.current.instanceColor!.needsUpdate = true;
    trunks.current.computeBoundingSphere();
    crowns.current.computeBoundingSphere();
  }, [trees]);

  return (
    <>
      <instancedMesh ref={trunks} args={[trunkGeo, undefined, trees.length]} castShadow raycast={noRaycast}>
        <meshStandardMaterial color="#6b5540" roughness={1} />
      </instancedMesh>
      <instancedMesh ref={crowns} args={[crownGeo, undefined, trees.length]} castShadow receiveShadow raycast={noRaycast}>
        <meshStandardMaterial roughness={0.95} flatShading />
      </instancedMesh>
    </>
  );
}

/** Low-rise neighbourhood in Jaipur's warm sandstone palette, for context. */
function Neighbourhood() {
  const ref = useRef<InstancedMesh>(null!);
  const blocks = useMemo(() => {
    const r = seeded(99);
    const palette = ['#e8d5b5', '#e2c6a4', '#d9c3a5', '#ecdcc2', '#d6b896', '#e6cfc0'];
    const list: { x: number; z: number; w: number; d: number; h: number; color: string }[] = [];
    while (list.length < 320) {
      const x = -650 + r() * 1300;
      const z = -650 + r() * 1300;
      if (x > bounds.minX - 30 && x < bounds.maxX + 30 && z > bounds.minZ - 30 && z < ROAD_Z + 18) continue;
      if (Math.abs(z - ROAD_Z) < ROAD_WIDTH / 2 + 8) continue;
      const far = Math.hypot(x, z) > 300;
      list.push({
        x,
        z,
        w: 8 + r() * 16,
        d: 8 + r() * 16,
        h: far && r() > 0.85 ? 18 + r() * 22 : 4 + r() * 10,
        color: palette[Math.floor(r() * palette.length)],
      });
    }
    return list;
  }, []);

  useLayoutEffect(() => {
    const m = new Matrix4();
    const q = new Quaternion();
    const c = new Color();
    blocks.forEach((b, i) => {
      m.compose(new Vector3(b.x, b.h / 2, b.z), q, new Vector3(b.w, b.h, b.d));
      ref.current.setMatrixAt(i, m);
      ref.current.setColorAt(i, c.set(b.color));
    });
    ref.current.instanceMatrix.needsUpdate = true;
    ref.current.instanceColor!.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [blocks]);

  return (
    <instancedMesh ref={ref} args={[unitBox, undefined, blocks.length]} castShadow receiveShadow raycast={noRaycast}>
      <meshStandardMaterial roughness={0.95} />
    </instancedMesh>
  );
}
