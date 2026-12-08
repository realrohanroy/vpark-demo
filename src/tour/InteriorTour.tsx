import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { useShallow } from 'zustand/react/shallow';
import { FLOOR_HEIGHT, PROJECT, STILT_HEIGHT, UNITS, UNIT_TYPES, ordinal } from '../data/project';
import { NODES, PLAN_BOUNDS, ROOMS, WALLS, OPENING } from '../data/interior2bhk';
import { useStore } from '../store';
import { TOUCH_QUERY, useMedia } from '../ui/media';
import { TourScene, disposePanos } from './TourScene';
import { NODE_BY_ID, look, rig, useTour } from './tourState';

const M_TO_FT = 3.281;

export function InteriorTour() {
  const { unitIdx, setTour, setEnquiryOpen } = useStore(
    useShallow((s) => ({ unitIdx: s.unitIdx, setTour: s.setTour, setEnquiryOpen: s.setEnquiryOpen })),
  );
  const { nodeId, mode, fading, go, setMode, reset } = useTour();
  const [touched, setTouched] = useState(false);
  const touch = useMedia(TOUCH_QUERY);
  useEffect(() => reset(), [reset]);
  useEffect(() => () => disposePanos(), []); // free panorama textures when the tour closes

  if (unitIdx === null) return null;
  const u = UNITS[unitIdx];
  const node = NODE_BY_ID[nodeId];
  const room = ROOMS.find((r) => r.id === node.room)!;
  // height of this flat's floor above the ground, so the view out of the window drops the right distance
  const drop = (STILT_HEIGHT + 4 + (u.floor - 1) * FLOOR_HEIGHT) * M_TO_FT;

  return (
    <div className="tour" onPointerDown={() => setTouched(true)}>
      <Canvas
        className="tour-canvas"
        shadows
        dpr={[1, 1.5]}
        camera={{ position: [rig.x, 5.1, rig.z], fov: 72, near: 0.1, far: 9000 }}
        gl={{ antialias: true }}
      >
        <TourScene drop={drop} />
      </Canvas>

      <div className={'tour-fade' + (fading ? ' on' : '')} />

      <header className="tour-head panel">
        <div className="tour-title">
          <div className="eyebrow">
            Flat {u.id} · {UNIT_TYPES[u.type].label} · {ordinal(u.floor)} floor
          </div>
          <h3>
            {node.label}
            {room.size && <span className="tour-size"> {room.size}</span>}
          </h3>
        </div>
        <div className="segmented" role="group" aria-label="View mode">
          <button className={mode === 'walk' ? 'on' : ''} aria-pressed={mode === 'walk'} onClick={() => setMode('walk')}>
            Walk-through
          </button>
          <button
            className={mode === 'dollhouse' ? 'on' : ''}
            aria-pressed={mode === 'dollhouse'}
            onClick={() => setMode('dollhouse')}
          >
            Dollhouse
          </button>
        </div>
        <button className="btn primary small" onClick={() => setEnquiryOpen(true)}>
          Enquire
        </button>
        <button className="icon-btn" aria-label="Close walk-through" onClick={() => setTour(false)}>
          ×
        </button>
      </header>

      <Minimap />

      <div className="tour-foot">
        <div className={'hint tour-hint' + (touched ? ' gone' : '')}>
          {mode === 'walk'
            ? touch
              ? 'Drag to look around · Tap a circle to walk there · Pinch to zoom'
              : 'Drag to look around · Click a circle on the floor to walk there · Scroll to zoom'
            : touch
              ? 'Drag to rotate · Pinch to zoom · Tap a circle to step inside'
              : 'Drag to rotate · Scroll to zoom · Click a circle to step inside'}
        </div>
        <nav className="tour-rooms panel" aria-label="Rooms">
          {NODES.map((n) => (
            <RoomChip key={n.id} on={n.id === nodeId} label={n.label} onClick={() => go(n.id, 'jump')} />
          ))}
        </nav>
        <div className="tour-note">
          Layout traced from the builder's published 2 BHK plan. Furniture, finishes and views are indicative.{' '}
          {PROJECT.name} concept demo.
        </div>
      </div>
    </div>
  );
}

