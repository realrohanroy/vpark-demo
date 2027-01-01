// Writes blender/plan.json (2 BHK), blender/plan-1rk.json and blender/city.json from the web app's data, so Blender and the web tour share
// one source for the flat and for the neighbourhood outside its windows.
// Run from vpark-demo/:  node blender/export_plan.mjs
import { writeFileSync } from 'node:fs';
import * as plan from '../src/data/interior2bhk.ts';
import * as rk from '../src/data/interior1rk.ts';
import { CITY, FLAT, FLAT_1RK, GATE_X, PLOT, ROAD, TEMPLE, WATER_TOWER, LANE } from '../src/data/cityLayout.ts';
import { FLOORS, FLOOR_HEIGHT, LAYOUTS, PODIUM_HEIGHT, STILT_HEIGHT, UNIT_HEIGHT, floorY } from '../src/data/project.ts';

// The printed sizes are the real, clear sizes of the rooms. Stop here if the traced walls do not give them.
const TOL = 0.1; // ft, a bit over an inch
const feet = (t) => {
  const [, f, i, h] = t.match(/(\d+)'(\d+)(½)?"/);
  return +f + (+i + (h ? 0.5 : 0)) / 12;
};
const bad = [];
for (const [flat, { ROOMS, WALLS }] of Object.entries({ '2 BHK': plan, '1 RK': rk }))
  for (const r of ROOMS) {
    if (!r.size) continue;
    const [x1, z1, x2, z2] = r.clear;
    const [w, d] = r.size.split(' × ').map(feet);
    if (Math.abs(x2 - x1 - w) > TOL || Math.abs(z2 - z1 - d) > TOL) bad.push(`${flat} ${r.name}: traced ${(x2 - x1).toFixed(2)} × ${(z2 - z1).toFixed(2)}, printed ${r.size}`);
    for (const wall of WALLS) {
      const k = wall.t / 2 - TOL; // no wall may stand inside the clear space
      const [lx, hx] = [Math.min(wall.a[0], wall.b[0]), Math.max(wall.a[0], wall.b[0])];
      const [lz, hz] = [Math.min(wall.a[1], wall.b[1]), Math.max(wall.a[1], wall.b[1])];
      const ends = r.id === 'dining' || r.id === 'drawing' ? 0.5 : 0; // open plan: wall ends touch the corners
      if (hx + k > x1 + ends && lx - k < x2 - ends && hz + k > z1 + ends && lz - k < z2 - ends) bad.push(`${flat} ${r.name}: wall ${wall.a} to ${wall.b} stands inside it`);
    }
    // and each side needs a wall face right there (open-plan sides excepted)
    const near = (v, ax, lo, hi) => WALLS.some((q) => q.a[ax] === q.b[ax] && Math.min(Math.abs(q.a[ax] - q.t / 2 - v), Math.abs(q.a[ax] + q.t / 2 - v)) < TOL && Math.min(q.a[1 - ax], q.b[1 - ax]) < (lo + hi) / 2 + 3 && Math.max(q.a[1 - ax], q.b[1 - ax]) > (lo + hi) / 2 - 3);
    const open = { dining: ['bottom'], drawing: ['top'] }[r.id] ?? [];
    for (const [side, v, ax, lo, hi] of [['left', x1, 0, z1, z2], ['right', x2, 0, z1, z2], ['top', z1, 1, x1, x2], ['bottom', z2, 1, x1, x2]])
      if (!open.includes(side) && !near(v, ax, lo, hi)) bad.push(`${flat} ${r.name}: no wall face on its ${side} side`);
  }
// every walking line must pass through doorways only, a shoulder's width clear of the frames
const through = (w, [x1, z1], [x2, z2]) => {
  const k = w.a[0] === w.b[0] ? 0 : 1; // 0: the wall runs along z
  const [p1, p2, q1, q2] = k ? [z1, z2, x1, x2] : [x1, x2, z1, z2];
  const at = w.a[k ? 1 : 0];
  if ((p1 - at) * (p2 - at) > 0) return null;
  const q = q1 + ((q2 - q1) * (at - p1)) / (p2 - p1);
  const s = q - w.a[k ? 0 : 1];
  return s < -0.3 || s > Math.abs(w.b[k ? 0 : 1] - w.a[k ? 0 : 1]) + 0.3 ? null : s;
};
for (const [flat, { WALLS, NODES, LINKS }] of Object.entries({ '2 BHK': plan, '1 RK': rk })) {
  const at = Object.fromEntries(NODES.map((n) => [n.id, [n.x, n.z]]));
  for (const [a, b] of LINKS)
    for (const w of WALLS) {
      const s = through(w, at[a], at[b]);
      if (s !== null && !(w.openings ?? []).some((o) => plan.OPENING[o.kind].sill === 0 && s > o.o + 0.15 && s < o.o + o.w - 0.15)) bad.push(`${flat}: walking from ${a} to ${b} hits a wall`);
    }
}
if (bad.length) {
  console.error('Room sizes do not match the plan:\n  ' + bad.join('\n  '));
  process.exit(1);
}
console.log('room sizes: every printed size matches the traced walls');

const { CEILING, EYE, OPENING, ROOMS, WALLS, NODES, PLAN_BOUNDS } = plan;
const out = { CEILING, EYE, OPENING, ROOMS, WALLS, NODES, PLAN_BOUNDS, FLOOR_HEIGHT, STILT_HEIGHT };
const out1 = { ...out, ROOMS: rk.ROOMS, WALLS: rk.WALLS, NODES: rk.NODES, PLAN_BOUNDS: rk.PLAN_BOUNDS, FLAT: FLAT_1RK };
writeFileSync(new URL('./plan-1rk.json', import.meta.url), JSON.stringify(out1, null, 1));
writeFileSync(new URL('./plan.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(`plan.json: ${WALLS.length} walls, ${ROOMS.length} rooms, ${NODES.length} spots`);

// neighbouring towers as plain data: one entry per flat, plus the slabs between floors
const towers = LAYOUTS.filter((l) => l.def.id !== 'B').map((l) => ({
  id: l.def.id,
  rotation: l.def.rotation,
  center: l.center,
  w: l.bounds.maxX - l.bounds.minX,
  d: l.bounds.maxZ - l.bounds.minZ,
  units: l.units.map((u) => [u.wx, u.wy, u.wz, u.w - 0.22, UNIT_HEIGHT, u.d]),
  slabs: Array.from({ length: FLOORS + 1 }, (_, i) => floorY(i + 1)),
  podium: PODIUM_HEIGHT,
}));
const round = (_, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v);
const city = { FLAT, PLOT, ROAD, LANE, GATE_X, TEMPLE, WATER_TOWER, towers, ...CITY };
writeFileSync(new URL('./city.json', import.meta.url), JSON.stringify(city, round));
console.log(`city.json: ${CITY.buildings.length} buildings, ${CITY.trees.length} trees, ${CITY.parts.length} details`);
