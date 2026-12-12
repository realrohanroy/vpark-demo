/**
 * The building, modelled from the traced plans (src/data/site.ts): three joined blocks on a stilt + club
 * podium. Every flat is its own traced outline, repeated on each floor it exists on, and stays clickable.
 */
import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Edges } from '@react-three/drei';
import {
  BufferGeometry,
  Color,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useShallow } from 'zustand/react/shallow';
import {
  CORE_OVERRUN,
  FLOORS,
  FLOOR_HEIGHT,
  LAYOUTS,
  PODIUM_HEIGHT,
  SLAB,
  STATUS_COLOR,
  STILT_HEIGHT,
  TOWER_TOP,
  UNITS,
  UNIT_HEIGHT,
  centroid,
  floorY,
  type Status,
  type TowerLayout,
  type Unit,
} from '../data/project';
import { CORES, MASSES, type TracedFlat } from '../data/site';
import { useStore } from '../store';
import { balconyLevels, facadeJoints, facadeOf } from './facade';
import {
  clubMaterial,
  coreMaterial,
  facadeMaterials,
  handrailMaterial,
  jointMaterial,
  planterMaterial,
  plantMaterial,
  railGlassMaterial,
  slabMaterial,
  soffitMaterial,
  spineMaterial,
  statusMaterials,
  stiltMaterial,
  unitBox,
} from './materials';
import { facadePrism, prismGeometry, scalePoly } from './prism';

const noRaycast = () => null;
const DIM = new Color('#dcd8d1');
const WHITE = new Color('#ffffff');
const STATUS = Object.fromEntries(Object.entries(STATUS_COLOR).map(([k, v]) => [k, new Color(v)])) as Record<Status, Color>;

