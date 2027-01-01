/**
 * V Park 2 BHK interior, traced from the builder's published 2 BHK plan
 * (aashishgroup.com/wp-content/uploads/2026/07/2.png, in public/vpark/plans/unit-2bhk.png).
 *
 * Units are FEET. Origin = top-left corner of the plan; x runs right, z runs down the plan.
 * The plan is drawn to scale and its printed sizes are CLEAR sizes, wall face to wall face. `clear` holds that
 * rectangle for every room with a printed size; WALLS are the centre lines around them.
 * `node blender/export_plan.mjs` checks that walls, clear rectangles and printed sizes agree.
 */

export const CEILING = 9.3; // clear height, ft (≈ 2.85 m)
export const EYE = 5.1; // eye height, ft (≈ 1.55 m)

export type FloorKind = 'tile' | 'bath' | 'deck' | 'ledge';
export type OpeningKind = 'window' | 'tall' | 'kwindow' | 'vent' | 'door' | 'mainDoor' | 'slider';

export const OPENING: Record<OpeningKind, { sill: number; head: number; glazed: boolean }> = {
  window: { sill: 2.5, head: 7.5, glazed: true },
  tall: { sill: 0.3, head: 8.0, glazed: true }, // floor-length window
  kwindow: { sill: 3.6, head: 7.0, glazed: true },
  vent: { sill: 6.5, head: 8.0, glazed: true },
  door: { sill: 0, head: 7.0, glazed: false },
  mainDoor: { sill: 0, head: 7.5, glazed: false },
  slider: { sill: 0, head: 7.5, glazed: true },
};

export interface Opening {
  o: number; // offset from wall start
  w: number; // width
  kind: OpeningKind;
}
export interface Wall {
  a: [number, number];
  b: [number, number];
  t: number; // thickness
  h?: number; // height (default CEILING); low walls are balcony parapets
  openings?: Opening[];
}

export interface Room {
  id: string;
  name: string;
  size?: string; // as printed on the plan
  rects: [number, number, number, number][]; // [x1, z1, x2, z2] of the floor, to the wall centre lines
  clear?: [number, number, number, number]; // usable space, wall face to wall face: this is what `size` measures
  floor: FloorKind;
  light?: [number, number]; // ceiling light position
}

export const ROOMS: Room[] = [
  { id: 'room2', name: 'Bedroom 2', size: "10'0\" × 12'0\"", rects: [[3.705, 0, 14.33, 12.595]], clear: [4.08, 0.375, 14.08, 12.375], floor: 'tile', light: [9.1, 6.3] },
  { id: 'passage', name: 'Dressing area', rects: [[8.83, 12.595, 14.33, 17.79]], floor: 'tile', light: [10.8, 15] },
  { id: 'toilet1', name: 'Toilet 1', size: "4'6\" × 7'0\"", rects: [[3.705, 12.595, 8.83, 20.065]], clear: [4.08, 12.815, 8.58, 19.815], floor: 'bath', light: [6.3, 16.3] },
  { id: 'toilet2', name: 'Toilet 2', size: "4'6\" × 7'0\"", rects: [[3.705, 20.065, 8.83, 27.535]], clear: [4.08, 20.315, 8.58, 27.315], floor: 'bath', light: [6.3, 23.8] },
  { id: 'kitchen', name: 'Kitchen', size: "5'5\" × 8'11\"", rects: [[14.33, 8.433, 20.227, 17.79]], clear: [14.58, 8.653, 20, 17.57], floor: 'tile', light: [17.6, 13.2] },
  {
    id: 'balcony',
    name: 'Balcony',
    size: "9'6\" × 6'0\"",
    rects: [
      [14.33, 2.013, 24.455, 8.433],
      [20.227, 8.433, 24.455, 14.41],
    ],
    clear: [14.58, 2.213, 24.08, 8.213],
    floor: 'deck',
    light: [19, 5.4],
  },
  {
    id: 'dining',
    name: 'Dining',
    size: "15'0\" × 9'0\"",
    rects: [
      [8.83, 17.79, 24.455, 27.535],
      [20.227, 14.41, 24.455, 17.79],
    ],
    clear: [9.08, 18.01, 24.08, 27.01],
    floor: 'tile',
    light: [15, 22.5],
  },
  { id: 'drawing', name: 'Drawing room', size: "11'1½\" × 10'8\"", rects: [[12.665, 27.535, 24.455, 38.13]], clear: [12.955, 27.09, 24.08, 37.755], floor: 'tile', light: [18.5, 32.6] },
  { id: 'room1', name: 'Bedroom 1', size: "12'0\" × 10'0\"", rects: [[0, 27.535, 12.665, 38.13]], clear: [0.375, 27.755, 12.375, 37.755], floor: 'tile', light: [6.4, 32.7] },
  { id: 'utility', name: 'Utility balcony', rects: [[0, 22.365, 3.705, 27.535]], floor: 'deck' },
  { id: 'odu', name: 'AC ledge', rects: [[0, 20.065, 3.705, 22.365]], floor: 'ledge' },
];

