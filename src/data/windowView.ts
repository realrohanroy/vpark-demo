/**
 * The other two blocks as the walk-through shows them through its windows: plain boxes, from before the building
 * was traced from the plans. The photos of the rooms (public/vpark/panos) were rendered with exactly this view, and
 * the live 3D flat has to match its photos, so it stays until those photos are rendered again with the traced
 * building (data/site.ts). Shared by the tour and Blender (blender/export_plan.mjs).
 */
import { FLOORS, PODIUM_HEIGHT, SLAB, UNIT_HEIGHT, floorY } from './project.ts';

const CORRIDOR = 2.4;
const SIZE = { R: [4.4, 8.5], B: [7.4, 11], C: [6, 8] } as const; // 1 RK, 2 BHK, lift and stair core
/** Flats along each side of the corridor, left to right. */
const BLOCKS = [
  { id: 'A', x: -78, z: -6, rotation: 0, north: 'BRRB', south: 'BRCRB' },
  { id: 'C', x: 66, z: 22, rotation: -0.55, north: 'BRCRB', south: 'BRRB' },
];

export interface NextBlock {
  id: string;
  rotation: number;
  center: { x: number; z: number };
  w: number;
  d: number;
  /** One box per flat: centre, then size. */
  units: [number, number, number, number, number, number][];
  slabs: number[];
  podium: number;
}

export const NEXT_BLOCKS: NextBlock[] = BLOCKS.map((b) => {
  const [c, s] = [Math.cos(b.rotation), Math.sin(b.rotation)];
  const world = (x: number, z: number) => ({ x: b.x + x * c + z * s, z: b.z - x * s + z * c });
  const rows = ([['north', -1], ['south', 1]] as const).flatMap(([side, sign]) => {
    const kinds = [...b[side]] as (keyof typeof SIZE)[];
    let x = -kinds.reduce((sum, k) => sum + SIZE[k][0], 0) / 2;
    return kinds.map((k) => {
      const [w, d] = SIZE[k];
      x += w;
      return { k, x: x - w / 2, z: sign * (CORRIDOR / 2 + d / 2), w, d };
    });
  });
  const x1 = Math.min(...rows.map((r) => r.x - r.w / 2));
  const x2 = Math.max(...rows.map((r) => r.x + r.w / 2));
  const z1 = Math.min(...rows.map((r) => r.z - r.d / 2));
  const z2 = Math.max(...rows.map((r) => r.z + r.d / 2));
  const units: NextBlock['units'] = [];
  for (let f = 1; f <= FLOORS; f++)
    for (const r of rows) {
      if (r.k === 'C') continue;
      const p = world(r.x, r.z);
      units.push([p.x, floorY(f) + SLAB + UNIT_HEIGHT / 2, p.z, r.w - 0.22, UNIT_HEIGHT, r.d]);
    }
  return {
    id: b.id,
    rotation: b.rotation,
    center: world((x1 + x2) / 2, (z1 + z2) / 2),
    w: x2 - x1,
    d: z2 - z1,
    units,
    slabs: Array.from({ length: FLOORS + 1 }, (_, i) => floorY(i + 1)),
    podium: PODIUM_HEIGHT,
  };
});
