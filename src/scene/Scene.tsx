import { useEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { CameraControls, Sky } from '@react-three/drei';
import type { PerspectiveCamera } from 'three';
import { useShallow } from 'zustand/react/shallow';
import { LAYOUT_BY_ID, UNITS, floorY, SLAB } from '../data/project';
import { useStore } from '../store';
import { applyTimeOfDay } from './materials';
import { Site } from './Site';
import { Towers } from './Towers';

export function Scene() {
  return (
    <>
      <Lights />
      <Site />
      <Towers />
      <CameraRig />
    </>
  );
}

function Lights() {
  const time = useStore((s) => s.time);
  useEffect(() => applyTimeOfDay(time), [time]);
  const day = time === 'day';
  const sun: [number, number, number] = day ? [140, 170, 90] : [-230, 22, 70];
  return (
    <>
      <Sky
        sunPosition={sun}
        turbidity={day ? 5 : 9}
        rayleigh={day ? 1.1 : 3.2}
        mieCoefficient={0.005}
        mieDirectionalG={0.86}
        distance={4500}
      />
      <hemisphereLight args={[day ? '#e3edff' : '#8b86b5', day ? '#b8a68b' : '#4f4038', day ? 0.95 : 0.5]} />
      <directionalLight
        position={sun}
        intensity={day ? 2.5 : 1.2}
        color={day ? '#fff3df' : '#ffa86b'}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-180}
        shadow-camera-right={180}
        shadow-camera-top={180}
        shadow-camera-bottom={-180}
        shadow-camera-near={1}
        shadow-camera-far={700}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
      />
      <fog attach="fog" args={[day ? '#e2e6e6' : '#a88f96', 380, 1500]} />
    </>
  );
}

const OVERVIEW = { eye: [150, 115, 205], target: [-6, 22, 4] } as const;

/** Flies the camera to whatever the buyer selects. */
function CameraRig() {
  const ref = useRef<CameraControls>(null);
  const { towerId, floor, unitIdx, view } = useStore(
    useShallow((s) => ({ towerId: s.towerId, floor: s.floor, unitIdx: s.unitIdx, view: s.view })),
  );
  const markInteracted = useStore((s) => s.markInteracted);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;

  // wider lens on the balcony so the railing and more of the view fit in
  useEffect(() => {
    camera.fov = view === 'balcony' ? 62 : 38;
    camera.updateProjectionMatrix();
  }, [view, camera]);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    if (view === 'balcony' && unitIdx !== null) {
      // stand just outside the flat's facade at eye level, looking out
      const u = UNITS[unitIdx];
      const out = u.d / 2 + 1.3;
      const ex = u.wx + u.nx * out;
      const ez = u.wz + u.nz * out;
      const ey = floorY(u.floor) + SLAB + 1.6;
      c.setLookAt(ex, ey, ez, ex + u.nx * 0.5, ey - 0.03, ez + u.nz * 0.5, true);
      return;
    }
    if (unitIdx !== null) {
      const u = UNITS[unitIdx];
      const l = LAYOUT_BY_ID[u.tower];
      // look at the flat from outside its own facade, a little to the side,
      // and shift the frame so the flat sits left of the details panel
      const dx = u.nx * 0.85 + l.right.x * 0.35;
      const dz = u.nz * 0.85 + l.right.z * 0.35;
      const len = Math.hypot(dx, dz);
      const sx = (dz / len) * 13;
      const sz = (-dx / len) * 13;
      c.setLookAt(u.wx + dx * 68 + sx, u.wy + 12, u.wz + dz * 68 + sz, u.wx + sx, u.wy, u.wz + sz, true);
      return;
    }
    if (towerId) {
      const l = LAYOUT_BY_ID[towerId];
      const dx = l.front.x + l.right.x * 0.55;
      const dz = l.front.z + l.right.z * 0.55;
      if (floor !== null) {
        const y = floorY(floor);
        c.setLookAt(l.center.x + dx * 95, y + 24, l.center.z + dz * 95, l.center.x, y, l.center.z, true);
      } else {
        c.setLookAt(l.center.x + dx * 150, 70, l.center.z + dz * 150, l.center.x, 34, l.center.z, true);
      }
      return;
    }
    c.setLookAt(...OVERVIEW.eye, ...OVERVIEW.target, true);
  }, [towerId, floor, unitIdx, view]);

  const balcony = view === 'balcony';
  return (
    <CameraControls
      ref={ref}
      makeDefault
      smoothTime={0.55}
      minDistance={balcony ? 0.1 : 12}
      maxDistance={balcony ? 1 : 520}
      maxPolarAngle={balcony ? Math.PI * 0.72 : Math.PI * 0.47}
      dollySpeed={balcony ? 0 : 1}
      truckSpeed={balcony ? 0 : 1}
      azimuthRotateSpeed={balcony ? -0.35 : 1}
      polarRotateSpeed={balcony ? -0.35 : 1}
      onStart={markInteracted}
    />
  );
}
