/**
 * V Park (Aashish Group) — project configuration for the concept demo.
 *
 * FROM THE BUILDER'S PUBLIC WEBSITE (aashishgroup.com/vpark-by-aashish-group):
 *   - Basement + Stilt + Ground + 18 floors, ground floor = club
 *   - 1 RK (475.88 sq ft saleable) and 2 BHK (1048.20 sq ft saleable)
 *   - RERA, location, nearby landmarks, amenity list, plan images (copies in public/vpark/)
 *
 * TRACED FROM THE PLANS (src/data/site.ts, tools/plans/trace_plans.py):
 *   - one building of three joined blocks: A (west, 7 × 1 RK), B (centre, 16 × 2 BHK), C (east L, 10 × 2 BHK)
 *   - 33 flats per floor; 27 on the 18th, where Block C keeps 4 flats. 588 flats in total.
 *   - the shape and position of every flat, the cores and the site, at an estimated scale (±10 %)
 *
 * STILL PLACEHOLDERS — replace once we have the high-resolution brochure:
 *   - floor-to-floor height, north direction (we assume north = -Z), flat numbering
 *   - every flat's status (generated sample data, not real availability)
 */

import { TRACED_FLATS, type TracedFlat, type Vec2 } from './site.ts';

export type TowerId = 'A' | 'B' | 'C';
export type UnitType = '1RK' | '2BHK';
export type Status = 'available' | 'hold' | 'booked';

export const PROJECT = {
  name: 'V Park',
  builder: 'Aashish Group',
  location: 'Sirsi Road, Bindayaka, Jaipur',
  rera: 'RAJ/P/2026/5154',
  nearby: [
    'DMart',
    'Capital Galleria Mall',
    'Leading schools & hospitals',
    'Kanakpura Railway Station',
    'Vaishali Nagar',
    'Jaipur Railway Station & Airport via Sirsi Road',
  ],
  amenities: [
    'Swimming pool',
    'Gymnasium',
    'Yoga & Pilates area',
    'Kids play area',
    'Indoor games',
    'Multipurpose hall',
    'Senior wellness hub',
    'Rooftop sports area',
  ],
};

// ---- Building dimensions (metres) ----
export const FLOORS = 18;
export const FLOOR_HEIGHT = 3.1; // assumption until confirmed
export const STILT_HEIGHT = 3.5;
export const PODIUM_HEIGHT = 7.5; // stilt + ground (club)
export const SLAB = 0.25;
export const UNIT_HEIGHT = FLOOR_HEIGHT - SLAB - 0.05;
export const TOWER_TOP = PODIUM_HEIGHT + FLOORS * FLOOR_HEIGHT;
/** Lift machine rooms and stair heads rise this far above the roof. */
export const CORE_OVERRUN = 3.6;

export interface UnitTypeInfo {
  id: UnitType;
  label: string;
  saleableSqft: number;
  planUrl: string;
}

export const UNIT_TYPES: Record<UnitType, UnitTypeInfo> = {
  '1RK': { id: '1RK', label: '1 RK', saleableSqft: 475.88, planUrl: '/vpark/plans/unit-1rk.png' },
  '2BHK': { id: '2BHK', label: '2 BHK', saleableSqft: 1048.2, planUrl: '/vpark/plans/unit-2bhk.png' },
};

export interface TowerDef {
  id: TowerId;
  name: string;
  /** Where the camera stands when the block is picked: a unit direction (x/z) pointing from the block to the camera. */
  view: Vec2;
}

// The terrace plan names the central wing "BLOCK B"; the plans show expansion joints between the three blocks.
export const TOWERS: TowerDef[] = [
  { id: 'A', name: 'Block A', view: [-0.85, 0.53] },
  { id: 'B', name: 'Block B', view: [-0.35, 0.94] }, // from the south-west: Block C's lower arm hides B from the south-east
  { id: 'C', name: 'Block C', view: [0.7, 0.71] },
];

export interface Unit {
  idx: number; // global index
  id: string; // e.g. B-1207 = Block B, 12th floor, flat 7
  tower: TowerId;
  floor: number;
  /** Flat number within its block, the same on every floor (A1–A7, B1–B16, C1–C10). */
  slotNo: number;
  type: UnitType;
  /** The traced flat this unit is on its floor (outline, outward direction …). */
  slot: TracedFlat;
  /** Width along the facade and depth from the corridor, metres. */
  w: number;
  d: number;
  wx: number; // world centre
  wy: number;
  wz: number;
  nx: number; // world outward normal (facade direction)
  nz: number;
  /** Rotation about Y that turns local +Z into the outward normal (local +X runs along the facade). */
  rotation: number;
  facing: string;
  defaultStatus: Status;
}

