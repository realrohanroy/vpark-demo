// Writes blender/plan.json from the tour's plan data, so Blender and the web tour share one source.
// Run from vpark-demo/:  node blender/export_plan.mjs
import { writeFileSync } from 'node:fs';
import * as plan from '../src/data/interior2bhk.ts';
import { FLOOR_HEIGHT, STILT_HEIGHT } from '../src/data/project.ts';

const { CEILING, EYE, OPENING, ROOMS, WALLS, NODES, PLAN_BOUNDS } = plan;
const out = { CEILING, EYE, OPENING, ROOMS, WALLS, NODES, PLAN_BOUNDS, FLOOR_HEIGHT, STILT_HEIGHT };
writeFileSync(new URL('./plan.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(`plan.json: ${WALLS.length} walls, ${ROOMS.length} rooms, ${NODES.length} spots`);
