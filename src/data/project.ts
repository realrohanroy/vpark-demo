/**
 * V Park (Aashish Group) — project configuration for the concept demo.
 *
 * FROM THE BUILDER'S PUBLIC WEBSITE (aashishgroup.com/vpark-by-aashish-group):
 *   - 3 towers, Basement + Stilt + Ground + 18 floors, ground floor = club
 *   - 1 RK (475.88 sq ft saleable) and 2 BHK (1048.20 sq ft saleable)
 *   - RERA, location, nearby landmarks, amenity list, plan images
 *
 * PLACEHOLDERS — replace once we have the high-resolution brochure:
 *   - flats per floor and their order in each tower (TOWERS[].north / .south)
 *   - flat widths/depths, tower positions and angles, floor-to-floor height
 *   - north direction (we assume north = -Z in the 3D scene)
 *   - every flat's status (generated sample data, not real availability)
 */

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
export const CORRIDOR = 2.4;
export const CORE = { width: 6, depth: 8 };
export const TOWER_TOP = PODIUM_HEIGHT + FLOORS * FLOOR_HEIGHT;

export interface UnitTypeInfo {
  id: UnitType;
  label: string;
  saleableSqft: number;
  width: number;
  depth: number;
  planUrl: string;
}

export const UNIT_TYPES: Record<UnitType, UnitTypeInfo> = {
  '1RK': {
    id: '1RK',
    label: '1 RK',
    saleableSqft: 475.88,
    width: 4.4,
    depth: 8.5,
    planUrl: 'https://aashishgroup.com/wp-content/uploads/2026/07/1.png',
  },
  '2BHK': {
    id: '2BHK',
    label: '2 BHK',
    saleableSqft: 1048.2,
    width: 7.4,
    depth: 11,
    planUrl: 'https://aashishgroup.com/wp-content/uploads/2026/07/2.png',
  },
};

export interface TowerDef {
  id: TowerId;
  name: string;
  x: number;
  z: number;
  rotation: number; // radians about Y
  /** Flats along the north side of the corridor, left to right. R = 1 RK, B = 2 BHK, C = lift/stair core */
  north: string;
  /** Flats along the south side of the corridor, left to right. */
  south: string;
}

// Layout roughly follows the shape of the typical floor plan on the builder's site:
// a short wing (A), a long central block (B) and an angled wing (C). PLACEHOLDER.
export const TOWERS: TowerDef[] = [
  { id: 'A', name: 'Tower A', x: -78, z: -6, rotation: 0, north: 'B R R B', south: 'B R C R B' },
  { id: 'B', name: 'Tower B', x: -4, z: 0, rotation: 0, north: 'B R B R C B R B R', south: 'R B R B C R B R B' },
  { id: 'C', name: 'Tower C', x: 66, z: 22, rotation: -0.55, north: 'B R C R B', south: 'B R R B' },
];

// ---- Derived layout ----

export interface Slot {
  kind: 'unit' | 'core';
  type?: UnitType;
  side: 'N' | 'S';
  x: number; // local centre
  z: number;
  w: number;
  d: number;
}

export interface Unit {
  idx: number; // global index
  id: string; // e.g. B-1207
  tower: TowerId;
  floor: number;
  slotNo: number;
  type: UnitType;
  side: 'N' | 'S';
  lx: number;
  lz: number;
  ly: number; // local centre height
  w: number;
  d: number;
  wx: number; // world centre
  wy: number;
  wz: number;
  nx: number; // world outward normal (facade direction)
  nz: number;
  rotation: number;
  facing: string;
  defaultStatus: Status;
}

export interface TowerLayout {
  def: TowerDef;
  slots: Slot[];
  units: Unit[]; // floor-major; index = instance id in the tower's mesh
  byFloor: Unit[][]; // [floor] -> units on that floor (index 0 unused)
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  center: { x: number; z: number }; // world centre of the footprint
  front: { x: number; z: number }; // world direction of the south facade
  right: { x: number; z: number }; // world direction of local +X
}

export const floorY = (floor: number) => PODIUM_HEIGHT + (floor - 1) * FLOOR_HEIGHT;

