import { OPENING, type FlatPlan, type TourNode } from '../data/plans';
import { sees } from './sightlines';

/** Finding your way around a flat: which rooms lead off this one, and how to walk to any other. */

const neighbours = (plan: FlatPlan, id: string) => plan.links.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : []));

/** Spots to walk through from one to the other, both ends included. */
export function path(plan: FlatPlan, from: string, to: string): TourNode[] {
  const prev = new Map<string, string>([[from, '']]);
  const queue = [from]; // the flats are small trees, so the first path found is the only sensible one
  for (const id of queue) for (const n of neighbours(plan, id)) if (!prev.has(n)) prev.set(n, id), queue.push(n);
  const out: TourNode[] = [];
  for (let id = prev.has(to) ? to : ''; id; id = prev.get(id)!) out.unshift(plan.nodeById[id]);
  return out;
}

/** Middle of the doorway crossed between two linked spots, if there is one. */
function doorway(plan: FlatPlan, a: TourNode, b: TourNode): [number, number] | null {
  for (const w of plan.walls) {
    const alongZ = w.a[0] === w.b[0];
    const [p1, p2, q1, q2] = alongZ ? [a.x, b.x, a.z, b.z] : [a.z, b.z, a.x, b.x];
    const [at, start] = alongZ ? w.a : [w.a[1], w.a[0]];
    if ((p1 - at) * (p2 - at) >= 0) continue;
    const s = q1 + ((q2 - q1) * (at - p1)) / (p2 - p1) - start;
    for (const o of w.openings ?? [])
      if (OPENING[o.kind].sill === 0 && s > o.o && s < o.o + o.w) {
        const mid = start + o.o + o.w / 2;
        return alongZ ? [at, mid] : [mid, at];
      }
  }
  return null;
}

/** A way out of the current spot: where its sign hangs and where it takes you. */
export interface Exit {
  to: TourNode;
  x: number;
  y: number;
  z: number;
  /** The spot itself is in sight, so it also gets a ring on the floor. */
  ring: boolean;
}

const cache = new Map<string, Exit[]>();
export function exits(plan: FlatPlan, id: string): Exit[] {
  const key = plan.type + id;
  let out = cache.get(key);
  if (out) return out;
  out = [];
  const here = plan.nodeById[id];
  const add = (from: TourNode, n: TourNode) => {
    const door = doorway(plan, from, n);
    const host = n.inside && plan.nodeById[n.inside];
    // seen from outside, a dressing area is simply "Bedroom 2"
    const to = host && door ? host : n;
    const [x, z] = door ?? [n.x, n.z];
    out!.push({ to, x, z, y: door ? 5.5 : 3.6, ring: to === n && !!sees(plan)[id][n.id] });
  };
  for (const nid of neighbours(plan, id)) {
    const n = plan.nodeById[nid];
    if (!n.via) add(here, n);
    else {
      const door = doorway(plan, here, n);
      if (door) out.push({ to: plan.nodeById[n.via], x: door[0], z: door[1], y: 5.5, ring: false });
      else for (const far of neighbours(plan, nid)) if (far !== id) add(n, plan.nodeById[far]);
    }
  }
  cache.set(key, out);
  return out;
}
