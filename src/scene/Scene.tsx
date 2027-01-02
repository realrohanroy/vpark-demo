import { Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { CameraControls } from '@react-three/drei';
import type { PerspectiveCamera } from 'three';
import { useShallow } from 'zustand/react/shallow';
import { LAYOUT_BY_ID, UNITS } from '../data/project';
import { useStore } from '../store';
import { fitFov } from '../ui/media';
import { LOOK, PostEffects, SkyEnvironment } from './Look';
import { AnchorTracker } from './anchors';
import { balconyEye } from './facade';
import { applyTimeOfDay } from './materials';
import { setCityTime } from './Neighbourhood';
import { PLAN_OVERLAY_ENABLED, PlanOverlay } from './PlanOverlay';
import { HIGH } from './quality';
import { Site } from './Site';
import { HAZE, SkyDome, beforeToneMapping } from './SkyDome';
import { Towers } from './Towers';

export function Scene() {
  return (
    <>
      <Lights />
      <Site />
      <Towers />
      <CameraRig />
      <AnchorTracker />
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
  useEffect(() => {
    applyTimeOfDay(time);
    setCityTime(time);
  }, [time]);
  const day = time === 'day';
  const gl = useThree((st) => st.gl);
  const invalidate = useThree((st) => st.invalidate);
  // nothing that casts a shadow moves, so the (large) shadow map is drawn only when the light changes
  const redraw = useRef(0);
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    redraw.current = 3;
    invalidate();
  }, [gl, time, invalidate]);
  useFrame(() => {
    if (redraw.current > 0) {
      redraw.current--;
      gl.shadowMap.needsUpdate = true;
      invalidate();
    }
  });
  const sun = LOOK[time].sun;
  const haze = useMemo(() => beforeToneMapping(HAZE[time], LOOK[time].exposure), [time]);
  return (
    <>
      <SkyEnvironment time={time} />
      <PostEffects time={time} />
      <SkyDome time={time} sun={sun} exposure={LOOK[time].exposure} />
      {/* the sky environment adds soft fill light of its own, so the hemisphere light stays low */}
      <hemisphereLight args={[day ? '#e3edff' : '#8a9ac4', day ? '#b8a68b' : '#40392f', day ? 0.6 : 0.85]} />
      <directionalLight
        position={sun}
        intensity={day ? 2.6 : 0.6}
        color={day ? '#fff1db' : '#ff9d63'}
        castShadow
        shadow-mapSize={HIGH ? [4096, 4096] : [2048, 2048]}
        shadow-camera-left={-230}
        shadow-camera-right={230}
        shadow-camera-top={230}
        shadow-camera-bottom={-230}
        shadow-camera-near={1}
        shadow-camera-far={700}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
      />
      <fog attach="fog" args={[haze, 260, 1700]} />
    </>
  );
}

/** From the road side, like the builder's aerial renders: all three blocks and the garden between them. */
const OVERVIEW = { eye: [-62, 86, 230], target: [-3, 27, 0] } as const;

