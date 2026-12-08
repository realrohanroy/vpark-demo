/**
 * V Park 2 BHK interior, traced from the builder's published 2 BHK plan
 * (aashishgroup.com/wp-content/uploads/2026/07/2.png).
 *
 * Units are FEET. Origin = top-left corner of the plan; x runs right, z runs down the plan.
 * Room sizes match the labels on the plan (e.g. Room-2 10'0" × 12'0", Dining 15'0" × 9'0").
 * Exact wall positions are read from a low-resolution image: refine with the brochure.
 */

export const CEILING = 9.3; // clear height, ft (≈ 2.85 m)
export const EYE = 5.1; // eye height, ft (≈ 1.55 m)

export type FloorKind = 'tile' | 'bath' | 'deck' | 'ledge';
export type OpeningKind = 'window' | 'kwindow' | 'vent' | 'door' | 'mainDoor' | 'slider';

export const OPENING: Record<OpeningKind, { sill: number; head: number; glazed: boolean }> = {
  window: { sill: 2.5, head: 7.5, glazed: true },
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
  rects: [number, number, number, number][]; // [x1, z1, x2, z2]
  floor: FloorKind;
  light?: [number, number]; // ceiling light position
}

export const ROOMS: Room[] = [
  { id: 'room2', name: 'Bedroom 2', size: "10'0\" × 12'0\"", rects: [[3.8, 0, 13.75, 12.6]], floor: 'tile', light: [8.8, 6.3] },
  { id: 'passage', name: 'Passage', rects: [[8.6, 12.6, 13.75, 18.5]], floor: 'tile', light: [11, 15.5] },
  { id: 'toilet1', name: 'Toilet 1', size: "4'6\" × 7'0\"", rects: [[3.8, 12.6, 8.6, 20.4]], floor: 'bath', light: [6.2, 16.5] },
  { id: 'toilet2', name: 'Toilet 2', size: "4'6\" × 7'0\"", rects: [[3.8, 20.4, 8.6, 27.4]], floor: 'bath', light: [6.2, 24] },
  { id: 'kitchen', name: 'Kitchen', size: "5'5\" × 8'11\"", rects: [[13.75, 8.75, 19.75, 18.5]], floor: 'tile', light: [16.8, 13.6] },
  {
    id: 'balcony',
    name: 'Balcony',
    rects: [
      [13.75, 3, 23.25, 8.75],
      [19.75, 8.75, 23.25, 14.25],
    ],
    floor: 'deck',
    light: [18.5, 5.8],
  },
  {
    id: 'dining',
    name: 'Dining',
    size: "15'0\" × 9'0\"",
    rects: [
      [8.6, 18.5, 23.25, 27.4],
      [19.75, 14.25, 23.25, 18.5],
    ],
    floor: 'tile',
    light: [14.5, 22.8],
  },
  { id: 'drawing', name: 'Drawing room', size: "11'11½\" × 10'8\"", rects: [[11.9, 27.4, 23.25, 38]], floor: 'tile', light: [17.6, 32.7] },
  { id: 'room1', name: 'Bedroom 1', size: "12'0\" × 10'0\"", rects: [[0, 27.4, 11.9, 38]], floor: 'tile', light: [6, 32.5] },
  { id: 'utility', name: 'Utility balcony', size: "3'7\" × 4'0\"", rects: [[0, 22.25, 3.8, 27.4]], floor: 'deck' },
  { id: 'odu', name: 'AC ledge', rects: [[0, 20.4, 3.8, 22.25]], floor: 'ledge' },
];

const OUT = 0.75; // outer wall
const IN = 0.4; // partition
const PARAPET = 3.5;

