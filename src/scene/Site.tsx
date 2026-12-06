import { useLayoutEffect, useMemo, useRef } from 'react';
import { Color, CylinderGeometry, IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { TOWER_TOP } from '../data/project';
import { unitBox } from './materials';

const noRaycast = () => null;

// Site extents (placeholder until we have the real site plan)
const PLOT = { minX: -108, maxX: 96, minZ: -38, maxZ: 60 };
const ROAD_Z = 74;

function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

export function Site() {
  const pw = PLOT.maxX - PLOT.minX;
  const pd = PLOT.maxZ - PLOT.minZ;
  const pcx = (PLOT.minX + PLOT.maxX) / 2;
  const pcz = (PLOT.minZ + PLOT.maxZ) / 2;
  return (
    <group>
      {/* surrounding land */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow raycast={noRaycast}>
        <planeGeometry args={[3000, 3000]} />
        <meshStandardMaterial color="#d9ccb4" roughness={1} />
      </mesh>
      {/* landscaped plot */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[pcx, 0.03, pcz]} receiveShadow raycast={noRaycast}>
        <planeGeometry args={[pw, pd]} />
        <meshStandardMaterial color="#93b37a" roughness={1} />
      </mesh>
      {/* internal driveway loop */}
      <Strip x={pcx} z={PLOT.maxZ - 6} w={pw - 10} d={6} color="#b9b2a6" />
      <Strip x={pcx} z={PLOT.minZ + 5} w={pw - 10} d={5} color="#b9b2a6" />
      <Strip x={PLOT.minX + 5} z={pcz} w={5} d={pd - 8} color="#b9b2a6" />
      <Strip x={PLOT.maxX - 5} z={pcz} w={5} d={pd - 8} color="#b9b2a6" />
      {/* entrance drive to the main road */}
      <Strip x={-36} z={(PLOT.maxZ + ROAD_Z) / 2} w={10} d={ROAD_Z - PLOT.maxZ} color="#8e8a84" />
      {/* main road (position indicative) */}
      <Strip x={0} z={ROAD_Z} w={2400} d={16} color="#5b5d60" y={0.05} />

      {/* swimming pool with deck */}
      <Strip x={-2} z={36} w={30} d={14} color="#e6ddcc" y={0.08} />
      <mesh position={[-2, 0.16, 36]} raycast={noRaycast}>
        <boxGeometry args={[24, 0.1, 9]} />
        <meshStandardMaterial color="#3fb0d8" roughness={0.15} metalness={0.1} />
      </mesh>
      {/* kids play area */}
      <Strip x={-78} z={30} w={16} d={11} color="#e0a56a" y={0.07} />
      {/* rooftop sports court on Tower B (from the builder's rooftop render) */}
      <mesh position={[-20, TOWER_TOP + 0.75, 0]} raycast={noRaycast}>
        <boxGeometry args={[18, 0.05, 9]} />
        <meshStandardMaterial color="#4f8f6b" roughness={0.9} />
      </mesh>

      <CompoundWall />
      <Trees />
      <Neighbourhood />
    </group>
  );
}

function Strip({ x, z, w, d, color, y = 0.06 }: { x: number; z: number; w: number; d: number; color: string; y?: number }) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, y, z]} receiveShadow raycast={noRaycast}>
      <planeGeometry args={[w, d]} />
      <meshStandardMaterial color={color} roughness={1} />
    </mesh>
  );
}

function CompoundWall() {
  const h = 2.2;
  const t = 0.4;
  const mat = useMemo(() => new MeshStandardMaterial({ color: '#cdbfa6', roughness: 0.9 }), []);
  const pw = PLOT.maxX - PLOT.minX;
  const pd = PLOT.maxZ - PLOT.minZ;
  const pcx = (PLOT.minX + PLOT.maxX) / 2;
  const pcz = (PLOT.minZ + PLOT.maxZ) / 2;
  const walls: [number, number, number, number][] = [
    [pcx, PLOT.minZ, pw, t],
    [PLOT.minX, pcz, t, pd],
    [PLOT.maxX, pcz, t, pd],
    // front wall with a gap for the entrance
    [(PLOT.minX + -42) / 2, PLOT.maxZ, -42 - PLOT.minX, t],
    [(-30 + PLOT.maxX) / 2, PLOT.maxZ, PLOT.maxX + 30, t],
  ];
  return (
    <>
      {walls.map(([x, z, w, d], i) => (
        <mesh key={i} geometry={unitBox} material={mat} position={[x, h / 2, z]} scale={[w, h, d]} castShadow raycast={noRaycast} />
      ))}
    </>
  );
}

function Trees() {
  const trunks = useRef<InstancedMesh>(null!);
  const crowns = useRef<InstancedMesh>(null!);
  const trees = useMemo(() => {
    const r = seeded(42);
    const list: { x: number; z: number; s: number }[] = [];
    // along the inside of the compound wall
    for (let x = PLOT.minX + 4; x <= PLOT.maxX - 4; x += 7) {
      list.push({ x, z: PLOT.minZ + 2.5, s: 0.9 + r() * 0.5 });
      if (x < -44 || x > -28) list.push({ x, z: PLOT.maxZ - 2.5, s: 0.9 + r() * 0.5 });
    }
    for (let z = PLOT.minZ + 8; z <= PLOT.maxZ - 8; z += 7) {
      list.push({ x: PLOT.minX + 2.5, z, s: 0.9 + r() * 0.5 });
      list.push({ x: PLOT.maxX - 2.5, z, s: 0.9 + r() * 0.5 });
    }
    // garden clusters
    for (let i = 0; i < 26; i++) list.push({ x: -40 + r() * 70, z: 22 + r() * 30, s: 0.7 + r() * 0.5 });
    for (let i = 0; i < 12; i++) list.push({ x: -100 + r() * 40, z: 18 + r() * 30, s: 0.7 + r() * 0.5 });
    // roadside avenue
    for (let x = -600; x <= 600; x += 12) {
      list.push({ x, z: ROAD_Z - 11, s: 1 + r() * 0.4 });
      list.push({ x: x + 6, z: ROAD_Z + 11, s: 1 + r() * 0.4 });
    }
    // scattered surroundings
    for (let i = 0; i < 260; i++) {
      const x = -700 + r() * 1400;
      const z = -700 + r() * 1400;
      if (x > PLOT.minX - 20 && x < PLOT.maxX + 20 && z > PLOT.minZ - 20 && z < ROAD_Z + 20) continue;
      list.push({ x, z, s: 0.8 + r() * 0.9 });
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
      m.compose(new Vector3(t.x, 1.3 * t.s, t.z), q, new Vector3(t.s, 2.6 * t.s, t.s));
      trunks.current.setMatrixAt(i, m);
      m.compose(new Vector3(t.x, 3.6 * t.s, t.z), q, new Vector3(2.4 * t.s, 2.1 * t.s, 2.4 * t.s));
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
      if (x > PLOT.minX - 30 && x < PLOT.maxX + 30 && z > PLOT.minZ - 30 && z < ROAD_Z + 18) continue;
      if (Math.abs(z - ROAD_Z) < 16) continue;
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