/** Seeded 0–1 hash, so every screen shows the same homes lit at dusk. */
function hash(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function Towers() {
  return (
    <>
      {LAYOUTS.map((l) => (
        <Block key={l.def.id} layout={l} />
      ))}
      <Shell />
      <Joints />
      <Balconies />
      <SelectedUnit />
    </>
  );
}

/** One block: an instanced mesh per traced flat, one instance per floor. */
function Block({ layout }: { layout: TowerLayout }) {
  const s = useStore(
    useShallow((st) => ({
      showStatus: st.availability || st.towerId !== null,
      towerId: st.towerId,
      floor: st.floor,
      hovered: st.hovered,
      filters: st.filters,
      statuses: st.statuses,
    })),
  );
  return (
    <group>
      {layout.slots.map((slot) => (
        <FlatStack key={slot.slot} layout={layout} slot={slot} view={s} />
      ))}
      {s.towerId === layout.def.id && s.floor !== null && <FloorBand layout={layout} floor={s.floor} />}
    </group>
  );
}

interface ViewState {
  showStatus: boolean;
  towerId: string | null;
  floor: number | null;
  hovered: number | null;
  filters: { type: string; onlyAvailable: boolean };
  statuses: Record<string, Status>;
}

function FlatStack({ layout, slot, view }: { layout: TowerLayout; slot: TracedFlat; view: ViewState }) {
  const ref = useRef<InstancedMesh>(null!);
  const units = useMemo(() => layout.units.filter((u) => u.slotNo === slot.slot), [layout, slot]);
  const geometry = useMemo(() => {
    const f = facadeOf(slot);
    const g = facadePrism(f.outline, f.kinds, UNIT_HEIGHT);
    // dusk: about a third of the homes dark, the rest lit to varying degrees
    const lit = units.map((u) => {
      const r = hash(u.idx);
      return r < 0.32 ? 0.04 : 0.45 + 0.55 * hash(u.idx + 0.5);
    });
    g.setAttribute('instanceLit', new InstancedBufferAttribute(new Float32Array(lit), 1));
    return g;
  }, [slot, units]);
  const setHovered = useStore((st) => st.setHovered);
  const selectUnit = useStore((st) => st.selectUnit);

  useLayoutEffect(() => {
    const m = new Matrix4();
    units.forEach((u, i) => {
      m.makeTranslation(0, floorY(u.floor) + SLAB, 0);
      ref.current.setMatrixAt(i, m);
    });
    ref.current.instanceMatrix.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [units]);

  useLayoutEffect(() => {
    const c = new Color();
    units.forEach((u, i) => {
      const status = view.statuses[u.id];
      if (view.showStatus) c.copy(STATUS[status]);
      else c.setScalar(0.93 + ((u.slotNo * 7 + u.floor * 3) % 5) * 0.017); // slight facade variation
      const matches =
        (view.filters.type === 'all' || u.type === view.filters.type) && (!view.filters.onlyAvailable || status === 'available');
      if ((view.towerId && u.tower !== view.towerId) || (view.showStatus && !matches)) c.lerp(DIM, 0.82);
      else if (view.floor !== null && view.towerId === u.tower && u.floor !== view.floor) c.lerp(DIM, 0.6);
      if (view.hovered === u.idx) c.lerp(WHITE, 0.45);
      ref.current.setColorAt(i, c);
    });
    ref.current.instanceColor!.needsUpdate = true;
  }, [units, view]);

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const u = units[e.instanceId!];
    if (u && useStore.getState().hovered !== u.idx) setHovered(u.idx);
    document.body.style.cursor = 'pointer';
  };
  const onOut = () => {
    setHovered(null);
    document.body.style.cursor = '';
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return; // it was a drag, not a click
    e.stopPropagation();
    const u = units[e.instanceId!];
    if (u) selectUnit(u.idx);
  };

  return (
    <instancedMesh
      ref={ref}
      args={[geometry, undefined, units.length]}
      material={view.showStatus ? statusMaterials : facadeMaterials}
      castShadow
      receiveShadow
      onPointerMove={onMove}
      onPointerOut={onOut}
      onClick={onClick}
    />
  );
}

/** Everything that isn't a flat: slabs, corridors and lobbies, lift and stair cores, stilt and club podium. */
function Shell() {
  const geo = useMemo(() => {
    const merge = (list: BufferGeometry[]) => mergeGeometries(list, false)!;
    return {
      slab: merge(MASSES.slab.map((p) => prismGeometry(p, SLAB))),
      roof: merge(MASSES.slab18.map((p) => prismGeometry(p, 0.7))),
      commons: merge(MASSES.commons.map((p) => prismGeometry(p, FLOOR_HEIGHT - SLAB))),
      commons18: merge(MASSES.commons18.map((p) => prismGeometry(p, FLOOR_HEIGHT - SLAB))),
      cores: merge(
        CORES.filter((c) => c.kind !== 'lobby').map((c) => prismGeometry(c.quad, TOWER_TOP + CORE_OVERRUN - PODIUM_HEIGHT)),
      ),
      stilt: merge(MASSES.stilt.map((p) => prismGeometry(p, STILT_HEIGHT))),
      club: merge(MASSES.slab.map((p) => prismGeometry(p, PODIUM_HEIGHT - STILT_HEIGHT))),
    };
  }, []);

  const slabs = useRef<InstancedMesh>(null!);
  const commons = useRef<InstancedMesh>(null!);
  useLayoutEffect(() => {
    const m = new Matrix4();
    for (let f = 1; f <= FLOORS; f++) {
      m.makeTranslation(0, floorY(f), 0);
      slabs.current.setMatrixAt(f - 1, m);
    }
    for (let f = 1; f < FLOORS; f++) {
      m.makeTranslation(0, floorY(f) + SLAB, 0);
      commons.current.setMatrixAt(f - 1, m);
    }
    for (const r of [slabs, commons]) {
      r.current.instanceMatrix.needsUpdate = true;
      r.current.computeBoundingSphere();
    }
  }, []);

  return (
    <group>
      <instancedMesh ref={slabs} args={[geo.slab, slabMaterial, FLOORS]} castShadow receiveShadow raycast={noRaycast} />
      <instancedMesh ref={commons} args={[geo.commons, spineMaterial, FLOORS - 1]} receiveShadow raycast={noRaycast} />
      <mesh geometry={geo.commons18} material={spineMaterial} position={[0, floorY(FLOORS) + SLAB, 0]} receiveShadow raycast={noRaycast} />
      <mesh geometry={geo.roof} material={slabMaterial} position={[0, TOWER_TOP, 0]} castShadow receiveShadow raycast={noRaycast} />
      <mesh geometry={geo.cores} material={coreMaterial} position={[0, PODIUM_HEIGHT, 0]} castShadow receiveShadow raycast={noRaycast} />
      <mesh geometry={geo.stilt} material={stiltMaterial} receiveShadow raycast={noRaycast} />
      <mesh geometry={geo.club} material={clubMaterial} position={[0, STILT_HEIGHT, 0]} castShadow receiveShadow raycast={noRaycast} />
    </group>
  );
}

/** Glowing band around the selected floor of the selected block. */
function FloorBand({ layout, floor }: { layout: TowerLayout; floor: number }) {
  const geometry = useMemo(() => {
    const slots = layout.byFloor[floor].map((u) => u.slot);
    return mergeGeometries(
      slots.map((sl) => prismGeometry(scalePoly(sl.shape, 1.04, centroid(sl.shape)), UNIT_HEIGHT + 0.9)),
      false,
    )!;
  }, [layout, floor]);
  return (
    <mesh geometry={geometry} position={[0, floorY(floor) + SLAB - 0.45, 0]} raycast={noRaycast}>
      <meshBasicMaterial color="#ffcf70" transparent opacity={0.16} depthWrite={false} />
    </mesh>
  );
}

/** Pulsing highlight on the chosen flat. */
function SelectedUnit() {
  const { unitIdx, view } = useStore(useShallow((s) => ({ unitIdx: s.unitIdx, view: s.view })));
  const ref = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    if (ref.current) (ref.current.material as MeshBasicMaterial).opacity = 0.32 + 0.16 * Math.sin(clock.elapsedTime * 4);
  });
  const u = unitIdx !== null ? UNITS[unitIdx] : null;
  const geometry = useMemo(
    () => (u ? prismGeometry(scalePoly(u.slot.shape, 1.05, centroid(u.slot.shape)), UNIT_HEIGHT + 0.5) : null),
    [u],
  );
  if (!u || !geometry) return null;
  if (view === 'balcony') return null; // the balcony itself is modelled (see Balconies)
  return (
    <mesh ref={ref} geometry={geometry} position={[0, floorY(u.floor) + SLAB - 0.25, 0]} raycast={noRaycast}>
      <meshBasicMaterial color="#ffd27a" transparent opacity={0.4} depthWrite={false} />
      <Edges color="#b8730a" threshold={30} />
    </mesh>
  );
}