/** Room button; the current room scrolls into view in the strip (it overflows on phones). */
function RoomChip({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (on) ref.current?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [on]);
  return (
    <button ref={ref} className={'chip' + (on ? ' on' : '')} aria-pressed={on} onClick={onClick}>
      {label}
    </button>
  );
}

function Minimap() {
  const { nodeId, go } = useTour(useShallow((s) => ({ nodeId: s.nodeId, go: s.go })));
  const mode = useTour((s) => s.mode);
  const cone = useRef<SVGGElement>(null);
  const node = NODE_BY_ID[nodeId];

  // walls as line segments with the door/window gaps left open
  const segs = useMemo(() => {
    const out: { x1: number; y1: number; x2: number; y2: number; t: number; low: boolean }[] = [];
    for (const w of WALLS) {
      const [ax, az] = w.a;
      const [bx, bz] = w.b;
      const len = Math.hypot(bx - ax, bz - az);
      const ux = (bx - ax) / len;
      const uz = (bz - az) / len;
      let cur = 0;
      const ops = [...(w.openings ?? [])].sort((p, q) => p.o - q.o);
      const push = (s0: number, s1: number) =>
        s1 - s0 > 0.05 &&
        out.push({ x1: ax + ux * s0, y1: az + uz * s0, x2: ax + ux * s1, y2: az + uz * s1, t: w.t, low: !!w.h });
      for (const op of ops) {
        push(cur, op.o);
        if (OPENING[op.kind].sill > 0) push(op.o, op.o + op.w); // windows still read as wall on a plan
        cur = op.o + op.w;
      }
      push(cur, len);
    }
    return out;
  }, []);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      if (cone.current) {
        const deg = (look.yaw * 180) / Math.PI;
        cone.current.setAttribute('transform', `translate(${rig.x} ${rig.z}) rotate(${deg})`);
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);

  const pad = 1.2;
  const vb = `${PLAN_BOUNDS.minX - pad} ${PLAN_BOUNDS.minZ - pad} ${PLAN_BOUNDS.maxX - PLAN_BOUNDS.minX + pad * 2} ${
    PLAN_BOUNDS.maxZ - PLAN_BOUNDS.minZ + pad * 2
  }`;
  return (
    <figure className="tour-map panel" aria-label="Floor plan, you are here">
      <svg viewBox={vb} role="img">
        {ROOMS.map((r) =>
          r.rects.map((q, i) => (
            <rect
              key={r.id + i}
              x={q[0]}
              y={q[1]}
              width={q[2] - q[0]}
              height={q[3] - q[1]}
              className={'map-room ' + r.floor + (r.id === node.room ? ' here' : '')}
            />
          )),
        )}
        {segs.map(({ x1, y1, x2, y2, t, low }, i) => (
          <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={low ? 0.25 : Math.max(0.35, t)} className="map-wall" />
        ))}
        {mode === 'walk' && (
          <g ref={cone}>
            <path d="M0 0 L-3.6 -6.2 A7.2 7.2 0 0 1 3.6 -6.2 Z" className="map-cone" />
          </g>
        )}
        {NODES.map((n) => (
          <circle
            key={n.id}
            cx={n.x}
            cy={n.z}
            r={n.id === nodeId && mode === 'walk' ? 0.95 : 0.7}
            className={'map-node' + (n.id === nodeId && mode === 'walk' ? ' here' : '')}
            onClick={() => go(n.id, 'jump')}
          >
            <title>{n.label}</title>
          </circle>
        ))}
      </svg>
      <figcaption>{mode === 'walk' ? 'You are here' : 'Pick a spot to step inside'}</figcaption>
    </figure>
  );
}
