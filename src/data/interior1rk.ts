import type { Room, TourNode, Wall } from './interior2bhk';

/**
 * V Park 1 RK interior (one room + kitchen), traced from the builder's published 1 RK plan
 * (aashishgroup.com/wp-content/uploads/2026/07/1.png).
 *
 * Units are FEET, same conventions as interior2bhk.ts: origin top-left of the plan, x right, z down.
 * The printed sizes are clear sizes, wall face to wall face (see `clear` and the check in export_plan.mjs).
 */

export const ROOMS: Room[] = [
  { id: 'room', name: 'Room', size: "10'0\" × 13'6\"", rects: [[5.57, 7.56, 16.14, 21.62]], clear: [5.765, 7.745, 15.765, 21.245], floor: 'tile', light: [10.8, 14.5] },
  { id: 'kitchen', name: 'Kitchen', size: "5'0\" × 10'0\"", rects: [[0, 11.08, 5.57, 21.62]], clear: [0.375, 11.245, 5.375, 21.245], floor: 'tile', light: [3.4, 16.2] },
  {
    id: 'balcony',
    name: 'Balcony',
    size: "10'6\" × 5'0\"",
    rects: [
      [0, 2.18, 11.065, 7.56],
      [0, 7.56, 5.57, 11.08],
    ],
    clear: [0.375, 2.375, 10.875, 7.375],
    floor: 'deck',
    light: [5.4, 5.2],
  },
  { id: 'toilet', name: 'Toilet', size: "4'6\" × 7'0\"", rects: [[11.065, 0, 16.14, 7.56]], clear: [11.265, 0.375, 15.765, 7.375], floor: 'bath', light: [13.5, 3.9] },
];

const OUT = 0.75;
const IN = 0.38;
const PARAPET = 3.5;

export const WALLS: Wall[] = [
  // ---- outer walls ----
  { a: [0, 2.18], b: [0, 21.62], t: OUT },
  { a: [0, 21.62], b: [16.14, 21.62], t: OUT, openings: [{ o: 6.78, w: 3.48, kind: 'mainDoor' }] },
  { a: [16.14, 0], b: [16.14, 21.62], t: OUT },
  { a: [11.065, 0], b: [16.14, 0], t: OUT, openings: [{ o: 0.95, w: 1.95, kind: 'vent' }] }, // toilet window
  { a: [11.065, 0], b: [11.065, 7.56], t: 0.39 }, // toilet | balcony
  // ---- balcony parapet ----
  { a: [0, 2.18], b: [11.065, 2.18], t: 0.39, h: PARAPET },
  // ---- partitions ----
  { a: [5.57, 7.56], b: [11.065, 7.56], t: IN, openings: [{ o: 0.2, w: 5.0, kind: 'slider' }] }, // Room → balcony
  { a: [11.065, 7.56], b: [16.14, 7.56], t: IN, openings: [{ o: 0.6, w: 2.4, kind: 'door' }] }, // Toilet door
  { a: [0, 11.08], b: [5.57, 11.08], t: 0.33, openings: [{ o: 0.55, w: 4.5, kind: 'slider' }] }, // Kitchen → balcony
  { a: [5.57, 7.56], b: [5.57, 21.62], t: 0.39, openings: [{ o: 9.13, w: 2.54, kind: 'door' }] }, // Room → kitchen
];

const P = (id: string) => `/vpark/panos/1rk/${id}.jpg`;

/** Walk-through spots. yaw: 0 looks to the top of the plan, +π/2 to the right, π to the bottom. */
export const NODES: TourNode[] = [
  { id: 'entry', room: 'room', label: 'Entrance', x: 8.5, z: 20.0, yaw: 0.35, pano: P('entry') },
  { id: 'room', room: 'room', label: 'Room', x: 10.4, z: 9.2, yaw: 2.9, pano: P('room') },
  { id: 'kitchen', room: 'kitchen', label: 'Kitchen', x: 4.0, z: 18.2, yaw: -0.3, pano: P('kitchen') },
  { id: 'balcony', room: 'balcony', label: 'Balcony', x: 9.4, z: 6.0, yaw: -0.75, pano: P('balcony') },
  { id: 'toilet', room: 'toilet', label: 'Toilet', x: 13.0, z: 6.4, yaw: 0.95, pitch: -0.34, wide: 16, pano: P('toilet') },
];

export const LINKS: [string, string][] = [
  ['entry', 'room'],
  ['entry', 'kitchen'],
  ['room', 'balcony'],
  ['room', 'toilet'],
];

export const PLAN_BOUNDS = { minX: 0, maxX: 16.14, minZ: 0, maxZ: 21.62 };
export const PLAN_CENTER = { x: 8.07, z: 10.8 };
