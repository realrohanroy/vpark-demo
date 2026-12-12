import { Suspense, useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { CameraControls, Sky } from '@react-three/drei';
import type { PerspectiveCamera } from 'three';
import { useShallow } from 'zustand/react/shallow';
import { LAYOUT_BY_ID, UNITS, floorY } from '../data/project';
import { useStore } from '../store';
import { PHONE_QUERY, fitFov, useMedia } from '../ui/media';
import { LOOK, PostEffects, SkyEnvironment } from './Look';
import { applyTimeOfDay } from './materials';
import { HIGH } from './quality';
import { PLAN_OVERLAY_ENABLED, PlanOverlay } from './PlanOverlay';
import { Site } from './Site';
import { balconyEye } from './facade';
import { Towers } from './Towers';

export function Scene() {
  return (
    <>
      <Lights />
      <Site />
      <Towers />
      <CameraRig />
      {PLAN_OVERLAY_ENABLED && (
        <Suspense fallback={null}>
          <PlanOverlay />
        </Suspense>
      )}
    </>
  );
}

function Lights() {
  const time = useStore((s) => s.time);
  useEffect(() => applyTimeOfDay(time), [time]);
  const day = time === 'day';
  const sun = LOOK[time].sun;
  return (
    <>
      <SkyEnvironment time={time} />
      <PostEffects time={time} />
      <Sky
        // at dusk the sky is drawn with the sun a little higher than the light, for a blue-hour gradient
        sunPosition={day ? sun : [-230, 34, 70]}
        turbidity={day ? 5 : 7}
        rayleigh={day ? 1.1 : 2.2}
        mieCoefficient={0.005}
        mieDirectionalG={0.86}
        distance={4500}
      />
      {/* the sky environment now adds soft fill light, so the hemisphere light is lower than before */}
      <hemisphereLight args={[day ? '#e3edff' : '#8a9ac4', day ? '#b8a68b' : '#40392f', day ? 0.6 : 0.85]} />
      <directionalLight
        position={sun}
        intensity={day ? 2.6 : 0.6}
        color={day ? '#fff1db' : '#ff9d63'}
        castShadow
        shadow-mapSize={HIGH ? [2048, 2048] : [1024, 1024]}
        shadow-camera-left={-180}
        shadow-camera-right={180}
        shadow-camera-top={180}
        shadow-camera-bottom={-180}
        shadow-camera-near={1}
        shadow-camera-far={700}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
      />
      <fog attach="fog" args={[day ? '#dfe4e6' : '#7d8698', day ? 320 : 240, day ? 1600 : 1300]} />
    </>
  );
}

// From the road side, like the builder's aerial renders
const OVERVIEW = { eye: [-10, 120, 250], target: [26, 22, 0] } as const; // aimed right of centre: the details panel covers the right of the screen

/** Flies the camera to whatever the buyer selects. */
function CameraRig() {
  const ref = useRef<CameraControls>(null);
  const { towerId, floor, unitIdx, view } = useStore(
    useShallow((s) => ({ towerId: s.towerId, floor: s.floor, unitIdx: s.unitIdx, view: s.view })),
  );
  const markInteracted = useStore((s) => s.markInteracted);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);
  const phone = useMedia(PHONE_QUERY);

  // wider lens on the balcony so the railing and more of the view fit in; wider again on portrait screens
  useEffect(() => {
    const balcony = view === 'balcony';
    camera.fov = fitFov(balcony ? 62 : 38, size.width / size.height, balcony ? 95 : 72);
    camera.updateProjectionMatrix();
  }, [view, camera, size.width, size.height]);

  useFreeAreaCentering(phone);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    if (view === 'balcony' && unitIdx !== null) {
      // stand just outside the flat's facade at eye level, looking out
      const e = balconyEye(UNITS[unitIdx]);
      c.setLookAt(e.x, e.y, e.z, e.x + e.n[0] * 0.5, e.y - 0.03, e.z + e.n[1] * 0.5, true);
      return;
    }
    if (unitIdx !== null) {
      const u = UNITS[unitIdx];
      const l = LAYOUT_BY_ID[u.tower];
      // look at the flat from outside its own facade, a little to the side, and on wide screens
      // shift the frame so the flat sits left of the details panel (phones have the panel below instead)
      const dx = u.nx * 0.85 + l.right.x * 0.35;
      const dz = u.nz * 0.85 + l.right.z * 0.35;
      const len = Math.hypot(dx, dz);
      const side = phone ? 0 : 13;
      const sx = (dz / len) * side;
      const sz = (-dx / len) * side;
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
  }, [towerId, floor, unitIdx, view, phone]);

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

/**
 * Phones: the panels cover the top and bottom of the screen, so the middle of the picture moves to the middle
 * of the space they leave free. Done with a view offset, so the camera moves and clicks on flats stay exact.
 */
function useFreeAreaCentering(on: boolean) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const shift = useRef({ target: 0, cur: 0, w: 0, h: 0 });

  useEffect(() => {
    shift.current.target = 0;
    if (!on) return;
    const measure = () => {
      const h = window.innerHeight;
      let top = 0;
      let bottom = h;
      for (const el of document.querySelectorAll('.brand, .controls, .navigator, .balcony-bar')) {
        const r = el.getBoundingClientRect();
        if (r.height > 0) top = Math.max(top, r.bottom);
      }
      for (const el of document.querySelectorAll('.right-col > .panel, .legend')) {
        const r = el.getBoundingClientRect();
        if (r.height > 0) bottom = Math.min(bottom, r.top);
      }
      shift.current.target = bottom > top ? h / 2 - (top + bottom) / 2 : 0;
    };
    measure();
    // panels open, fold and fill with content at their own pace; a cheap re-measure keeps up with all of it
    const id = window.setInterval(measure, 200);
    return () => window.clearInterval(id);
  }, [on]);

  useFrame(({ size }, dt) => {
    const s = shift.current;
    const resized = s.w !== size.width || s.h !== size.height;
    if (!resized && Math.abs(s.target - s.cur) < 0.5) return;
    s.w = size.width;
    s.h = size.height;
    s.cur += (s.target - s.cur) * (1 - Math.exp(-dt * 7));
    if (Math.abs(s.target - s.cur) < 0.5) s.cur = s.target;
    if (s.cur === 0) camera.clearViewOffset();
    else camera.setViewOffset(size.width, size.height, 0, s.cur, size.width, size.height);
  });
}
