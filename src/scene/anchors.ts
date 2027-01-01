import { useFrame } from '@react-three/fiber';
import { Vector3 } from 'three';
import { CORE_OVERRUN, LAYOUTS, TOWER_TOP, UNITS, UNIT_HEIGHT } from '../data/project';
import { useStore } from '../store';

/** HTML labels (drawn by ui/SceneLabels) that follow a point in the 3D scene: a block's id, or 'flat'. */
export const anchors = new Map<string, HTMLElement>();
const p = new Vector3();
const MIN_Y = 122; // never slide under the top bar
const LABEL = { w: 104, h: 52 }; // room one label needs, px

export function AnchorTracker() {
  useFrame(({ camera, size }) => {
    const spots: { el: HTMLElement; x: number; y: number; order: number }[] = [];
    const { unitIdx, filters } = useStore.getState();
    for (const [id, el] of anchors) {
      if (id === 'flat') {
        if (unitIdx === null) continue;
        const u = UNITS[unitIdx];
        p.set(u.wx + (u.nx * u.d) / 2, u.wy + UNIT_HEIGHT / 2 + 0.6, u.wz + (u.nz * u.d) / 2);
      } else {
        const l = LAYOUTS.find((t) => t.def.id === id)!;
        p.set(l.center.x, TOWER_TOP + CORE_OVERRUN + 3, l.center.z);
      }
      const far = p.distanceTo(camera.position);
      p.project(camera);
      const x = ((p.x + 1) / 2) * size.width;
      const y = Math.max(MIN_Y, ((1 - p.y) / 2) * size.height);
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      if (p.z < 1 && x > 50 && x < size.width - 50) spots.push({ el, x, y, order: id === filters.tower ? 0 : far });
      else el.style.visibility = 'hidden';
    }
    // blocks standing behind each other: the chosen one keeps its label, then the nearest
    spots.sort((a, b) => a.order - b.order);
    spots.forEach((s, i) => {
      const covered = spots.slice(0, i).some((o) => o.el.style.visibility !== 'hidden' && Math.abs(o.x - s.x) < LABEL.w && Math.abs(o.y - s.y) < LABEL.h);
      s.el.style.visibility = covered ? 'hidden' : 'visible';
    });
  });
  return null;
}
