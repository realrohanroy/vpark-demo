import { create } from 'zustand';
import { NODES, type TourNode } from '../data/interior2bhk';

export type TourMode = 'walk' | 'dollhouse';
export const NODE_BY_ID: Record<string, TourNode> = Object.fromEntries(NODES.map((n) => [n.id, n]));

const START = NODES[0];
const PITCH = -0.06;

/**
 * Per-frame camera state lives outside React (mutated in useFrame and by drag handlers)
 * so looking around never re-renders the UI. The minimap reads it on its own animation frame.
 */
export const look = { yaw: START.yaw, pitch: PITCH, tYaw: START.yaw, tPitch: PITCH, fov: 72 };
export const rig = { x: START.x, z: START.z, fromX: START.x, fromZ: START.z, toX: START.x, toZ: START.z, t: 1, dur: 1 };

interface TourState {
  nodeId: string;
  mode: TourMode;
  fading: boolean;
  /** 'walk' glides to a visible spot; 'jump' fades out and back in (used by the room list and the minimap). */
  go: (id: string, how: 'walk' | 'jump') => void;
  setMode: (m: TourMode) => void;
  reset: () => void;
}

function place(n: TourNode, faceDefault: boolean) {
  rig.x = rig.fromX = rig.toX = n.x;
  rig.z = rig.fromZ = rig.toZ = n.z;
  rig.t = 1;
  if (faceDefault) {
    look.yaw = look.tYaw = n.yaw;
    look.pitch = look.tPitch = PITCH;
  }
}

export const useTour = create<TourState>((set, get) => ({
  nodeId: START.id,
  mode: 'walk',
  fading: false,

  go: (id, how) => {
    const n = NODE_BY_ID[id];
    if (!n) return;
    const { mode, nodeId } = get();
    if (mode === 'walk' && how === 'walk' && id !== nodeId) {
      rig.fromX = rig.x;
      rig.fromZ = rig.z;
      rig.toX = n.x;
      rig.toZ = n.z;
      rig.dur = Math.min(1.3, Math.max(0.6, Math.hypot(n.x - rig.x, n.z - rig.z) / 11));
      rig.t = 0;
      set({ nodeId: id });
      return;
    }
    set({ fading: true });
    window.setTimeout(() => {
      place(n, true);
      set({ nodeId: id, mode: 'walk' });
      window.setTimeout(() => set({ fading: false }), 60);
    }, 230);
  },

  setMode: (m) => {
    if (m === get().mode) return;
    set({ fading: true });
    window.setTimeout(() => {
      set({ mode: m });
      window.setTimeout(() => set({ fading: false }), 60);
    }, 230);
  },

  reset: () => {
    place(START, true);
    look.fov = 72;
    set({ nodeId: START.id, mode: 'walk', fading: false });
  },
}));
