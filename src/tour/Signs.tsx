import { useFrame } from '@react-three/fiber';
import { Vector3 } from 'three';
import { type FlatPlan, type Room } from '../data/plans';
import { exits } from './route';
import { rig, useTour } from './tourState';

/* Door signs and wall measurements: ordinary HTML (sharp text, 44 px targets) that follows points in the 3D room. */

const els = new Map<string, HTMLElement>();
const track = (id: string) => (el: HTMLElement | null) => void (el ? els.set(id, el) : els.delete(id));

/** "11'1½\"" → feet */
const feet = (t: string) => {
  const m = t.match(/(\d+)'(\d+)(½)?/)!;
  return +m[1] + (+m[2] + (m[3] ? 0.5 : 0)) / 12;
};
const metres = (ft: number) => (ft * 0.3048).toFixed(1);
/** A printed room size with its metric twin: 11'1½" × 10'8" · 3.4 × 3.3 m */
export const sizeText = (size: string) => `${size} · ${size.split(' × ').map((s) => metres(feet(s))).join(' × ')} m`;

/** Where the two measuring lines go: on the walls farthest from you, so both are in view. */
function measures(plan: FlatPlan, nodeId: string) {
  const n = plan.nodeById[nodeId];
  const room = plan.rooms.find((r) => r.id === n.room) as Room;
  if (!room.clear || !room.size) return null;
  const [x1, z1, x2, z2] = room.clear;
  const gap = 0.3; // in front of pictures and panels
  const x = n.x - x1 > x2 - n.x ? x1 + gap : x2 - gap;
  const z = n.z - z1 > z2 - n.z ? z1 + gap : z2 - gap;
  return { x1, x2, z1, z2, x, z, text: room.size.split(' × ') };
}
const LINE_Y = 7.1;

export function Signs() {
  const { plan, nodeId, mode, go, sizes } = useTour();
  if (mode !== 'walk') return null;
  const m = sizes ? measures(plan, nodeId) : null;
  return (
    <div className="signs">
      {exits(plan, nodeId).map(({ to }) => (
        <div className="anchor" key={nodeId + to.id} ref={track(to.id)}>
          <button className="door-sign" onClick={() => go(to.id)} aria-label={`Walk to ${to.label}`}>
            {to.label}
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
              <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      ))}
      {m &&
        m.text.map((t, i) => (
          <div className="anchor" key={nodeId + 'dim' + i} ref={track('dim' + i)}>
            <div className="dim-tag">
              {t} <span>{metres(feet(t))} m</span>
            </div>
          </div>
        ))}
    </div>
  );
}

/** Screen position of every way out, refreshed each frame. */
let spots: { id: string; x: number; y: number }[] = [];

/** The way out meant by a click: on or under a sign, or on its ring. */
export function signAt(x: number, y: number): string | null {
  let best: string | null = null;
  let near = 1;
  for (const s of spots) {
    const d = Math.hypot((x - s.x) / 95, (y - s.y) / (y > s.y ? 260 : 80));
    if (d < near) [near, best] = [d, s.id];
  }
  return best;
}

const p = new Vector3();
const ROW = 50;

export function SignTracker() {
  useFrame(({ camera, size }) => {
    const { plan, nodeId, mode, fading, sizes } = useTour.getState();
    const still = rig.t >= 1 && mode === 'walk' && !fading;
    spots = [];
    const put = (id: string, x: number, y: number, z: number) => {
      const el = els.get(id);
      p.set(x, y, z).project(camera);
      const sx = ((p.x + 1) / 2) * size.width;
      const sy = ((1 - p.y) / 2) * size.height;
      const on = still && p.z < 1 && sx > -30 && sx < size.width + 30;
      if (el) el.style.visibility = on ? 'visible' : 'hidden';
      return on && el ? { el, sx, sy } : null;
    };
    // keep clear of the title bar and the buttons, which are taller on an upright phone
    const phone = size.width < size.height && size.width <= 820;
    const top = (phone ? 158 : 84) + ROW;
    const bottom = size.height - (phone ? 225 : size.height < 520 ? 130 : 180);
    const taken: { x: number; y: number; w: number }[] = [];
    const settle = (q: { el: HTMLElement; sx: number; sy: number }) => {
      const w = q.el.offsetWidth;
      const x = Math.max(w / 2 + 6, Math.min(size.width - w / 2 - 6, q.sx));
      let y = Math.max(top, Math.min(bottom, q.sy));
      // nearer signs keep their place; one that would cover them moves up a row
      for (let i = 0; i < 6; i++) {
        const hit = taken.find((t) => Math.abs(t.x - x) < (t.w + w) / 2 + 6 && Math.abs(t.y - y) < ROW);
        if (!hit) break;
        y = hit.y - ROW;
      }
      taken.push({ x, y, w });
      q.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      return { x, y };
    };
    const ways = exits(plan, nodeId)
      .map((e) => ({ e, d: Math.hypot(e.x - rig.x, e.z - rig.z) }))
      .sort((a, b) => a.d - b.d);
    for (const { e } of ways) {
      const q = put(e.to.id, e.x, e.y, e.z);
      if (q) spots.push({ id: e.to.id, ...settle(q) });
    }
    const m = sizes ? measures(plan, nodeId) : null;
    if (m) {
      const a = put('dim0', (m.x1 + m.x2) / 2, LINE_Y, m.z);
      const b = put('dim1', m.x, LINE_Y, (m.z1 + m.z2) / 2);
      if (a) settle(a);
      if (b) settle(b);
    }
  });
  return null;
}

/** Wall-to-wall lines for the room's printed length and width, like a tape held at door height. */
export function Measures() {
  const { plan, nodeId } = useTour();
  const m = measures(plan, nodeId);
  if (!m) return null;
  const bar = (key: string, x1: number, x2: number, z1: number, z2: number, tall = 0.05) => (
    <mesh key={key} position={[(x1 + x2) / 2, LINE_Y, (z1 + z2) / 2]} renderOrder={14} raycast={() => null}>
      <boxGeometry args={[Math.max(0.05, x2 - x1), tall, Math.max(0.05, z2 - z1)]} />
      <meshBasicMaterial color="#8a5a14" depthTest={false} depthWrite={false} transparent toneMapped={false} />
    </mesh>
  );
  return (
    <group>
      {bar('x', m.x1, m.x2, m.z, m.z)}
      {bar('xa', m.x1, m.x1, m.z, m.z, 0.5)}
      {bar('xb', m.x2, m.x2, m.z, m.z, 0.5)}
      {bar('z', m.x, m.x, m.z1, m.z2)}
      {bar('za', m.x, m.x, m.z1, m.z1, 0.5)}
      {bar('zb', m.x, m.x, m.z2, m.z2, 0.5)}
    </group>
  );
}