const OUT = 0.75; // outer wall
const MID = 0.5; // wall between rooms
const IN = 0.44; // partition
const PARAPET = 3.5;

export const WALLS: Wall[] = [
  // ---- outer walls (the sides shared with the neighbouring flats have no windows) ----
  { a: [3.705, 0], b: [14.33, 0], t: OUT, openings: [{ o: 0.96, w: 8.8, kind: 'tall' }] }, // Bedroom 2 window
  { a: [3.705, 0], b: [3.705, 27.38], t: OUT }, // ends flush with Bedroom 1's wall face
  { a: [0, 22.365], b: [0, 38.13], t: OUT },
  { a: [0, 38.13], b: [24.455, 38.13], t: OUT, openings: [{ o: 14.06, w: 3.43, kind: 'mainDoor' }] },
  { a: [24.455, 8.433], b: [24.455, 38.13], t: OUT },
  { a: [14.33, 0], b: [14.33, 17.79], t: MID, openings: [{ o: 2.8, w: 2.6, kind: 'slider' }] }, // Bedroom 2 → balcony
  // ---- balcony parapets ----
  { a: [14.33, 2.013], b: [24.28, 2.013], t: 0.4, h: PARAPET },
  { a: [24.28, 2.013], b: [24.28, 8.433], t: 0.4, h: PARAPET },
  { a: [0, 20.065], b: [3.705, 20.065], t: 0.4, h: PARAPET },
  { a: [0, 20.065], b: [0, 22.365], t: 0.4, h: PARAPET },
  { a: [0, 22.365], b: [3.705, 22.365], t: 0.3, h: PARAPET },
  // ---- partitions ----
  { a: [0, 27.535], b: [3.705, 27.535], t: IN, openings: [{ o: 0.5, w: 2.8, kind: 'slider' }] }, // Bedroom 1 → utility balcony
  { a: [3.705, 27.535], b: [12.665, 27.535], t: IN, openings: [{ o: 5.435, w: 2.92, kind: 'door' }] }, // Bedroom 1 door
  { a: [12.665, 27.535], b: [12.665, 38.13], t: 0.58 }, // Bedroom 1 | Drawing (TV wall)
  { a: [3.705, 12.595], b: [8.83, 12.595], t: IN },
  { a: [8.83, 12.595], b: [8.83, 20.065], t: MID, openings: [{ o: 0.57, w: 2.5, kind: 'door' }] }, // Toilet 1, from Bedroom 2
  { a: [3.705, 20.065], b: [8.83, 20.065], t: MID },
  { a: [8.83, 20.065], b: [8.83, 27.535], t: MID, openings: [{ o: 4.1, w: 2.5, kind: 'door' }] }, // Toilet 2 door
  { a: [8.83, 17.79], b: [16.81, 17.79], t: IN, openings: [{ o: 0.35, w: 3.05, kind: 'door' }] }, // Bedroom 2 door
  { a: [14.33, 8.433], b: [20.227, 8.433], t: IN, openings: [{ o: 0.95, w: 3.95, kind: 'kwindow' }] }, // Kitchen → balcony window
  { a: [20.227, 8.433], b: [20.227, 17.79], t: 0.455 },
  { a: [20.227, 14.41], b: [24.455, 14.41], t: 0.4, openings: [{ o: 0.3, w: 3.5, kind: 'slider' }] }, // Dining → balcony
];

