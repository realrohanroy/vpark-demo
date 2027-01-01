import { useFrame } from '@react-three/fiber';
import { Vector3 } from 'three';
import { LAYOUTS, TOWER_TOP, UNITS, UNIT_HEIGHT } from '../data/project';
import { useStore } from '../store';

/** HTML labels (drawn by ui/SceneLabels) that follow a point in the 3D scene: a tower's id, or 'flat'. */
export const anchors = new Map<string, HTMLElement>();
const p = new Vector3();
const MIN_Y = 122; // never slide under the top bar

export function AnchorTracker() {
  useFrame(({ camera, size }) => {
    for (const [id, el] of anchors) {
      if (id === 'flat') {
        const idx = useStore.getState().unitIdx;
        if (idx === null) continue;
        const u = UNITS[idx];
        p.set(u.wx + (u.nx * u.d) / 2, u.wy + UNIT_HEIGHT / 2 + 0.6, u.wz + (u.nz * u.d) / 2);
      } else {
        const l = LAYOUTS.find((t) => t.def.id === id)!;
        p.set(l.center.x, TOWER_TOP + 6, l.center.z);
      }
      p.project(camera);
      const x = ((p.x + 1) / 2) * size.width;
      const y = Math.max(MIN_Y, ((1 - p.y) / 2) * size.height);
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      el.style.visibility = p.z < 1 && x > 50 && x < size.width - 50 ? 'visible' : 'hidden';
    }
  });
  return null;
}
