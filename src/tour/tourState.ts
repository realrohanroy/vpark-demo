import { create } from 'zustand';
import { PLANS, type FlatPlan, type TourNode } from '../data/plans';
import type { UnitType } from '../data/project';
import { matches } from '../ui/media';
import { loadPano } from './panos';
import { path } from './route';

export type TourMode = 'walk' | 'dollhouse';

const START = PLANS['2BHK'].nodes[0];
const PITCH = -0.1;
/** Vertical lens angle. About what you take in standing in a room; wider makes rooms look longer than they are. */
export const FOV = 60;
const PACE = 7.5; // ft per second: a brisk walk

/**
 * Per-frame camera state lives outside React (mutated in useFrame and by drag handlers)
 * so looking around never re-renders the UI. The minimap reads it on its own animation frame.
 */
export const look = { yaw: START.yaw, pitch: PITCH, tYaw: START.yaw, tPitch: PITCH, fov: FOV };
export const rig = {
  x: START.x,
  z: START.z,
  /** Spots being walked through, first to last. */
  way: [START] as TourNode[],
  /** Distance from the start to each of them, ft. */
  cum: [0],
  t: 1, // 0..1 along the whole walk
  dur: 1,
  /** Which stretch of the walk we are on, and how far along it (0..1). */
  hop: 0,
  hopT: 0,
  /** Direction to face on arrival; null once the visitor takes over by dragging. */
  face: null as { yaw: number; pitch: number } | null,
  /** When this walk began (performance.now). */
  since: 0,
  /** A move asked for during a walk: the walk hurries up, then this runs on arrival. */
  queued: null as (() => void) | null,
};

/** Called on arrival: carries on to the spot asked for on the way, if any. */
export function runQueued() {
  const f = rig.queued;
  rig.queued = null;
  f?.();
}

interface Visit {
  id: string;
  yaw: number;
  pitch: number;
}

interface TourState {
  /** The flat type being toured. */
  plan: FlatPlan;
  nodeId: string;
  mode: TourMode;
  fading: boolean;
  /** Spots visited before this one, with the direction faced there. */
  history: Visit[];
  /** Show measurements in the room. */
  sizes: boolean;
  /** Walk to any spot by the real way through the flat (from the dollhouse: step inside there). */
  go: (id: string) => void;
  /** Return to the previous spot, facing the way you did. */
  back: () => void;
  setMode: (m: TourMode) => void;
  setSizes: (on: boolean) => void;
  /** Opens a flat type at its entrance. */
  start: (type: UnitType) => void;
}

function place(n: TourNode, yaw = n.yaw, pitch = n.pitch ?? PITCH) {
  rig.x = n.x;
  rig.z = n.z;
  rig.way = [n];
  rig.cum = [0];
  rig.t = 1;
  rig.hop = rig.hopT = 0;
  rig.face = null;
  look.yaw = look.tYaw = yaw;
  look.pitch = look.tPitch = pitch;
}

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

/**
 * The live 3D flat behind the photos. Building its drawing programs takes seconds, so TourScene does it in the background
 * and leaves the flat undrawn until then.
 */
export const model = { ready: false, wanted: false };
let waiting: (() => void)[] = [];
export function setModelReady(ready: boolean) {
  model.ready = ready;
  model.wanted = !ready && waiting.length > 0;
  if (!ready) return;
  for (const go of waiting) go();
  waiting = [];
}
const modelReady = () =>
  new Promise<void>((done) => {
    if (model.ready) return done();
    waiting.push(done);
    model.wanted = true;
  });

/** Resolves when there is something to show at a spot: its photo or, if that is missing or slow, the live 3D flat. */
const viewOf = (n: TourNode) => {
  if (!n.pano) return modelReady();
  const shot = loadPano(n.pano).then(() => {}, modelReady);
  return Promise.race([shot, wait(3000).then(modelReady)]);
};