export interface TowerLayout {
  def: TowerDef;
  /** The block's traced flats, in slot order. */
  slots: TracedFlat[];
  units: Unit[]; // floor-major, then slot order
  byFloor: Unit[][]; // [floor] -> units on that floor (index 0 unused)
  center: { x: number; z: number }; // world centre of the block's flats
  front: { x: number; z: number }; // = def.view
  right: { x: number; z: number }; // front turned 90°, for framing the camera a little to the side
}

export const floorY = (floor: number) => PODIUM_HEIGHT + (floor - 1) * FLOOR_HEIGHT;

const COMPASS = ['North', 'North-East', 'East', 'South-East', 'South', 'South-West', 'West', 'North-West'];
function facingOf(nx: number, nz: number) {
  // north = -Z (assumption), east = +X
  const deg = (Math.atan2(nx, -nz) * 180) / Math.PI;
  return COMPASS[(Math.round(((deg + 360) % 360) / 45) + 8) % 8];
}

/** Area-weighted centroid of a polygon. */
export function centroid(poly: readonly Vec2[]): Vec2 {
  let a = 0;
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, z0] = poly[i];
    const [x1, z1] = poly[(i + 1) % poly.length];
    const k = x0 * z1 - x1 * z0;
    a += k;
    cx += (x0 + x1) * k;
    cz += (z0 + z1) * k;
  }
  return a === 0 ? poly[0] : [cx / (3 * a), cz / (3 * a)];
}

// Small seeded random generator so the sample inventory is identical on every screen.
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(20261207);
let globalIdx = 0;

export const LAYOUTS: TowerLayout[] = TOWERS.map((def) => {
  const slots = TRACED_FLATS.filter((f) => f.block === def.id).sort((a, b) => a.slot - b.slot);
  const shapeCentres = slots.map((f) => centroid(f.shape));
  const units: Unit[] = [];
  const byFloor: Unit[][] = [[]];
  for (let floor = 1; floor <= FLOORS; floor++) {
    const row: Unit[] = [];
    slots.forEach((s, i) => {
      if (floor > s.topFloor) return;
      const [nx, nz] = s.outward;
      const r = rand();
      const pBooked = 0.2 + floor * 0.012;
      const defaultStatus: Status = r < pBooked ? 'booked' : r < pBooked + 0.1 ? 'hold' : 'available';
      const wy = floorY(floor) + SLAB + UNIT_HEIGHT / 2;
      const unit: Unit = {
        idx: globalIdx++,
        id: `${def.id}-${floor}${String(s.slot).padStart(2, '0')}`,
        tower: def.id,
        floor,
        slotNo: s.slot,
        type: s.type,
        slot: s,
        w: s.widthM,
        d: s.depthM,
        wx: shapeCentres[i][0],
        wy,
        wz: shapeCentres[i][1],
        nx,
        nz,
        rotation: Math.atan2(nx, nz),
        facing: facingOf(nx, nz),
        defaultStatus,
      };
      units.push(unit);
      row.push(unit);
    });
    byFloor.push(row);
  }
  const c = shapeCentres.reduce((acc, p) => [acc[0] + p[0] / slots.length, acc[1] + p[1] / slots.length], [0, 0]);
  const [vx, vz] = def.view;
  return {
    def,
    slots,
    units,
    byFloor,
    center: { x: c[0], z: c[1] },
    front: { x: vx, z: vz },
    right: { x: vz, z: -vx },
  };
});

export const UNITS: Unit[] = LAYOUTS.flatMap((l) => l.units);
export const LAYOUT_BY_ID = Object.fromEntries(LAYOUTS.map((l) => [l.def.id, l])) as Record<TowerId, TowerLayout>;
export const DEFAULT_STATUSES: Record<string, Status> = Object.fromEntries(UNITS.map((u) => [u.id, u.defaultStatus]));

export const STATUS_LABEL: Record<Status, string> = {
  available: 'Available',
  hold: 'On hold',
  booked: 'Booked',
};

export const STATUS_COLOR: Record<Status, string> = {
  available: '#4cc98f',
  hold: '#e0a43a',
  booked: '#d0534f',
};

export const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};
