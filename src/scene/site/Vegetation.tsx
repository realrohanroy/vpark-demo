/**
 * All planting, instanced: palms (median, frontage, drop-off, courtyard, pool), broadleaf trees (site edges,
 * gardens, a dense green surround as in the aerial renders) and flowering shrubs (lavender, bougainvillea,
 * marigold yellow) in the gardens, on the courtyard deck and on Block C's roof.
 */
import { useMemo } from 'react';
import { Color, CylinderGeometry, DoubleSide, MeshStandardMaterial } from 'three';
import { STILT_HEIGHT } from '../../data/project';
import { SITE, type Vec2 } from '../../data/site';
import { glowsAtDusk } from '../materials';
import { inside } from '../prism';
import {
  alongEdges,
  blocked,
  circle,
  crownGeometry,
  DROP_OFF,
  palmCrownGeometry,
  palmTrunkGeometry,
  ROAD,
  ROOF_Y,
  scaleAbout,
  scatter,
  seeded,
  shrubGeometry,
  stairSpots,
  TERRACE_Y,
  trunkGeometry,
} from './geo';
import { Instances, type Inst } from './parts';

const mat = {
  trunk: new MeshStandardMaterial({ color: '#6b5540', roughness: 1 }),
  palmTrunk: new MeshStandardMaterial({ color: '#8b7b63', roughness: 1 }),
  frond: new MeshStandardMaterial({ roughness: 0.9, side: DoubleSide, flatShading: true }),
  crown: new MeshStandardMaterial({ roughness: 0.95, flatShading: true }),
  shrub: new MeshStandardMaterial({ roughness: 1, flatShading: true }),
  uplight: glowsAtDusk(new MeshStandardMaterial({ color: '#e9e1cf', emissive: '#ffd08a' }), 6),
};

// mostly greens, with muted lavender, bougainvillea pink and marigold
const SHRUB_COLOURS = ['#6f9a4c', '#5d8740', '#82a95a', '#6a8f47', '#78a052', '#5f8a44', '#9d8bbd', '#9a86bb', '#b97a98', '#c9b065'];
const SITE_BOX = (() => {
  const xs = SITE.boundary.map((p) => p[0]);
  const zs = SITE.boundary.map((p) => p[1]);
  return { x0: Math.min(...xs) - 12, x1: Math.max(...xs) + 12, z0: Math.min(...zs) - 12 };
})();

interface Palm {
  p: Vec2;
  y: number;
  h: number;
}
interface Tree {
  p: Vec2;
  y: number;
  s: number;
  c?: string;
}
interface Shrub {
  p: Vec2;
  y: number;
  s: number;
  c: string;
}

function plan() {
  const r = seeded(2026);
  const palms: Palm[] = [];
  const trees: Tree[] = [];
  const shrubs: Shrub[] = [];
  const shrub = (p: Vec2, y: number, s = 0.4 + r() * 0.35) => shrubs.push({ p, y, s, c: SHRUB_COLOURS[Math.floor(r() * SHRUB_COLOURS.length)] });
  const free = (p: Vec2) => !blocked(p);

  // road: palms on the median, between the street lights; shade trees beyond the far footpath
  for (let x = -684 + 16; x < 420; x += 32) if (x > -420) palms.push({ p: [x, ROAD.centre], y: 0.24, h: 7 + r() * 2 });
  for (let x = -600; x < 600; x += 13) trees.push({ p: [x + r() * 3, ROAD.far + 3.5], y: 0, s: 1.1 + r() * 0.5 });

  // front garden: a row of palms behind the fin wall, flowering trees and dense shrubs
  for (let x = SITE.boundary[0][0] + 3; x < SITE.boundary[1][0] - 2; x += 8.5) {
    const p: Vec2 = [x, ROAD.edge - 3.2];
    if (free(p)) palms.push({ p, y: 0, h: 8 + r() * 3 });
  }
  scatter(SITE.frontGarden, 7, r, free).forEach((p, i) => trees.push({ p, y: 0, s: i === 2 ? 0.9 : 1 + r() * 0.4, c: i === 2 ? '#b4573f' : undefined }));
  scatter(SITE.frontGarden, 170, r, free).forEach((p) => shrub(p, 0));
  scatter(SITE.featureGarden, 3, r, free).forEach((p) => palms.push({ p, y: 0, h: 7 + r() * 2 }));
  scatter(SITE.featureGarden, 60, r, free).forEach((p) => shrub(p, 0));

  // drop-off island: one tall palm in the middle, a ring of shrubs
  palms.push({ p: DROP_OFF.c, y: 0.46, h: 10 });
  circle(DROP_OFF.c, DROP_OFF.r - 1.3, 22).forEach((p) => shrub(p, 0.46, 0.55));
  circle(DROP_OFF.c, DROP_OFF.r - 3, 12).forEach((p) => shrub(p, 0.46, 0.7));

  // courtyard deck: lavender along its edges (not on the stair heads), palms along the drop-off side, a few trees
  const lawn = SITE.courtyardLawn as readonly Vec2[];
  const stairs = stairSpots().map((s) => s.p);
  alongEdges(lawn, 1.5, 0.7)
    .filter((p) => stairs.every((s) => Math.hypot(s[0] - p[0], s[1] - p[1]) > 2.4))
    .forEach((p) => shrub(p, STILT_HEIGHT));
  alongEdges(lawn, 5, 2.2, (a, b) => (a[1] + b[1]) / 2 > 18)
    .filter((p) => stairs.every((s) => Math.hypot(s[0] - p[0], s[1] - p[1]) > 3))
    .forEach((p) => palms.push({ p, y: STILT_HEIGHT, h: 6 + r() * 2 }));
  scatter(scaleAbout(lawn, 0.7), 4, r).forEach((p) => trees.push({ p, y: STILT_HEIGHT, s: 0.8 + r() * 0.3 }));

  // pool: palms around, shrubs at the edges of its lawn
  alongEdges(scaleAbout(SITE.pool, 1.75), 9).forEach((p) => {
    if (inside(p, SITE.boundary)) palms.push({ p, y: 0, h: 6 + r() * 3 });
  });
  alongEdges(scaleAbout(SITE.pool, 1.5), 1.8).forEach((p) => {
    if (inside(p, SITE.boundary) && r() < 0.7) shrub(p, 0.05);
  });

  // inside the compound wall (not the road side): shade trees with shrubs between
  alongEdges(SITE.boundary, 6.5, 2.6, (a, b) => !(a[1] > ROAD.edge - 1 && b[1] > ROAD.edge - 1)).forEach((p) => {
    if (free(p) && inside(p, SITE.boundary)) trees.push({ p, y: 0, s: 1 + r() * 0.5 });
  });
  alongEdges(SITE.boundary, 3.2, 1.3, (a, b) => !(a[1] > ROAD.edge - 1 && b[1] > ROAD.edge - 1)).forEach((p) => {
    if (free(p) && inside(p, SITE.boundary) && r() < 0.6) shrub(p, 0);
  });
  // the J.D.A. plot next door stays green
  scatter(SITE.jdaPlot, 12, r).forEach((p) => trees.push({ p, y: 0, s: 1.1 + r() * 0.5 }));

  // Block C roofs
  scatter(SITE.cRoofGarden, 22, r).forEach((p) => shrub(p, ROOF_Y, 0.45 + r() * 0.3));
  scatter(scaleAbout(SITE.cRoofGarden, 0.6), 2, r).forEach((p) => trees.push({ p, y: ROOF_Y, s: 0.6 }));
  alongEdges(scaleAbout(SITE.cSitOutTerrace, 0.92), 1.6).forEach((p) => {
    if (r() < 0.55) shrub(p, TERRACE_Y, 0.45);
  });

  // dense green surroundings, as in the aerial renders
  // denser close to the site, thinning out towards the haze
  for (let n = 0; n < 2600; n++) {
    const a = r() * Math.PI * 2;
    const d = 70 + 620 * Math.pow(r(), 1.5);
    const p: Vec2 = [10 + Math.cos(a) * d, Math.sin(a) * d];
    if (p[0] > SITE_BOX.x0 && p[0] < SITE_BOX.x1 && p[1] > SITE_BOX.z0 && p[1] < ROAD.far + 2) continue;
    if (p[1] > ROAD.edge - 2 && p[1] < ROAD.far + 2) continue;
    if (r() < 0.08) palms.push({ p, y: 0, h: 7 + r() * 4 });
    else trees.push({ p, y: 0, s: 1 + r() * 1.1 });
  }
  return { palms, trees, shrubs };
}