/** Viewpoints of the walk-through, each with a photoreal 360° render. */
export interface TourNode {
  id: string;
  room: string;
  label: string;
  x: number;
  z: number;
  yaw: number; // radians, 0 = looking towards the top of the plan
  pitch?: number; // radians, negative looks down (small rooms, to take in the basin and WC)
  wide?: number; // degrees added to the lens where you cannot step back (the 4'6" toilets)
  via?: string; // a corner you only walk through (no button, no sign); the value is the room it belongs to
  inside?: string; // part of another room: from outside, its door carries that room's name
  pano?: string; // rendered equirectangular panorama (made by blender/build_2bhk.py)
}

// yaw: 0 looks to the top of the plan, +π/2 to the right, π to the bottom.
const P = (id: string) => `/vpark/panos/2bhk/${id}.jpg`;

// In the order you would show someone round; "Next" follows this list.
export const NODES: TourNode[] = [
  { id: 'entry', room: 'drawing', label: 'Entrance', x: 15.8, z: 36.5, yaw: 0.2, pano: P('entry') },
  { id: 'drawing', room: 'drawing', label: 'Drawing room', x: 15.3, z: 28.2, yaw: 2.3, pano: P('drawing') },
  { id: 'dining', room: 'dining', label: 'Dining', x: 18.9, z: 26.2, yaw: -0.85, pano: P('dining') },
  { id: 'kitchen', room: 'kitchen', label: 'Kitchen', x: 18.5, z: 16.7, yaw: -0.35, pano: P('kitchen') },
  { id: 'balcony', room: 'balcony', label: 'Balcony', x: 22.3, z: 8.8, yaw: -0.5, pano: P('balcony') },
  { id: 'lobby', room: 'dining', label: 'Lobby', x: 10.6, z: 26.2, yaw: 0, via: 'dining', pano: P('lobby') },
  { id: 'passage', room: 'passage', label: 'Dressing area', x: 10.7, z: 15.6, yaw: 0, inside: 'room2', pano: P('passage') },
  { id: 'room2', room: 'room2', label: 'Bedroom 2', x: 11.5, z: 11.1, yaw: -0.8, pano: P('room2') },
  { id: 'toilet1', room: 'toilet1', label: 'Toilet 1', x: 7.5, z: 14.9, yaw: -2.1, pitch: -0.36, wide: 16, pano: P('toilet1') },
  { id: 'toilet2', room: 'toilet2', label: 'Toilet 2', x: 7.5, z: 25.3, yaw: -1.0, pitch: -0.36, wide: 16, pano: P('toilet2') },
  { id: 'room1', room: 'room1', label: 'Bedroom 1', x: 10.5, z: 29.4, yaw: -2.45, pano: P('room1') },
];

/** Which spots you can walk between in a straight line, clear of walls and furniture. */
export const LINKS: [string, string][] = [
  ['entry', 'drawing'],
  ['drawing', 'dining'],
  ['dining', 'kitchen'],
  ['dining', 'balcony'],
  ['dining', 'lobby'],
  ['lobby', 'passage'],
  ['lobby', 'toilet2'],
  ['lobby', 'room1'],
  ['passage', 'room2'],
  ['passage', 'toilet1'],
];

export const PLAN_BOUNDS = { minX: 0, maxX: 24.455, minZ: 0, maxZ: 38.13 };
export const PLAN_CENTER = { x: 12.2, z: 19 };
