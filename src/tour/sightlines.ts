import { OPENING, type FlatPlan, type Wall } from '../data/plans';

/**
 * Which walk-through spots can see each other across the floor (plan view).
 * Wall stretches block the line of sight; doorways and floor-level glass (sliders) do not.
 * Windows block, because the wall below the sill hides the floor spot behind it.
 * Used to decide which floor circles to draw on top of a photo panorama.
 */
type Seg = [number, number, number, number];

const blockersOf = (walls: Wall[]): Seg[] => walls.flatMap((w) => {
  const [ax, az] = w.a;
  const [bx, bz] = w.b;
  const len = Math.hypot(bx - ax, bz - az);
  const ux = (bx - ax) / len;
  const uz = (bz - az) / len;
  const gaps = (w.openings ?? [])
    .filter((o) => OPENING[o.kind].sill === 0)
    .sort((p, q) => p.o - q.o);
  const out: Seg[] = [];
  let cur = 0;
  for (const g of gaps) {
    if (g.o > cur) out.push([ax + ux * cur, az + uz * cur, ax + ux * g.o, az + uz * g.o]);
    cur = g.o + g.w;
  }
  if (len > cur) out.push([ax + ux * cur, az + uz * cur, bx, bz]);
  return out;
});

function crosses([x1, y1, x2, y2]: Seg, [x3, y3, x4, y4]: Seg) {
  const d = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
  if (Math.abs(d) < 1e-9) return false;
  const t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / d;
  const u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / d;
  return t > 0 && t < 1 && u >= 0 && u <= 1;
}

type Sees = Record<string, Record<string, boolean>>;
const cache = new Map<FlatPlan, Sees>();

/** sees(plan)[a][b]: can you see spot b from spot a? */
export function sees(plan: FlatPlan): Sees {
  let s = cache.get(plan);
  if (!s) {
    const blockers = blockersOf(plan.walls);
    s = Object.fromEntries(
      plan.nodes.map((a) => [
        a.id,
        Object.fromEntries(plan.nodes.map((b) => [b.id, !blockers.some((w) => crosses([a.x, a.z, b.x, b.z], w))])),
      ]),
    );
    cache.set(plan, s);
  }
  return s;
}
