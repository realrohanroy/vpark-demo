/**
 * V Park site and building, traced from the builder's published plans (public/vpark/plans/).
 *
 * The numbers live in plans.generated.ts, written by tools/plans/trace_plans.py. Change the script,
 * not the generated file. This module gives them types and a few helpers.
 *
 * WORLD FRAME (metres, same as src/data/project.ts):
 *   - Taken from the stilt plan (stilt.webp): +x runs to the right of that plan, +z runs down it, towards
 *     the main road (the 24 m "proposed zonal road" along the site's front). y is up; y = 0 is road level.
 *   - Origin: a point roughly under the middle of the building (stilt plan pixel TRACE.scale.originStiltPx).
 *   - North is NOT known: none of the plans has a north arrow. project.ts assumes north = -z.
 *
 * ACCURACY: the plans have no scale bar. The scale (±10 %) comes from the 2 BHK flat size and is checked
 * against driveway widths and the J.D.A. plot area printed on the stilt plan (see the script's header).
 * Positions between plans agree to about 1 m. Treat everything as indicative until the brochure arrives.
 *
 * WHAT THE PLANS SHOW (typical floor, floors 1–17):
 *   Block A (west wing): 7 × 1 RK.  Block B (central wing): 16 × 2 BHK.  Block C (east L): 10 × 2 BHK.
 *   = 33 flats per floor. On the 18th floor Block C keeps only 4 flats (the rest of its lower arm is a
 *   roof terrace), so 27 flats. 17 × 33 + 27 = 588 flats in total.
 */
import { TRACE } from './plans.generated.ts';

export type Vec2 = readonly [number, number];
export type BlockId = 'A' | 'B' | 'C';
export type ArmId = keyof typeof TRACE.arms;
export type PlanId = keyof typeof TRACE.planes;

/** Scale of the source drawings. */
export const PLAN_SCALE = TRACE.scale;

export interface PlanImage {
  id: PlanId;
  label: string;
  url: string;
  size: Vec2;
  /** Plan pixel (px, py) → world: x = a·px + b·py + c, z = d·px + e·py + f */
  affine: readonly [number, number, number, number, number, number];
  /** Which level the drawing shows, for placing it at the right height. */
  level: 'road' | 'club' | 'floor' | 'top' | 'roof';
}

const LABELS: Record<PlanId, [string, PlanImage['level']]> = {
  stilt: ['Stilt plan (site, road, gates)', 'road'],
  ground: ['Ground floor / club plan', 'club'],
  first: ['First floor plan', 'floor'],
  typical: ['Typical floor plan', 'floor'],
  top18: ['18th floor plan', 'top'],
  terrace: ['Terrace plan', 'roof'],
};

export const PLAN_IMAGES: PlanImage[] = (Object.keys(TRACE.planes) as PlanId[]).map((id) => {
  const p = TRACE.planes[id];
  return {
    id,
    label: LABELS[id][0],
    level: LABELS[id][1],
    url: p.url,
    size: p.size as unknown as Vec2,
    affine: p.affine as unknown as PlanImage['affine'],
  };
});

export function planToWorld(img: PlanImage, px: number, py: number): Vec2 {
  const [a, b, c, d, e, f] = img.affine;
  return [a * px + b * py + c, d * px + e * py + f];
}

export interface Arm {
  id: ArmId;
  block: BlockId;
  /** A point on the corridor's centre line, and the line's direction (unit vector, x/z). */
  origin: Vec2;
  dir: Vec2;
  angleDeg: number;
  corridorWidthM: number;
}

export const ARMS: Arm[] = (Object.keys(TRACE.arms) as ArmId[]).map((id) => ({ id, ...TRACE.arms[id] }) as Arm);

export interface TracedFlat {
  block: BlockId;
  arm: ArmId;
  /** -1 or +1: which side of the corridor (see the script's SLOTS). */
  side: -1 | 1;
  /** Order along the corridor on that side, from 0. */
  index: number;
  /** Flat number within its block, from 1, the same on every floor: A1–A7, B1–B16, C1–C10. */
  slot: number;
  type: '1RK' | '2BHK';
  /** Corners in world x/z: two on the corridor edge, then two on the outer facade (includes balconies). */
  quad: readonly Vec2[];
  /** The flat's own outline in world x/z (balconies and projecting rooms included), cut from the floor plate. */
  shape: readonly Vec2[];
  /** Unit vector from the corridor out through the flat's facade (x/z). */
  outward: Vec2;
  /** Highest floor this flat exists on (17 for most of Block C, else 18). */
  topFloor: number;
  widthM: number;
  depthM: number;
}

export const TRACED_FLATS = TRACE.flats as unknown as readonly TracedFlat[];

export interface Core {
  id: string;
  kind: 'lift' | 'stair' | 'lobby';
  block: BlockId;
  quad: readonly Vec2[];
}

export const CORES = TRACE.cores as unknown as readonly Core[];

/** Outline of the floor plate (outer edge, balconies included). Each entry is one closed polygon. */
export const FOOTPRINTS = TRACE.footprints as unknown as { typical: readonly (readonly Vec2[])[]; top18: readonly (readonly Vec2[])[] };

/**
 * Polygons for modelling the building (world x/z), each a closed outline:
 * commons = corridors, lobbies and stairwells left between the flats and the lift/stair cores (floors 1–17),
 * commons18 = the same on the 18th floor, slab / slab18 = floor plate grown ~0.2 m (slab edge),
 * stilt = floor plate shrunk ~1 m (the enclosed part of the stilt and ground floors).
 */
export const MASSES = TRACE.masses as unknown as Record<'commons' | 'commons18' | 'slab' | 'slab18' | 'stilt', readonly (readonly Vec2[])[]>;

export type SiteFeatureId = keyof typeof TRACE.site;

/**
 * Hand-traced site features (approximate), world x/z. Most are closed polygons. `roadEdge`, `entryGate` and
 * `exitGate` are two-point lines; `dropOff` is [centre, a point on the rim] of the turning circle.
 * Stilt plan (road level): roadEdge, boundary, jdaPlot, entry/exit gates, gatehouses, dropOff, pool, frontGarden,
 * featureGarden, basement ramps, multipurposeHall, shops. Ground (club) plan: courtyardLawn.
 * Terrace plan (roof): tennisCourt, pickleballCourt, court10, cRoofGarden, cSitOutTerrace (Block C's 18th-floor terrace).
 */
export const SITE = TRACE.site as unknown as Record<SiteFeatureId, readonly Vec2[]>;

/** Width of the main road, as printed on the stilt plan. */
export const ROAD_WIDTH = 24;

export const TRACE_SUMMARY = TRACE.summary;
