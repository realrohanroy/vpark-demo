/**
 * Site around the building, laid out from the traced stilt, ground and terrace plans (src/data/site.ts) and
 * styled after the builder's renders. The parts live in ./site: Road, Frontage, Amenities, Vegetation.
 * The streets and houses beyond it are in ./Neighbourhood.
 * Everything is generated in code (no model files), so it follows the plan data if the trace changes.
 */
import { useMemo } from 'react';
import { MeshStandardMaterial } from 'three';
import { STILT_HEIGHT } from '../data/project';
import { SITE, type Vec2 } from '../data/site';
import { Neighbourhood } from './Neighbourhood';
import { unitBox } from './materials';
import { prismGeometry } from './prism';
import { Amenities } from './site/Amenities';
import { Frontage } from './site/Frontage';
import { ROAD } from './site/geo';
import { Flat, Instances, noRaycast, type Inst } from './site/parts';
import { Road } from './site/Road';
import { Vegetation } from './site/Vegetation';

const BOUNDARY = SITE.boundary as readonly Vec2[];
export function Site() {
  return (
    <group>
      {/* site: paved driveways and parking around the podium, gardens, basement ramps */}
      <Flat poly={BOUNDARY} y={0.03} color="#b7b1a6" />
      <Flat poly={SITE.jdaPlot} y={0.03} color="#8fae72" />
      <Flat poly={SITE.frontGarden} y={0.05} color="#7fa862" />
      <Flat poly={SITE.featureGarden} y={0.05} color="#7fa862" />
      <Ramp poly={SITE.rampWest} />
      <Ramp poly={SITE.rampEast} />

      <CourtyardDeck />
      <CompoundWall />
      <Road />
      <Frontage />
      <Amenities />
      <Vegetation />
      <Neighbourhood around="site" />
    </group>
  );
}

/** Basement ramp: dark concrete with low side walls. */
function Ramp({ poly }: { poly: readonly Vec2[] }) {
  const walls = useMemo(() => {
    const [a, b, c, d] = poly;
    // long sides are a→b and c→d
    return [
      [a, b],
      [c, d],
    ].map(([p, q]): Inst => {
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      return { p: [(p[0] + q[0]) / 2, 0.5, (p[1] + q[1]) / 2], r: Math.atan2(-(q[1] - p[1]), q[0] - p[0]), s: [len, 1, 0.3] };
    });
  }, [poly]);
  return (
    <group>
      <Flat poly={poly} y={0.06} color="#6f6b66" />
      <Instances geometry={unitBox} material={wallMaterial} items={walls} />
    </group>
  );
}

/** The raised garden between Blocks B and C, on the stilt parking's roof (from the ground floor plan). */
function CourtyardDeck() {
  const geo = useMemo(() => prismGeometry(SITE.courtyardLawn, STILT_HEIGHT), []);
  return (
    <group>
      {/* grey retaining walls, as in porch.jpg */}
      <mesh geometry={geo} castShadow receiveShadow raycast={noRaycast}>
        <meshStandardMaterial color="#8e8c88" roughness={0.9} />
      </mesh>
      <Flat poly={SITE.courtyardLawn} y={STILT_HEIGHT + 0.02} color="#78a65a" />
    </group>
  );
}

const wallMaterial = new MeshStandardMaterial({ color: '#e4e1da', roughness: 0.9 });

/** Compound wall along the sides and back of the site (the road side has the fin wall, see Frontage). */
function CompoundWall() {
  const h = 2.4;
  const t = 0.3;
  const pieces = useMemo(() => {
    const out: Inst[] = [];
    for (let i = 0; i < BOUNDARY.length; i++) {
      const a = BOUNDARY[i];
      const b = BOUNDARY[(i + 1) % BOUNDARY.length];
      if (a[1] > ROAD.edge - 0.5 && b[1] > ROAD.edge - 0.5) continue; // frontage
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      out.push({ p: [(a[0] + b[0]) / 2, h / 2, (a[1] + b[1]) / 2], r: Math.atan2(-(b[1] - a[1]), b[0] - a[0]), s: [len + t, h, t] });
    }
    return out;
  }, []);
  return <Instances geometry={unitBox} material={wallMaterial} items={pieces} />;
}