export const WALLS: Wall[] = [
  // ---- outer walls ----
  { a: [3.8, 0], b: [13.75, 0], t: OUT, openings: [{ o: 1.2, w: 7.5, kind: 'window' }] }, // Bedroom 2 window
  { a: [3.8, 0], b: [3.8, 20.4], t: OUT, openings: [{ o: 14.2, w: 1.6, kind: 'vent' }] },
  { a: [3.8, 20.4], b: [3.8, 27.4], t: 0.5, openings: [{ o: 1.2, w: 1.6, kind: 'vent' }] },
  { a: [0, 27.4], b: [0, 38], t: OUT, openings: [{ o: 2.0, w: 6.5, kind: 'window' }] }, // Bedroom 1 window
  { a: [0, 38], b: [23.25, 38], t: OUT, openings: [{ o: 13.6, w: 3.4, kind: 'mainDoor' }] },
  { a: [23.25, 14.25], b: [23.25, 38], t: OUT, openings: [{ o: 15.0, w: 7.5, kind: 'window' }] }, // Drawing window
  { a: [13.75, 0], b: [13.75, 18.5], t: 0.5 },
  // ---- balcony parapets ----
  { a: [13.75, 3], b: [23.25, 3], t: IN, h: PARAPET },
  { a: [23.25, 3], b: [23.25, 14.25], t: IN, h: PARAPET },
  { a: [0, 20.4], b: [3.8, 20.4], t: IN, h: PARAPET },
  { a: [0, 20.4], b: [0, 27.4], t: IN, h: PARAPET },
  { a: [0, 22.25], b: [3.8, 22.25], t: 0.3, h: PARAPET },
  // ---- partitions ----
  { a: [0, 27.4], b: [3.8, 27.4], t: 0.5, openings: [{ o: 0.5, w: 2.8, kind: 'slider' }] }, // Bedroom 1 → utility balcony
  { a: [3.8, 27.4], b: [11.9, 27.4], t: IN, openings: [{ o: 5.0, w: 2.8, kind: 'door' }] }, // Bedroom 1 door
  { a: [11.9, 27.4], b: [11.9, 38], t: 0.5 }, // Bedroom 1 | Drawing (TV wall)
  { a: [3.8, 12.6], b: [13.75, 12.6], t: IN, openings: [{ o: 5.4, w: 2.8, kind: 'door' }] }, // Bedroom 2 door
  { a: [8.6, 12.6], b: [8.6, 20.4], t: IN, openings: [{ o: 3.6, w: 2.3, kind: 'door' }] }, // Toilet 1 door
  { a: [3.8, 20.4], b: [8.6, 20.4], t: IN },
  { a: [8.6, 20.4], b: [8.6, 27.4], t: IN, openings: [{ o: 3.4, w: 2.3, kind: 'door' }] }, // Toilet 2 door
  { a: [13.75, 8.75], b: [19.75, 8.75], t: IN, openings: [{ o: 0.6, w: 2.6, kind: 'kwindow' }] }, // Kitchen → balcony window
  { a: [19.75, 8.75], b: [19.75, 18.5], t: IN },
  { a: [19.75, 14.25], b: [23.25, 14.25], t: IN, openings: [{ o: 0.25, w: 3.0, kind: 'slider' }] }, // Dining → balcony
  { a: [13.75, 18.5], b: [15.5, 18.5], t: IN },
];

/** Viewpoints of the walk-through, each with a photoreal 360° render. */
export interface TourNode {
  id: string;
  room: string;
  label: string;
  x: number;
  z: number;
  yaw: number; // radians, 0 = looking towards the top of the plan
  pano?: string; // rendered equirectangular panorama (made by blender/build_2bhk.py)
}

// yaw: 0 looks to the top of the plan, +π/2 to the right, π to the bottom.
const P = (id: string) => `/vpark/panos/2bhk/${id}.jpg`;

export const NODES: TourNode[] = [
  { id: 'entry', room: 'drawing', label: 'Entrance', x: 15.3, z: 36.2, yaw: 0.12, pano: P('entry') },
  { id: 'drawing', room: 'drawing', label: 'Drawing room', x: 19.9, z: 33.6, yaw: -1.0, pano: P('drawing') },
  { id: 'dining', room: 'dining', label: 'Dining', x: 18.0, z: 25.2, yaw: -0.75, pano: P('dining') },
  { id: 'kitchen', room: 'kitchen', label: 'Kitchen', x: 17.8, z: 17.9, yaw: -0.4, pano: P('kitchen') },
  { id: 'balcony', room: 'balcony', label: 'Balcony', x: 22.0, z: 9.0, yaw: -1.0, pano: P('balcony') },
  { id: 'passage', room: 'passage', label: 'Passage', x: 10.6, z: 17.4, yaw: 0, pano: P('passage') },
  { id: 'room2', room: 'room2', label: 'Bedroom 2', x: 12.3, z: 11.3, yaw: -0.85, pano: P('room2') },
  { id: 'toilet1', room: 'toilet1', label: 'Toilet 1', x: 7.0, z: 17.6, yaw: -1.15, pano: P('toilet1') },
  { id: 'room1', room: 'room1', label: 'Bedroom 1', x: 9.9, z: 29.4, yaw: -2.45, pano: P('room1') },
  { id: 'toilet2', room: 'toilet2', label: 'Toilet 2', x: 7.0, z: 25.0, yaw: -1.3, pano: P('toilet2') },
];

export const PLAN_BOUNDS = { minX: 0, maxX: 23.25, minZ: 0, maxZ: 38 };
export const PLAN_CENTER = { x: 11.6, z: 19 };
