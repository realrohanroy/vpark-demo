/**
 * Developer overlay: lays the builder's plan images into the 3D scene at their traced position, with the
 * traced outlines (floor plate, flats, cores, site features) drawn on top. Use it to check the tracing in
 * tools/plans/trace_plans.py and, later, to model against.
 *
 * Off unless the URL has `?plans`. Then press P to step through the plans, O to show or hide the outlines.
 */
import { useEffect, useMemo } from 'react';
import { useLoader } from '@react-three/fiber';
import { BufferGeometry, DoubleSide, Float32BufferAttribute, SRGBColorSpace, TextureLoader } from 'three';
import { create } from 'zustand';
import { STILT_HEIGHT, TOWER_TOP, floorY } from '../data/project';
import { CORES, FOOTPRINTS, PLAN_IMAGES, SITE, TRACED_FLATS, planToWorld, type PlanImage, type SiteFeatureId, type Vec2 } from '../data/site';

export const PLAN_OVERLAY_ENABLED = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('plans');

const ORDER = ['stilt', 'ground', 'typical', 'top18', 'terrace'] as const;
const OVERLAY_FLOOR = 1; // typical plan shown at the 1st floor; the outlines of every traced flat sit there too

interface OverlayState {
  step: number; // index into ORDER, or ORDER.length = images off
  outlines: boolean;
  next: () => void;
  toggleOutlines: () => void;
}

export const useOverlay = create<OverlayState>((set) => ({
  step: 0,
  outlines: true,
  next: () => set((s) => ({ step: (s.step + 1) % (ORDER.length + 1) })),
  toggleOutlines: () => set((s) => ({ outlines: !s.outlines })),
}));

const lift = 0.12; // keep the overlay just above the surface it lies on

function levelY(img: PlanImage) {
  switch (img.level) {
    case 'road':
      return 0;
    case 'club':
      return STILT_HEIGHT;
    case 'floor':
      return floorY(OVERLAY_FLOOR);
    case 'top':
      return floorY(18);
    case 'roof':
      return TOWER_TOP;
  }
}

export function PlanOverlay() {
  const { step, outlines, next, toggleOutlines } = useOverlay();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'p' || e.key === 'P') next();
      if (e.key === 'o' || e.key === 'O') toggleOutlines();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, toggleOutlines]);

  const img = step < ORDER.length ? PLAN_IMAGES.find((p) => p.id === ORDER[step])! : null;
  return (
    <group renderOrder={10}>
      {img && <PlanPlane img={img} />}
      {outlines && <Outlines />}
    </group>
  );
}

function PlanPlane({ img }: { img: PlanImage }) {
  const tex = useLoader(TextureLoader, img.url);
  tex.colorSpace = SRGBColorSpace;
  const y = levelY(img) + lift;
  const geo = useMemo(() => {
    const [w, h] = img.size;
    const corners = [planToWorld(img, 0, 0), planToWorld(img, w, 0), planToWorld(img, w, h), planToWorld(img, 0, h)];
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(corners.flatMap(([x, z]) => [x, y, z]), 3));
    g.setAttribute('uv', new Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
    g.setIndex([0, 2, 1, 0, 3, 2]);
    return g;
  }, [img, y]);
  return (
    <mesh geometry={geo} renderOrder={10} raycast={() => null}>
      <meshBasicMaterial map={tex} transparent opacity={0.82} side={DoubleSide} depthTest={false} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

const STILT_FEATURES: SiteFeatureId[] = [
  'roadEdge', 'boundary', 'jdaPlot', 'entryGate', 'exitGate', 'gatehouse1', 'gatehouse2', 'gatehouse3', 'pool',
  'frontGarden', 'featureGarden', 'rampWest', 'rampEast', 'multipurposeHall', 'shops',
];
const ROOF_FEATURES: SiteFeatureId[] = ['tennisCourt', 'pickleballCourt', 'court10', 'cRoofGarden'];

/** Builds line segments for closed (or open) polylines at height y. */
function segments(polys: readonly (readonly Vec2[])[], y: number, closed = true) {
  const out: number[] = [];
  for (const p of polys) {
    const n = closed ? p.length : p.length - 1;
    for (let i = 0; i < n; i++) {
      const a = p[i];
      const b = p[(i + 1) % p.length];
      out.push(a[0], y, a[1], b[0], y, b[1]);
    }
  }
  return out;
}

function circle(c: Vec2, rim: Vec2, n = 48): Vec2[] {
  const r = Math.hypot(rim[0] - c[0], rim[1] - c[1]);
  return Array.from({ length: n }, (_, i) => [c[0] + r * Math.cos((i / n) * Math.PI * 2), c[1] + r * Math.sin((i / n) * Math.PI * 2)] as Vec2);
}

function Outlines() {
  const layers = useMemo(() => {
    const floor = floorY(OVERLAY_FLOOR) + lift;
    const open = (id: SiteFeatureId) => id === 'roadEdge' || id === 'entryGate' || id === 'exitGate';
    return [
      { color: '#ff2d55', pos: segments(FOOTPRINTS.typical, floor) },
      { color: '#ff2d55', pos: segments(FOOTPRINTS.top18, floorY(18) + lift) },
      { color: '#ff9500', pos: segments(TRACED_FLATS.filter((f) => f.type === '1RK').map((f) => f.quad), floor + 0.05) },
      { color: '#0a84ff', pos: segments(TRACED_FLATS.filter((f) => f.type === '2BHK').map((f) => f.quad), floor + 0.05) },
      { color: '#30d158', pos: segments(CORES.map((c) => c.quad), floor + 0.1) },
      {
        color: '#bf5af2',
        pos: [
          ...segments(STILT_FEATURES.filter((id) => !open(id)).map((id) => SITE[id]), lift),
          ...segments(STILT_FEATURES.filter(open).map((id) => SITE[id]), lift, false),
          ...segments([circle(SITE.dropOff[0], SITE.dropOff[1])], lift),
          ...segments([SITE.courtyardLawn], STILT_HEIGHT + lift),
          ...segments(ROOF_FEATURES.map((id) => SITE[id]), TOWER_TOP + lift),
          ...segments([SITE.cSitOutTerrace], floorY(18) + lift),
        ],
      },
    ];
  }, []);
  return (
    <>
      {layers.map((l, i) => (
        <lineSegments key={i} renderOrder={11} raycast={() => null}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[new Float32Array(l.pos), 3]} />
          </bufferGeometry>
          <lineBasicMaterial color={l.color} depthTest={false} depthWrite={false} transparent toneMapped={false} />
        </lineSegments>
      ))}
    </>
  );
}

/** Small label in the corner saying which plan is showing, with the keys. */
export function PlanOverlayBadge() {
  const { step, outlines } = useOverlay();
  const img = step < ORDER.length ? PLAN_IMAGES.find((p) => p.id === ORDER[step]) : null;
  const height = img ? levelY(img) : 0;
  return (
    <div className="plan-badge">
      <b>Plan overlay</b> · {img ? `${img.label} at ${height.toFixed(1)} m` : 'images off'}
      {!outlines && ' · outlines off'}
      <span>P: next plan · O: outlines</span>
    </div>
  );
}
