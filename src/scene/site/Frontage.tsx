/**
 * The site's road frontage, as in aerial-front-dusk.jpg: a low white plinth wall with a rhythm of tall white
 * fins (uplit at dusk), gate pillars at the entry and exit, and the white gatehouses from the stilt plan.
 */
import { useMemo } from 'react';
import { MeshStandardMaterial } from 'three';
import { SITE, type Vec2 } from '../../data/site';
import { glowsAtDusk, unitBox } from '../materials';
import { centreOf, ROAD_EDGE } from './geo';
import { Instances, type Inst } from './parts';

const FRONT_Z = ROAD_EDGE - 0.2;
const X0 = SITE.boundary[0][0]; // the frontage runs from the J.D.A. plot to the east corner
const X1 = SITE.boundary[1][0];
const GATES = [SITE.entryGate, SITE.exitGate].map((g) => [Math.min(g[0][0], g[1][0]), Math.max(g[0][0], g[1][0])] as const);

const mat = {
  white: new MeshStandardMaterial({ color: '#f1efe9', roughness: 0.75 }),
  cap: new MeshStandardMaterial({ color: '#3d4045', roughness: 0.6 }),
  glass: new MeshStandardMaterial({ color: '#33404b', roughness: 0.2, metalness: 0.3, emissive: '#ffcf8a', emissiveIntensity: 0 }),
  uplight: glowsAtDusk(new MeshStandardMaterial({ color: '#e8e2d4', emissive: '#ffd9a0' }), 3),
};
glowsAtDusk(mat.glass, 0.9);

/** Wall spans between the gates, as [x0, x1]. */
function spans(): [number, number][] {
  let out: [number, number][] = [[X0, X1]];
  for (const [g0, g1] of GATES) {
    out = out.flatMap(([a, b]): [number, number][] => (g1 <= a || g0 >= b ? [[a, b]] : [[a, g0], [g1, b]]));
  }
  return out.filter(([a, b]) => b - a > 0.5);
}

export function Frontage() {
  const parts = useMemo(() => {
    const plinth: Inst[] = [];
    const fins: Inst[] = [];
    const lights: Inst[] = [];
    for (const [a, b] of spans()) {
      plinth.push({ p: [(a + b) / 2, 0.45, FRONT_Z], s: [b - a, 0.9, 0.35] });
      for (let x = a + 2.5; x < b - 1.5; x += 4.8) {
        fins.push({ p: [x, 1.7, FRONT_Z - 1.1], s: [1.3, 3.4, 0.3] });
        lights.push({ p: [x, 0.08, FRONT_Z - 0.75], s: [0.5, 0.08, 0.18] });
      }
    }
    const pillars: Inst[] = GATES.flatMap(([g0, g1]) => [g0 - 0.45, g1 + 0.45].map((x): Inst => ({ p: [x, 1.6, FRONT_Z], s: [0.9, 3.2, 0.9] })));
    const pillarCaps: Inst[] = pillars.map((p) => ({ p: [p.p[0], 3.25, p.p[2]], s: [1.05, 0.12, 1.05] }));
    return { plinth, fins, lights, pillars, pillarCaps };
  }, []);

  const houses = useMemo(() => {
    const centres = [SITE.gatehouse1, SITE.gatehouse2, SITE.gatehouse3].map((g) => centreOf(g as readonly Vec2[]));
    return {
      glass: centres.map((c): Inst => ({ p: [c[0], 1.55, c[1]], s: [2.8, 2.5, 2.8] })),
      plinth: centres.map((c): Inst => ({ p: [c[0], 0.15, c[1]], s: [3.4, 0.3, 3.4] })),
      roof: centres.map((c): Inst => ({ p: [c[0], 3.0, c[1]], s: [4.2, 0.3, 4.2] })),
      // slatted white screen on the road side
      slats: centres.flatMap((c) => [-1.2, -0.6, 0, 0.6, 1.2].map((dx): Inst => ({ p: [c[0] + dx, 1.55, c[1] + 1.5], s: [0.18, 2.6, 0.18] }))),
    };
  }, []);

  return (
    <group>
      <Instances geometry={unitBox} material={mat.white} items={parts.plinth} />
      <Instances geometry={unitBox} material={mat.white} items={parts.fins} />
      <Instances geometry={unitBox} material={mat.uplight} items={parts.lights} cast={false} />
      <Instances geometry={unitBox} material={mat.white} items={parts.pillars} />
      <Instances geometry={unitBox} material={mat.cap} items={parts.pillarCaps} />
      <Instances geometry={unitBox} material={mat.glass} items={houses.glass} />
      <Instances geometry={unitBox} material={mat.white} items={houses.plinth} />
      <Instances geometry={unitBox} material={mat.white} items={houses.roof} />
      <Instances geometry={unitBox} material={mat.white} items={houses.slats} />
    </group>
  );
}