/** Flies the camera to whatever the buyer selects. */
function CameraRig() {
  const ref = useRef<CameraControls>(null);
  const { tower, unitIdx, view } = useStore(useShallow((s) => ({ tower: s.filters.tower, unitIdx: s.unitIdx, view: s.view })));
  const markInteracted = useStore((s) => s.markInteracted);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);
  const portrait = size.width < size.height;
  const square = size.width < size.height * 1.5;

  // wider lens on the balcony so the railing and more of the view fit in; wider again on portrait screens
  useEffect(() => {
    const balcony = view === 'balcony';
    camera.fov = fitFov(balcony ? 62 : 38, size.width / size.height, balcony ? 95 : 72);
    camera.updateProjectionMatrix();
  }, [view, camera, size.width, size.height]);

  useFreeAreaCentering();

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    if (view === 'balcony' && unitIdx !== null) {
      // stand just outside the flat's facade at eye level, looking out
      const e = balconyEye(UNITS[unitIdx]);
      c.setLookAt(e.x, e.y, e.z, e.x + e.n[0] * 0.5, e.y - 0.065, e.z + e.n[1] * 0.5, true);
      return;
    }
    if (unitIdx !== null) {
      const u = UNITS[unitIdx];
      const l = LAYOUT_BY_ID[u.tower];
      // look at the flat from outside its own facade, a little to the side, far enough to see where it sits
      const dx = u.nx * 0.85 + l.right.x * 0.4;
      const dz = u.nz * 0.85 + l.right.z * 0.4;
      c.setLookAt(u.wx + dx * 105, u.wy * 0.75 + 26, u.wz + dz * 105, u.wx, u.wy * 0.72 + 9, u.wz, true);
      return;
    }
    if (tower !== 'all') {
      const l = LAYOUT_BY_ID[tower];
      const dx = l.front.x + l.right.x * 0.5;
      const dz = l.front.z + l.right.z * 0.5;
      c.setLookAt(l.center.x + dx * 125, 62, l.center.z + dz * 125, l.center.x, 35, l.center.z, true);
      return;
    }
    // stand further back on narrower screens, so all three blocks fit side by side
    const back = portrait ? 1.02 : square ? 1.1 : 1;
    const [ex, ey, ez] = OVERVIEW.eye;
    const [tx, ty, tz] = OVERVIEW.target;
    c.setLookAt(tx + (ex - tx) * back, ty + (ey - ty) * back, tz + (ez - tz) * back, tx, ty, tz, true);
  }, [tower, unitIdx, view, portrait, square]);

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
 * Panels cover part of the screen, so the middle of the picture moves to the middle of the space they leave
 * free. Panels say which edge they cover with data-cover="top | bottom | left | right". Done with a view offset,
 * so the camera moves and clicks on flats stay exact.
 */
function useFreeAreaCentering() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const invalidate = useThree((s) => s.invalidate);
  const shift = useRef({ tx: 0, ty: 0, x: 0, y: 0, w: 0, h: 0 });

  const settled = () => {
    const s = shift.current;
    return Math.abs(s.tx - s.x) < 0.5 && Math.abs(s.ty - s.y) < 0.5;
  };

  useEffect(() => {
    const measure = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      let [top, bottom, left, right] = [0, h, 0, w];
      for (const el of document.querySelectorAll<HTMLElement>('[data-cover]')) {
        const r = el.getBoundingClientRect();
        if (r.height === 0) continue;
        // a side panel that spans the screen (phones) is really a bottom sheet
        const edge = r.width > w * 0.8 && el.dataset.cover !== 'top' ? 'bottom' : el.dataset.cover;
        if (edge === 'top') top = Math.max(top, r.bottom);
        if (edge === 'bottom') bottom = Math.min(bottom, r.top);
        if (edge === 'left') left = Math.max(left, r.right);
        if (edge === 'right') right = Math.min(right, r.left);
      }
      shift.current.tx = right > left ? w / 2 - (left + right) / 2 : 0;
      shift.current.ty = bottom > top ? h / 2 - (top + bottom) / 2 : 0;
      if (!settled()) invalidate();
    };
    measure();
    // panels open, fold and fill with content at their own pace; a cheap re-measure keeps up with all of it
    const id = window.setInterval(measure, 200);
    return () => window.clearInterval(id);
  }, [invalidate]);

  useFrame(({ size }, dt) => {
    const s = shift.current;
    const resized = s.w !== size.width || s.h !== size.height;
    if (!resized && settled()) return;
    s.w = size.width;
    s.h = size.height;
    const k = 1 - Math.exp(-dt * 7);
    s.x += (s.tx - s.x) * k;
    s.y += (s.ty - s.y) * k;
    if (Math.abs(s.tx - s.x) < 0.5) s.x = s.tx;
    if (Math.abs(s.ty - s.y) < 0.5) s.y = s.ty;
    if (s.x === 0 && s.y === 0) camera.clearViewOffset();
    else camera.setViewOffset(size.width, size.height, s.x, s.y, size.width, size.height);
    invalidate();
  });
}