/** Charcoal vertical joints between neighbouring flats, from the podium to the parapet. */
function Joints() {
  const ref = useRef<InstancedMesh>(null!);
  const joints = useMemo(() => facadeJoints(), []);
  useLayoutEffect(() => {
    const m = new Matrix4();
    const q = new Quaternion();
    joints.forEach((j, i) => {
      const top = floorY(j.topFloor) + FLOOR_HEIGHT + 0.7;
      const h = top - PODIUM_HEIGHT;
      q.setFromAxisAngle(UP, Math.atan2(j.n[0], j.n[1]));
      m.compose(new Vector3(j.p[0] + j.n[0] * 0.05, PODIUM_HEIGHT + h / 2, j.p[1] + j.n[1] * 0.05), q, new Vector3(0.4, h, 0.45));
      ref.current.setMatrixAt(i, m);
    });
    ref.current.instanceMatrix.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [joints]);
  return <instancedMesh ref={ref} args={[unitBox, jointMaterial, joints.length]} castShadow receiveShadow raycast={noRaycast} />;
}

const UP = new Vector3(0, 1, 0);
const plantGeometry = new IcosahedronGeometry(1, 1);

/** Every flat's balcony: timber ceiling, glass rail with a bronze handrail, and planters on about half of them. */
function Balconies() {
  const refs = {
    soffit: useRef<InstancedMesh>(null!),
    glass: useRef<InstancedMesh>(null!),
    rail: useRef<InstancedMesh>(null!),
    planter: useRef<InstancedMesh>(null!),
    plant: useRef<InstancedMesh>(null!),
  };
  const withPlants = useMemo(() => UNITS.filter((u) => hash(u.idx + 0.25) < 0.55), []);

  useLayoutEffect(() => {
    const m = new Matrix4();
    const q = new Quaternion();
    const put = (mesh: InstancedMesh, i: number, u: Unit, lx: number, y: number, lz: number, sx: number, sy: number, sz: number) => {
      const b = facadeOf(u.slot).balcony;
      q.setFromAxisAngle(UP, Math.atan2(b.n[0], b.n[1]));
      const x = b.centre[0] + b.along[0] * lx + b.n[0] * lz;
      const z = b.centre[1] + b.along[1] * lx + b.n[1] * lz;
      m.compose(new Vector3(x, y, z), q, new Vector3(sx, sy, sz));
      mesh.setMatrixAt(i, m);
    };
    UNITS.forEach((u, i) => {
      const b = facadeOf(u.slot).balcony;
      const lv = balconyLevels(u);
      put(refs.soffit.current, i, u, 0, lv.ceiling - 0.03, -b.depth / 2, b.span, 0.06, b.depth);
      put(refs.glass.current, i, u, 0, lv.floor + 0.53, -0.08, b.span - 0.08, 1.0, 0.02);
      put(refs.rail.current, i, u, 0, lv.floor + 1.06, -0.08, b.span, 0.045, 0.07);
    });
    withPlants.forEach((u, i) => {
      const b = facadeOf(u.slot).balcony;
      const lv = balconyLevels(u);
      const side = hash(u.idx + 0.75) < 0.5 ? -1 : 1;
      const lx = side * (b.span / 2 - 0.65);
      put(refs.planter.current, i, u, lx, lv.floor + 0.22, -0.4, 1.1, 0.44, 0.42);
      const s = 0.8 + hash(u.idx + 0.9) * 0.4;
      put(refs.plant.current, i, u, lx, lv.floor + 0.62, -0.4, 0.6 * s, 0.45 * s, 0.3 * s);
    });
    for (const r of Object.values(refs)) {
      r.current.instanceMatrix.needsUpdate = true;
      r.current.computeBoundingSphere();
    }
  }, [withPlants]);

  return (
    <group>
      <instancedMesh ref={refs.soffit} args={[unitBox, soffitMaterial, UNITS.length]} receiveShadow raycast={noRaycast} />
      <instancedMesh ref={refs.glass} args={[unitBox, railGlassMaterial, UNITS.length]} raycast={noRaycast} />
      <instancedMesh ref={refs.rail} args={[unitBox, handrailMaterial, UNITS.length]} castShadow raycast={noRaycast} />
      <instancedMesh ref={refs.planter} args={[unitBox, planterMaterial, withPlants.length]} castShadow raycast={noRaycast} />
      <instancedMesh ref={refs.plant} args={[plantGeometry, plantMaterial, withPlants.length]} castShadow raycast={noRaycast} />
    </group>
  );
}