export const useTour = create<TourState>((set, get) => {
  let ticket = 0; // only the latest fade may finish
  let opening = false; // the dollhouse was asked for and is not up yet
  const fadeTo = async (n: TourNode, yaw?: number, pitch?: number, extra: Partial<TourState> = {}) => {
    const mine = ++ticket;
    set({ fading: true });
    await Promise.all([wait(230), viewOf(n)]);
    if (mine !== ticket) return;
    place(n, yaw, pitch);
    set({ nodeId: n.id, mode: 'walk', ...extra });
    await wait(80);
    if (mine !== ticket) return;
    set({ fading: false });
    runQueued();
  };
  const walk = (to: TourNode, yaw = to.yaw, pitch = to.pitch ?? PITCH, extra: Partial<TourState> = {}) => {
    const { plan, nodeId } = get();
    const way = path(plan, nodeId, to.id);
    if (way.length < 2 || matches('(prefers-reduced-motion: reduce)')) return void fadeTo(to, yaw, pitch, extra);
    for (const n of way.slice(0, 3)) if (n.pano) loadPano(n.pano).catch(() => {});
    rig.way = way;
    rig.cum = way.reduce<number[]>((c, n, i) => (i ? [...c, c[i - 1] + Math.hypot(n.x - way[i - 1].x, n.z - way[i - 1].z)] : [0]), []);
    const len = rig.cum[rig.cum.length - 1];
    rig.dur = Math.max(1.1, len / PACE);
    rig.t = 0;
    rig.since = performance.now();
    rig.hop = rig.hopT = 0;
    rig.face = { yaw, pitch };
    set({ nodeId: to.id, ...extra });
  };
  /** True while on the way somewhere. The request is kept for arrival, unless it is the second half of a double-click. */
  const busy = (again: () => void) => {
    const { fading, mode } = get();
    if (!fading && rig.t >= 1) return false;
    if (mode === 'walk' && performance.now() - rig.since > 400) rig.queued = again;
    return true;
  };

  return {
    plan: PLANS['2BHK'],
    nodeId: START.id,
    mode: 'walk',
    fading: false,
    history: [],
    sizes: false,

    go: (id) => {
      const { plan, nodeId, mode, history } = get();
      const n = plan.nodeById[id];
      if (!n || busy(() => get().go(id))) return;
      if (mode === 'dollhouse') return void fadeTo(n, undefined, undefined, { history: [] });
      if (id === nodeId) {
        rig.face = { yaw: n.yaw, pitch: n.pitch ?? PITCH }; // already here: turn to the room's best view
        return;
      }
      // leaving before the turn to the room's best view has finished: remember that view, not the half-turned one
      const { yaw, pitch } = rig.face ?? { yaw: look.tYaw, pitch: look.tPitch };
      walk(n, undefined, undefined, { history: [...history, { id: nodeId, yaw, pitch }] });
    },

    back: () => {
      const { plan, history, mode } = get();
      const last = history[history.length - 1];
      if (!last || mode !== 'walk' || busy(() => get().back())) return;
      walk(plan.nodeById[last.id], last.yaw, last.pitch, { history: history.slice(0, -1) });
    },

    setMode: (m) => {
      const { mode, plan, nodeId } = get();
      if (m === mode) {
        if (!opening) return;
        opening = false; // changed their mind while the dollhouse was loading
        ++ticket;
        return set({ fading: false });
      }
      rig.queued = null;
      if (m === 'walk') return void fadeTo(plan.nodeById[nodeId], look.tYaw, look.tPitch);
      opening = true;
      const mine = ++ticket;
      place(plan.nodeById[nodeId], look.tYaw, look.tPitch); // finish any walk under way
      set({ fading: true });
      Promise.all([wait(230), modelReady()]).then(() => {
        if (mine !== ticket) return;
        opening = false;
        rig.queued = null;
        set({ mode: m });
        window.setTimeout(() => mine === ticket && set({ fading: false }), 60);
      });
    },

    setSizes: (sizes) => set({ sizes }),

    start: (type) => {
      const plan = PLANS[type];
      opening = false;
      rig.queued = null;
      place(plan.nodes[0]);
      look.fov = FOV;
      set({ plan, nodeId: plan.nodes[0].id, mode: 'walk', history: [], sizes: false });
      fadeTo(plan.nodes[0]);
    },
  };
});
