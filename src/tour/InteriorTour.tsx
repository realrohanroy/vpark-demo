import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { useShallow } from 'zustand/react/shallow';
import { FLOOR_HEIGHT, PROJECT, STILT_HEIGHT, UNITS, UNIT_TYPES, ordinal } from '../data/project';
import { OPENING } from '../data/plans';
import { useStore } from '../store';
import { TOUCH_QUERY, useMedia } from '../ui/media';
import { TourScene } from './TourScene';
import { Signs, sizeText } from './Signs';
import { disposePanos } from './panos';
import { FOV, look, rig, useTour } from './tourState';

const M_TO_FT = 3.281;
const SAMPLE_FLOOR = 8; // the height the panoramas were rendered from

export function InteriorTour() {
  const { unitIdx, type, closeTour, showHomes, setEnquiryOpen } = useStore(
    useShallow((s) => ({
      unitIdx: s.unitIdx,
      type: s.tour!,
      closeTour: s.closeTour,
      showHomes: s.showHomes,
      setEnquiryOpen: s.setEnquiryOpen,
    })),
  );
  const { plan, nodeId, mode, fading, history, sizes, go, back, setMode, setSizes, start } = useTour();
  const [touched, setTouched] = useState(false);
  const touch = useMedia(TOUCH_QUERY);
  useLayoutEffect(() => start(type), [start, type]);
  useEffect(() => () => disposePanos(), []); // free panorama textures when the tour closes

  // opened from the first screen there is no chosen flat yet: show the type as a sample home
  const u = unitIdx !== null ? UNITS[unitIdx] : null;
  const label = UNIT_TYPES[type].label;
  const floor = u?.floor ?? SAMPLE_FLOOR;
  const node = plan.nodeById[nodeId];
  const room = plan.rooms.find((r) => r.id === node.room)!;
  // the order you would show someone round in; after the last room it returns to the door
  const stops = plan.nodes.filter((n) => !n.via);
  const at = stops.findIndex((n) => n.id === nodeId);
  const next = stops[at + 1] ?? stops[0];
  const before = history[history.length - 1];
  // height of this flat's floor above the ground, so the view out of the window drops the right distance
  const drop = (STILT_HEIGHT + 4 + (floor - 1) * FLOOR_HEIGHT) * M_TO_FT;

  return (
    <div className="tour" onPointerDown={() => setTouched(true)}>
      <Canvas
        className="tour-canvas"
        shadows="percentage"
        dpr={[1, 1.5]}
        camera={{ position: [rig.x, 5.1, rig.z], fov: FOV, near: 0.1, far: 9000 }}
        gl={{ antialias: true }}
      >
        <TourScene drop={drop} />
      </Canvas>

      <Signs />

      <div className={'tour-fade' + (fading ? ' on' : '')} role="status">
        {fading && <span>Loading the view…</span>}
      </div>

      <header className="tour-head panel">
        <div className="tour-title">
          <div className="eyebrow">
            {u ? `Flat ${u.id} · ${label} · ${ordinal(u.floor)} floor` : `Inside a ${label} home`}
          </div>
          <h3>{node.label}</h3>
          {room.size &&
            (mode === 'walk' ? (
              <button className="tour-size" aria-pressed={sizes} onClick={() => setSizes(!sizes)}>
                <span>{sizeText(room.size)}</span>
                <b>{sizes ? 'Hide on walls' : 'Show on walls'}</b>
              </button>
            ) : (
              <span className="tour-size">{sizeText(room.size)}</span>
            ))}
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
        {u ? (
          <button className="btn cta small" onClick={() => setEnquiryOpen(true)}>
            <span>
              Book <span className="lbl-long">a site </span>visit
            </span>
          </button>
        ) : (
          <button className="btn cta small" onClick={() => showHomes({ type })}>
            See {label} homes
          </button>
        )}
        <button className="icon-btn" aria-label="Close walk-through" onClick={closeTour}>
          ×
        </button>
      </header>

      <Minimap />

      <div className="tour-foot">
        <div className={'hint tour-hint' + (touched ? ' gone' : '')}>
          {mode === 'walk'
            ? touch
              ? 'Drag to look around · Tap a room sign to walk there · Pinch to zoom'
              : 'Drag to look around · Click a room sign to walk there · Arrow keys work too'
            : touch
              ? 'Drag to rotate · Pinch to zoom · Tap a circle to step inside'
              : 'Drag to rotate · Scroll to zoom · Click a circle to step inside'}
        </div>
        <div className="tour-nav">
          {mode === 'walk' && (
            <button className="btn step back" disabled={!before} onClick={back}>
              <Arrow left />
              <span>
                Back<em>{before ? plan.nodeById[before.id].label : 'You are at the start'}</em>
              </span>
            </button>
          )}
          <nav className="tour-rooms panel" aria-label="Rooms">
            {stops.map((n) => (
              <RoomChip key={n.id} on={n.id === nodeId} label={n.label} onClick={() => go(n.id)} />
            ))}
          </nav>
          {mode === 'walk' && (
            <button className="btn primary step next" onClick={() => go(next.id)}>
              <span>
                {next === stops[0] ? 'Start again' : 'Next room'}
                <em>{next.label}</em>
              </span>
              <Arrow />
            </button>
          )}
        </div>
        <div className="tour-note">
          Layout traced from the builder's published {label} plan. Furniture, finishes and views are indicative.{' '}
          {PROJECT.name} concept demo.
        </div>
      </div>
    </div>
  );
}

const Arrow = ({ left = false }) => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden style={left ? { transform: 'scaleX(-1)' } : undefined}>
    <path d="M3 8h10M8.5 3.5 13 8l-4.5 4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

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
  const { plan, nodeId, go } = useTour(useShallow((s) => ({ plan: s.plan, nodeId: s.nodeId, go: s.go })));
  const mode = useTour((s) => s.mode);
  const cone = useRef<SVGGElement>(null);
  const node = plan.nodeById[nodeId];

  // walls as line segments with the door/window gaps left open
  const segs = useMemo(() => {
    const out: { x1: number; y1: number; x2: number; y2: number; t: number; low: boolean }[] = [];
    for (const w of plan.walls) {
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
  }, [plan]);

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
  const b = plan.bounds;
  const vb = `${b.minX - pad} ${b.minZ - pad} ${b.maxX - b.minX + pad * 2} ${b.maxZ - b.minZ + pad * 2}`;
  return (
    <figure className="tour-map panel" aria-label="Floor plan, you are here">
      <svg viewBox={vb} role="img">
        {plan.rooms.map((r) =>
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
        {plan.nodes.filter((n) => !n.via).map((n) => (
          <circle
            key={n.id}
            cx={n.x}
            cy={n.z}
            r={n.id === nodeId && mode === 'walk' ? 0.95 : 0.7}
            className={'map-node' + (n.id === nodeId && mode === 'walk' ? ' here' : '')}
            onClick={() => go(n.id)}
          >
            <title>{n.label}</title>
          </circle>
        ))}
      </svg>
      <figcaption>{mode === 'walk' ? 'You are here' : 'Pick a spot to step inside'}</figcaption>
    </figure>
  );
}
