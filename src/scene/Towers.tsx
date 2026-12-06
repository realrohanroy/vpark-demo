import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Edges } from '@react-three/drei';
import { Color, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import { useShallow } from 'zustand/react/shallow';
import {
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
  floorY,
  type Status,
  type TowerLayout,
} from '../data/project';
import { useStore } from '../store';
import {
  clubMaterial,
  coreMaterial,
  facadeMaterial,
  slabMaterial,
  spineMaterial,
  statusMaterial,
  stiltMaterial,
  unitBox,
} from './materials';

const noRaycast = () => null;
const DIM = new Color('#dcd8d1');
const WHITE = new Color('#ffffff');
const STATUS = Object.fromEntries(Object.entries(STATUS_COLOR).map(([k, v]) => [k, new Color(v)])) as Record<Status, Color>;

export function Towers() {
  return (
    <>
      {LAYOUTS.map((l) => (
        <Tower key={l.def.id} layout={l} />
      ))}
      <SelectedUnit />
    </>
  );
}

function Tower({ layout }: { layout: TowerLayout }) {
  const { def, units, bounds, slots } = layout;
  const unitsRef = useRef<InstancedMesh>(null!);
  const slabsRef = useRef<InstancedMesh>(null!);

  const s = useStore(
    useShallow((st) => ({
      showStatus: st.availability || st.towerId !== null,
      towerId: st.towerId,
      floor: st.floor,
      hovered: st.hovered,
      filters: st.filters,
      statuses: st.statuses,
      salesMode: st.salesMode,
    })),
  );
  const setHovered = useStore((st) => st.setHovered);
  const selectUnit = useStore((st) => st.selectUnit);

  const cx = (bounds.minX + bounds.maxX) / 2;
  const cz = (bounds.minZ + bounds.maxZ) / 2;
  const bw = bounds.maxX - bounds.minX;
  const bd = bounds.maxZ - bounds.minZ;

  // Place every flat once.
  useLayoutEffect(() => {
    const m = new Matrix4();
    const q = new Quaternion();
    units.forEach((u, i) => {
      m.compose(new Vector3(u.lx, u.ly, u.lz), q, new Vector3(u.w - 0.22, UNIT_HEIGHT, u.d));
      unitsRef.current.setMatrixAt(i, m);
    });
    unitsRef.current.instanceMatrix.needsUpdate = true;
    unitsRef.current.computeBoundingSphere();

    for (let f = 1; f <= FLOORS + 1; f++) {
      const roof = f === FLOORS + 1;
      const h = roof ? 0.7 : SLAB;
      m.compose(new Vector3(cx, floorY(f) + h / 2, cz), q, new Vector3(bw + 1.2, h, bd + 1.6));
      slabsRef.current.setMatrixAt(f - 1, m);
    }
    slabsRef.current.instanceMatrix.needsUpdate = true;
    slabsRef.current.computeBoundingSphere();
  }, [units, cx, cz, bw, bd]);

  // Colour every flat for the current mode, selection and filters.
  useLayoutEffect(() => {
    const c = new Color();
    units.forEach((u, i) => {
      const status = s.statuses[u.id];
      if (s.showStatus) c.copy(STATUS[status]);
      else c.setScalar(0.93 + ((u.slotNo * 7 + u.floor * 3) % 5) * 0.017); // slight facade variation
      const matches =
        (s.filters.type === 'all' || u.type === s.filters.type) && (!s.filters.onlyAvailable || status === 'available');
      if ((s.towerId && u.tower !== s.towerId) || (s.showStatus && !matches)) c.lerp(DIM, 0.82);
      else if (s.floor !== null && s.towerId === u.tower && u.floor !== s.floor) c.lerp(DIM, 0.6);
      if (s.hovered === u.idx) c.lerp(WHITE, 0.45);
      unitsRef.current.setColorAt(i, c);
    });
    unitsRef.current.instanceColor!.needsUpdate = true;
  }, [units, s]);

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

  const towerHeight = FLOORS * FLOOR_HEIGHT;
  const spineLength = bw - 2;

  return (
    <group position={[def.x, 0, def.z]} rotation={[0, def.rotation, 0]}>
      {/* flats */}
      <instancedMesh
        ref={unitsRef}
        args={[unitBox, undefined, units.length]}
        material={s.showStatus ? statusMaterial : facadeMaterial}
        castShadow
        receiveShadow
        onPointerMove={onMove}
        onPointerOut={onOut}
        onClick={onClick}
      />
      {/* floor slabs with balcony overhang + roof */}
      <instancedMesh ref={slabsRef} args={[unitBox, slabMaterial, FLOORS + 1]} castShadow receiveShadow raycast={noRaycast} />
      {/* corridor spine */}
      <mesh
        geometry={unitBox}
        material={spineMaterial}
        position={[cx, PODIUM_HEIGHT + towerHeight / 2, 0]}
        scale={[spineLength, towerHeight, 2.6]}
        raycast={noRaycast}
      />
      {/* lift and stair cores rising above the roof */}
      {slots
        .filter((sl) => sl.kind === 'core')
        .map((sl, i) => (
          <mesh
            key={i}
            geometry={unitBox}
            material={coreMaterial}
            position={[sl.x, (PODIUM_HEIGHT + TOWER_TOP + 3.6) / 2, sl.z]}
            scale={[sl.w, TOWER_TOP + 3.6 - PODIUM_HEIGHT, sl.d]}
            castShadow
            receiveShadow
            raycast={noRaycast}
          />
        ))}
      {/* stilt parking (recessed) + ground-floor club */}
      <mesh
        geometry={unitBox}
        material={stiltMaterial}
        position={[cx, STILT_HEIGHT / 2, cz]}
        scale={[bw + 2, STILT_HEIGHT, bd]}
        receiveShadow
        raycast={noRaycast}
      />
      <mesh
        geometry={unitBox}
        material={clubMaterial}
        position={[cx, (STILT_HEIGHT + PODIUM_HEIGHT) / 2, cz]}
        scale={[bw + 6, PODIUM_HEIGHT - STILT_HEIGHT, bd + 5]}
        castShadow
        receiveShadow
        raycast={noRaycast}
      />
      {s.towerId === def.id && s.floor !== null && (
        <FloorBand cx={cx} cz={cz} bw={bw} bd={bd} floor={s.floor} />
      )}
    </group>
  );
}

/** Glowing band around the selected floor. */
function FloorBand({ cx, cz, bw, bd, floor }: { cx: number; cz: number; bw: number; bd: number; floor: number }) {
  return (
    <mesh position={[cx, floorY(floor) + SLAB + UNIT_HEIGHT / 2, cz]} raycast={noRaycast}>
      <boxGeometry args={[bw + 2.4, UNIT_HEIGHT + 0.9, bd + 2.8]} />
      <meshBasicMaterial color="#ffcf70" transparent opacity={0.13} depthWrite={false} />
      <Edges color="#d99a1e" />
    </mesh>
  );
}

/** Balcony floor, glass balustrade and handrail in front of the viewer in balcony view. */
function BalconyRail({ unitIdx }: { unitIdx: number }) {
  const u = UNITS[unitIdx];
  const out = u.d / 2 + 2.3; // 1 m in front of the eye position
  const inward = u.side === 'N' ? 1 : -1; // towards the flat, in the tower's local Z
  return (
    <group
      position={[u.wx + u.nx * out, floorY(u.floor) + SLAB, u.wz + u.nz * out]}
      rotation={[0, u.rotation, 0]}
    >
      <mesh position={[0, -0.12, inward * 1.3]} raycast={noRaycast} receiveShadow>
        <boxGeometry args={[u.w, 0.24, 2.8]} />
        <meshStandardMaterial color="#d8d0c4" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.55, 0]} raycast={noRaycast}>
        <boxGeometry args={[u.w, 1.1, 0.03]} />
        <meshStandardMaterial color="#bcd7e4" transparent opacity={0.28} roughness={0.05} metalness={0.2} depthWrite={false} />
      </mesh>
      <mesh position={[0, 1.12, 0]} raycast={noRaycast}>
        <boxGeometry args={[u.w, 0.035, 0.05]} />
        <meshStandardMaterial color="#a3a8ae" roughness={0.35} metalness={0.15} />
      </mesh>
      {[-u.w / 2 + 0.05, u.w / 2 - 0.05].map((x) => (
        <mesh key={x} position={[x, 0.56, 0]} raycast={noRaycast}>
          <boxGeometry args={[0.04, 1.12, 0.04]} />
          <meshStandardMaterial color="#a3a8ae" roughness={0.35} metalness={0.15} />
        </mesh>
      ))}
    </group>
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
  const args = useMemo(() => (u ? ([u.w + 0.5, UNIT_HEIGHT + 0.5, u.d + 0.5] as [number, number, number]) : null), [u]);
  if (!u || !args) return null;
  if (view === 'balcony') return <BalconyRail unitIdx={u.idx} />;
  return (
    <mesh ref={ref} position={[u.wx, u.wy, u.wz]} rotation={[0, u.rotation, 0]} raycast={noRaycast}>
      <boxGeometry args={args} />
      <meshBasicMaterial color="#ffd27a" transparent opacity={0.4} depthWrite={false} />
      <Edges color="#b8730a" />
    </mesh>
  );
}
