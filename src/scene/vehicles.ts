import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, ExtrudeGeometry, Shape, SphereGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { VehicleKind } from '../data/cityLayout';

/* Small low-poly vehicles facing +x. White parts take each vehicle's own paint colour; the rest stays dark. */

function paint(g: BufferGeometry, color: string) {
  const n = g.index ? g.toNonIndexed() : g;
  const c = new Color(color);
  const a = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) a.set([c.r, c.g, c.b], i);
  n.setAttribute('color', new BufferAttribute(a, 3));
  n.deleteAttribute('uv');
  return n;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string) => paint(new BoxGeometry(w, h, d).translate(x, y, z), c);
/** Side profile pushed out to a width, with softened edges. */
function profile(pts: [number, number][], width: number, c: string, bevel = 0.06) {
  const s = new Shape();
  pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  const g = new ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, steps: 1 });
  return paint(g.translate(0, 0, -width / 2 + bevel), c);
}
const wheels = (xs: number[], half: number, r: number) =>
  xs.flatMap((x) => [-1, 1].map((s) => paint(new CylinderGeometry(r, r, 0.2, 10).rotateX(Math.PI / 2).translate(x, r, s * half), '#17181a')));

const GLASS = '#1c262e';

export function vehicleGeometry(kind: VehicleKind): BufferGeometry {
  let parts: BufferGeometry[];
  if (kind === 'car')
    parts = [
      profile([[-1.9, 0.34], [1.9, 0.34], [1.92, 0.66], [1.1, 0.86], [-1.75, 0.92], [-1.94, 0.7]], 1.62, '#ffffff'),
      profile([[-1.55, 0.9], [1.02, 0.86], [0.42, 1.32], [-1.15, 1.36]], 1.4, GLASS),
      box(1.35, 0.06, 1.34, -0.38, 1.42, 0, '#ffffff'),
      box(0.05, 0.13, 1.3, 1.95, 0.64, 0, '#dfe5ea'),
      box(0.05, 0.13, 1.3, -1.97, 0.76, 0, '#8e1f1b'),
      ...wheels([-1.2, 1.25], 0.74, 0.31),
    ];
  else if (kind === 'auto')
    parts = [
      profile([[-1.25, 0.34], [1.1, 0.34], [1.3, 0.9], [0.95, 1.0], [0.5, 0.62], [-1.25, 0.95]], 1.24, '#2f7a46'),
      profile([[-1.3, 1.0], [-1.2, 1.66], [0.7, 1.7], [1.0, 1.05], [0.85, 1.05], [0.6, 1.58], [-1.05, 1.54], [-1.1, 1.0]], 1.24, '#e5b52c'),
      box(0.5, 0.5, 1.0, -0.6, 0.95, 0, '#2a2522'),
      ...wheels([-0.95], 0.56, 0.24),
      paint(new CylinderGeometry(0.24, 0.24, 0.14, 10).rotateX(Math.PI / 2).translate(1.05, 0.24, 0), '#17181a'),
    ];
  else if (kind === 'bus')
    parts = [
      profile([[-4.8, 0.5], [4.8, 0.5], [4.85, 2.0], [4.6, 3.0], [-4.8, 3.0]], 2.4, '#d9e3e6'),
      box(8.9, 0.85, 2.46, -0.1, 2.2, 0, GLASS),
      box(0.1, 1.2, 2.1, 4.84, 1.95, 0, GLASS),
      box(9.3, 0.3, 2.46, 0, 1.25, 0, '#c33a2c'),
      ...wheels([-3, 3.2], 1.1, 0.48),
    ];
  else
    parts = [
      box(1.1, 0.28, 0.24, 0, 0.62, 0, '#ffffff'),
      box(0.55, 0.1, 0.24, -0.35, 0.82, 0, '#17181a'),
      box(0.08, 0.5, 0.55, 0.52, 0.85, 0, '#33363a'),
      ...[-0.62, 0.62].map((x) => paint(new CylinderGeometry(0.28, 0.28, 0.1, 10).rotateX(Math.PI / 2).translate(x, 0.28, 0), '#17181a')),
      // rider
      box(0.26, 0.62, 0.42, -0.2, 1.18, 0, '#6a7f9c'),
      paint(new SphereGeometry(0.15, 8, 6).translate(-0.14, 1.62, 0), '#26221f'),
    ];
  const g = mergeGeometries(parts)!;
  g.computeVertexNormals();
  return g;
}

export const VEHICLE_KINDS: VehicleKind[] = ['car', 'auto', 'bus', 'bike'];
