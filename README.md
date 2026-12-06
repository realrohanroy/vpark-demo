# V Park: Interactive Project Explorer (concept demo)

A web demo of a sales tool for under-construction projects: an aerial 3D view of the
project, a tower → floor → flat picker with live availability, flat details, a
"view from your balcony" camera, enquiries, and a sales console.

> **Concept demo, not an official Aashish Group product.** Building shape, flat layout and
> availability are placeholders until we have the builder's high-resolution brochure.
> Show it privately; don't publish it.

## Run it

```powershell
npm install
npm run dev
```

Then open http://localhost:5173. Add `?sales` to the address to start with the sales console open.

## Try the "live inventory" moment

1. Click **Sales console**, then **Open buyer screen in a new window**.
2. In the first window, open any flat and set it to **Booked**.
3. The buyer window recolors that flat instantly.

(For the demo this syncs between windows of the same browser. A real deployment would use a
shared database, such as Supabase, so every phone and kiosk updates.)

## Where things live

| File | What it holds |
|---|---|
| `src/data/project.ts` | **All project data**: towers, flats per floor, flat types, sizes, RERA, amenities. Edit this when the brochure arrives. |
| `src/store.ts` | App state: selection, filters, statuses, enquiries, cross-window sync |
| `src/scene/Towers.tsx` | 3D towers: every flat is a clickable block colored by status |
| `src/scene/Site.tsx` | Plot, landscaping, pool, roads, trees, neighbourhood |
| `src/scene/Scene.tsx` | Lighting (day/dusk) and camera moves |
| `src/ui/*` | Navigator, flat card, enquiry form, sales console |
| `src/data/interior2bhk.ts` | **2 BHK interior**: rooms, walls, doors and windows (in feet, traced from the builder's plan) and the walk-through spots |
| `src/tour/Interior.tsx` | The 3D flat: walls, floors, furniture, lights, view out of the windows |
| `src/tour/TourScene.tsx` | Walk-through camera, floor hotspots, dollhouse view, panorama hook |
| `src/tour/InteriorTour.tsx` | Walk-through screen: header, room list, minimap |

## 360° interior walk-through (2 BHK)

Open any 2 BHK flat and click **Walk through this home · 360°**. Drag to look around, click a circle on
the floor to walk there, or jump with the room list and the minimap. **Dollhouse** shows the whole flat
from above. Esc closes it.

It is a real-time 3D model built from the published plan, so it runs in any browser with no renders.
To go photoreal later, render one 360° equirectangular image per spot (Blender, Cycles) and set that
spot's `pano` URL in `NODES` (`src/data/interior2bhk.ts`): the panorama then replaces the live view there,
and the hotspots, minimap and dollhouse keep working.

## Placeholders to replace with real data

- Flats per floor and their order: `TOWERS[].north` / `.south` in `src/data/project.ts`
  (`R` = 1 RK, `B` = 2 BHK, `C` = lift/stair core)
- Tower positions and angles, flat widths and depths, floor-to-floor height
- North direction (currently assumed to be -Z in the scene), which drives "Facing"
- Flat statuses (currently generated sample data)
- 2 BHK wall positions (read from a low-resolution plan image), furniture and finishes
- The 1 RK interior is not modelled yet
- Next step: replace the block towers with a Blender model of the real facade, and photoreal panoramas for the walk-through.
