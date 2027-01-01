import * as bhk from './interior2bhk';
import * as rk from './interior1rk';
import { CEILING, EYE, OPENING, type Room, type TourNode, type Wall } from './interior2bhk';
import { FLAT, FLAT_1RK } from './cityLayout';
import type { UnitType } from './project';

/** Everything the walk-through needs to know about one flat type. */
export interface FlatPlan {
  type: UnitType;
  rooms: Room[];
  walls: Wall[];
  nodes: TourNode[];
  nodeById: Record<string, TourNode>;
  links: [string, string][];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  center: { x: number; z: number };
  /** Where this flat stands in Tower B when you look out of its windows. */
  flat: typeof FLAT;
}

const make = (type: UnitType, p: typeof bhk | typeof rk, flat: typeof FLAT): FlatPlan => ({
  type,
  rooms: p.ROOMS,
  walls: p.WALLS,
  nodes: p.NODES,
  nodeById: Object.fromEntries(p.NODES.map((n) => [n.id, n])),
  links: p.LINKS,
  bounds: p.PLAN_BOUNDS,
  center: p.PLAN_CENTER,
  flat,
});

export const PLANS: Record<UnitType, FlatPlan> = {
  '2BHK': make('2BHK', bhk, FLAT),
  '1RK': make('1RK', rk, FLAT_1RK),
};
export { CEILING, EYE, OPENING, type Room, type TourNode, type Wall };