function tokenInfo(t: string) {
  if (t === 'C') return { kind: 'core' as const, w: CORE.width, d: CORE.depth };
  const type: UnitType = t === 'R' ? '1RK' : '2BHK';
  return { kind: 'unit' as const, type, w: UNIT_TYPES[type].width, d: UNIT_TYPES[type].depth };
}

function layoutRow(row: string, side: 'N' | 'S'): Slot[] {
  const tokens = row.split(/\s+/).filter(Boolean).map(tokenInfo);
  const length = tokens.reduce((s, t) => s + t.w, 0);
  let x = -length / 2;
  return tokens.map((t) => {
    const zOff = CORRIDOR / 2 + t.d / 2;
    const slot: Slot = { kind: t.kind, type: t.type, side, x: x + t.w / 2, z: side === 'N' ? -zOff : zOff, w: t.w, d: t.d };
    x += t.w;
    return slot;
  });
}

function toWorld(def: TowerDef, lx: number, lz: number) {
  const c = Math.cos(def.rotation);
  const s = Math.sin(def.rotation);
  return { x: def.x + lx * c + lz * s, z: def.z - lx * s + lz * c };
}

function dirToWorld(def: TowerDef, lx: number, lz: number) {
  const c = Math.cos(def.rotation);
  const s = Math.sin(def.rotation);
  return { x: lx * c + lz * s, z: -lx * s + lz * c };
}

const COMPASS = ['North', 'North-East', 'East', 'South-East', 'South', 'South-West', 'West', 'North-West'];
function facingOf(nx: number, nz: number) {
  // north = -Z (assumption), east = +X
  const deg = (Math.atan2(nx, -nz) * 180) / Math.PI;
  return COMPASS[(Math.round(((deg + 360) % 360) / 45) + 8) % 8];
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
  const slots = [...layoutRow(def.north, 'N'), ...layoutRow(def.south, 'S')];
  const unitSlots = slots.filter((s) => s.kind === 'unit');
  const bounds = {
    minX: Math.min(...slots.map((s) => s.x - s.w / 2)),
    maxX: Math.max(...slots.map((s) => s.x + s.w / 2)),
    minZ: Math.min(...slots.map((s) => s.z - s.d / 2)),
    maxZ: Math.max(...slots.map((s) => s.z + s.d / 2)),
  };
  const units: Unit[] = [];
  const byFloor: Unit[][] = [[]];
  for (let floor = 1; floor <= FLOORS; floor++) {
    const row: Unit[] = [];
    unitSlots.forEach((s, i) => {
      const slotNo = i + 1;
      const ly = floorY(floor) + SLAB + UNIT_HEIGHT / 2;
      const wp = toWorld(def, s.x, s.z);
      const n = dirToWorld(def, 0, s.side === 'N' ? -1 : 1);
      const r = rand();
      const pBooked = 0.2 + floor * 0.012;
      const defaultStatus: Status = r < pBooked ? 'booked' : r < pBooked + 0.1 ? 'hold' : 'available';
      const unit: Unit = {
        idx: globalIdx++,
        id: `${def.id}-${floor}${String(slotNo).padStart(2, '0')}`,
        tower: def.id,
        floor,
        slotNo,
        type: s.type!,
        side: s.side,
        lx: s.x,
        lz: s.z,
        ly,
        w: s.w,
        d: s.d,
        wx: wp.x,
        wy: ly,
        wz: wp.z,
        nx: n.x,
        nz: n.z,
        rotation: def.rotation,
        facing: facingOf(n.x, n.z),
        defaultStatus,
      };
      units.push(unit);
      row.push(unit);
    });
    byFloor.push(row);
  }
  const cLocal = { x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 };
  return {
    def,
    slots,
    units,
    byFloor,
    bounds,
    center: toWorld(def, cLocal.x, cLocal.z),
    front: dirToWorld(def, 0, 1),
    right: dirToWorld(def, 1, 0),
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
  available: '#2fa36b',
  hold: '#e0a43a',
  booked: '#d0534f',
};

export const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};