export function Vegetation() {
  const geo = useMemo(
    () => ({
      palmTrunk: palmTrunkGeometry(),
      palmCrown: palmCrownGeometry(),
      trunk: trunkGeometry(),
      crown: crownGeometry(),
      shrub: shrubGeometry(),
      uplight: new CylinderGeometry(0.22, 0.22, 0.06, 10),
    }),
    [],
  );
  const items = useMemo(() => {
    const { palms, trees, shrubs } = plan();
    const r = seeded(77);
    const col = new Color();
    const green = () => `#${col.setHSL(0.24 + r() * 0.07, 0.36 + r() * 0.16, 0.26 + r() * 0.1).getHexString()}`;
    return {
      palmTrunks: palms.map((t): Inst => ({ p: [t.p[0], t.y, t.p[1]], s: [1, t.h, 1], r: r() * 6 })),
      palmCrowns: palms.map((t): Inst => ({
        p: [t.p[0], t.y + t.h, t.p[1]],
        r: r() * 6.3,
        s: 0.85 + r() * 0.3,
        c: `#${col.setHSL(0.25 + r() * 0.04, 0.42, 0.3 + r() * 0.06).getHexString()}`,
      })),
      trunks: trees.map((t): Inst => ({ p: [t.p[0], t.y, t.p[1]], s: [t.s, 2.6 * t.s, t.s] })),
      crowns: trees.map((t): Inst => ({
        p: [t.p[0], t.y + 3.6 * t.s, t.p[1]],
        r: r() * 6.3,
        s: [2.2 * t.s, 1.8 * t.s, 2.2 * t.s],
        c: t.c ?? green(),
      })),
      shrubs: shrubs.map((t): Inst => ({ p: [t.p[0], t.y, t.p[1]], r: r() * 6.3, s: t.s, c: t.c })),
      // garden uplights at the foot of every palm inside the site (glow at dusk)
      uplights: palms
        .filter((t) => inside(t.p, SITE.boundary) || t.y > 0.3)
        .map((t): Inst => ({ p: [t.p[0] + 0.6, t.y + 0.04, t.p[1]] })),
    };
  }, []);

  return (
    <group>
      <Instances geometry={geo.palmTrunk} material={mat.palmTrunk} items={items.palmTrunks} />
      <Instances geometry={geo.palmCrown} material={mat.frond} items={items.palmCrowns} />
      <Instances geometry={geo.trunk} material={mat.trunk} items={items.trunks} />
      <Instances geometry={geo.crown} material={mat.crown} items={items.crowns} />
      <Instances geometry={geo.shrub} material={mat.shrub} items={items.shrubs} cast={false} />
      <Instances geometry={geo.uplight} material={mat.uplight} items={items.uplights} cast={false} receive={false} />
    </group>
  );
}
