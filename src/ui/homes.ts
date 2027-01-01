import { UNITS, type Status, type Unit } from '../data/project';
import type { Filters, Level } from '../store';

/** Floor bands: how buyers talk about height, instead of 18 separate floors. */
export const LEVELS: Record<Exclude<Level, 'all'>, { label: string; from: number; to: number }> = {
  low: { label: 'Floors 1–6', from: 1, to: 6 },
  mid: { label: 'Floors 7–12', from: 7, to: 12 },
  high: { label: 'Floors 13–18', from: 13, to: 18 },
};

/** Does this flat match what the buyer asked for? Used by the list, every count and the colours on the building. */
export function fits(u: Unit, f: Filters, statuses: Record<string, Status>) {
  if (f.type !== 'all' && u.type !== f.type) return false;
  if (f.tower !== 'all' && u.tower !== f.tower) return false;
  if (f.level !== 'all' && (u.floor < LEVELS[f.level].from || u.floor > LEVELS[f.level].to)) return false;
  return !f.onlyAvailable || statuses[u.id] === 'available';
}

export const findHomes = (f: Filters, statuses: Record<string, Status>) => UNITS.filter((u) => fits(u, f, statuses));

/** Free flats most like this one: same type, same block and side first, then nearest floor. */
export function similarHomes(u: Unit, statuses: Record<string, Status>, n = 3) {
  const cost = (v: Unit) => (v.tower === u.tower ? 0 : 20) + (v.facing === u.facing ? 0 : 4) + Math.abs(v.floor - u.floor);
  return UNITS.filter((v) => v.idx !== u.idx && v.type === u.type && statuses[v.id] === 'available')
    .sort((a, b) => cost(a) - cost(b))
    .slice(0, n);
}
