# V Park: Interactive Project Explorer (concept demo)

A browser demo we will pitch to builders: a 3D aerial view of a housing project, a flat finder with live
availability, a view from each balcony, a site-visit form, a sales console, and **360° walk-throughs of
the 2 BHK and the 1 RK flat**.

It is built for **V Park by Aashish Group** (Sirsi Road, Jaipur, RERA RAJ/P/2026/5154) using only
their public marketing material.

> **Keep it private.** This is a *concept demo, not an official Aashish Group product*. Don't
> publish it, post it, or share a public link until the builder agrees. The disclaimer and RERA
> number must stay on screen. Flat statuses are sample data. See `docs/DEMO-PLAN.md`, section 8.

**Current focus for the team:** make the interiors look photoreal, then polish the demo as a whole.

---

## Contents

1. [Run it](#1-run-it)
2. [What's built](#2-whats-built)
3. [Assets: what is in this repo and what isn't](#3-assets-what-is-in-this-repo-and-what-isnt)
4. [Photoreal interiors: how to work on them](#4-photoreal-interiors-how-to-work-on-them)
5. [Working on the rest of the demo](#5-working-on-the-rest-of-the-demo)
6. [Code map](#6-code-map)
7. [Team workflow](#7-team-workflow)
8. [Known gaps and backlog](#8-known-gaps-and-backlog)

---

## 1. Run it

Needs **Node.js 22 or newer** and Git.

```bash
git clone https://github.com/realrohanroy/vpark-demo.git
cd vpark-demo
npm install
npm run dev          # http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload on port 5173 |
| `npm run build` | Type-check, then build into `dist/`. **Must pass before you open a PR.** |
| `npm run preview` | Serve the built `dist/` locally |

Useful URLs:

- `http://localhost:5173/`: the buyer screen
- `http://localhost:5173/?sales`: opens with the sales console showing

## 2. What's built

| Module | Where to find it | State |
|---|---|---|
| Aerial view, day / dusk | Opening screen | Working. Building and plot traced from the published plans; scale is an estimate (±10 %) |
| Flat finder: type, block and floor filters with live counts, list or floor chart | **See available homes**, a block's label, or click any flat | Working. 33 flats per floor, from the plans; flat numbering is ours until we get the brochure |
| Flat card: picture, facts, plan, similar homes if it is taken, WhatsApp share | Click a flat | Working. No prices yet |
| View from the balcony | Flat card → **See the view from this balcony** | Working. The neighbourhood is simplified |
| Photos, amenities, what is nearby | **Photos & amenities** | Working. The builder's own renders |
| Sales console and "live inventory" | **Sales team** (phones: at the end of Photos) | Working. Syncs between windows of the **same browser** only |
| Site-visit form | Flat card or walk-through | Working. Saved in the browser only, nothing is sent |
| **360° walk-through, 2 BHK and 1 RK** | **Walk inside** on the first screen or on a flat card | Working: **photoreal 360° panorama at every spot** (rendered in Blender), walking between rooms with the same photos, room sizes on the walls, and Dollhouse |

Why the first screen looks the way it does, and how to test it with buyers: [`docs/UX-RESEARCH.md`](docs/UX-RESEARCH.md).

**Try the "live inventory" moment:** open **Sales team**, click **Open buyer screen in a new
window**, then set any flat to **Booked** in the first window. The buyer window recolors that flat
instantly.

**Walk-through controls:** drag to look around and click a room sign to walk there. **Next room** goes
round the whole flat in order, **Back** retraces your steps, and the room list or the small plan walks
you to any room. Keys: ↑ forward, ↓ back, ← → turn. Scroll or pinch to zoom. **Show on walls** draws
the room's printed length and width in place. **Dollhouse** shows the whole flat from above. Esc closes
the tour.
A press made during a walk is kept: the walk speeds up, then the next one starts (a double-click still moves one room).

## 3. Assets: what is in this repo and what isn't

### 3.1 Builder material: in the repo, under `public/vpark/`

Every plan and render on the builder's V Park page is included (30 files, about 6 MB). Each file's
original URL is listed in [`docs/assets/vpark-sources.md`](docs/assets/vpark-sources.md).

| Folder | What's in it | Use it for |
|---|---|---|
| `public/vpark/plans/` | `unit-1rk.png`, `unit-2bhk.png` (700 × 420, low-res), plus the basement, stilt, ground, first, typical, 18th-floor and terrace plans and the building-levels section | The flat card shows the unit plans. The 2 BHK plan is what `src/data/interior2bhk.ts` was traced from. Floor plans: flats per floor, cores, corridors |
| `public/vpark/renders/interior/` | `2bhk-hall-1..3.jpg`, `2bhk-room-angle-1/2.jpg`, `2bhk-room-type-2.jpg` | **The look to match** for photoreal interiors (section 4.4) |
| `public/vpark/renders/exterior/` | `aerial-top-dusk.jpg`, `aerial-front-dusk.jpg`, `facade-sunset.jpg`, `distant-view.jpg`, `porch.jpg`, `rooftop.jpg`, `swimming-pool.jpg` | Real tower massing, facade, podium, landscaping, rooftop court, pool |
| `public/vpark/renders/amenities/` | Gym, indoor games, kids' play, multipurpose hall, senior wellness hub, pool, yoga studio | The Photos & amenities panel (shown as light copies from `public/vpark/web/`) |

> **Copyright: Aashish Group.** These are the builder's own marketing files. Use them only inside
> this private demo, and don't publish them or reuse them elsewhere (see `docs/DEMO-PLAN.md`,
> section 8). The V Park logo was deliberately not copied.

**Still missing:** the **high-res brochure PDF**, with exact dimensions, flats per floor, tower names
and north direction. Request it via the "Request Brochure" WhatsApp button on
https://aashishgroup.com/vpark-by-aashish-group/. This is the most important missing item. The unit
plans above are too low-res to read room dimensions.

### 3.2 Generated by code (no files)

| What you see | Where it comes from |
|---|---|
| Building and site | Generated in code from the traced plans: `src/scene/Towers.tsx`, `src/scene/Site.tsx`, `src/scene/site/` |
| Neighbourhood (streets, shops, houses, temple, hills, parked vehicles) | Layout in `src/data/cityLayout.ts`, drawn by `src/scene/Neighbourhood.tsx` with instancing. It is invented, not a survey of Bindayaka |
| Trees and indoor plants | Branching (fractal) plants with alpha-cut leaves: `src/scene/flora.ts`, `src/tour/soft.tsx` |
| Interior walls, doors, windows, furniture | Shapes built in `src/tour/Interior.tsx` from the numbers in `src/data/interior2bhk.ts` and `interior1rk.ts` |
| Floor tiles, marble, wood, fabric weave, rugs | Drawn on a canvas in `src/tour/textures.ts` |
| Sky and lighting | Shader sky in `src/scene/SkyDome.tsx` and drei's `RoomEnvironment`, no HDRI files |

There are no 3D model, HDRI or PBR texture files yet.

### 3.3 Where new assets should go

```
public/                      # served as-is at the site root by Vite
  vpark/                     #   builder material (see 3.1); don't edit, add new versions alongside
  vpark/panos/2bhk/<id>.jpg  #   our 360° renders (made by blender/build_2bhk.py), e.g. /vpark/panos/2bhk/entry.jpg
  vpark/panos/1rk/<id>.jpg
  vpark/thumbs/<type>.jpg    #   crops of those renders for the first screen and flat card
  vpark/web/*.webp           #   light copies the site shows; remake with `python tools/images/web_images.py`
  models/                    #   .glb furniture or building models
  textures/                  #   PBR texture sets (1K–2K, .jpg/.webp)
docs/assets/CREDITS.md       # source and licence of every third-party asset
```

- **Large files:** keep `.blend` files, raw EXR renders and the brochure PDF on the team drive, not
  in git. If panoramas and models start to add up (more than about 50 MB), set up Git LFS first:
  `git lfs install` then `git lfs track "public/vpark/panos/**" "public/models/**"`, and commit
  `.gitattributes`.
- **Licences:** use only assets we are allowed to use, for example CC0 from
  [Poly Haven](https://polyhaven.com) and [ambientCG](https://ambientcg.com), or paid assets with a
  commercial licence. Record each one in `docs/assets/CREDITS.md`.
- **Builder material:** when new files arrive (for example the brochure), keep the brochure PDF on the
  team drive. Add any images you use to `public/vpark/` and list them in
  `docs/assets/vpark-sources.md`.

## 4. Photoreal interiors: how to work on them

Each walk-through is a live three.js model with a rendered panorama on top at every spot. There are two
ways to make it look better, and they combine well.

| | A. Rendered 360° panoramas (recommended first) | B. Upgrade the live 3D model |
|---|---|---|
| Result | Photoreal at each spot (11 in the 2 BHK, 5 in the 1 RK) and while walking between them | Better Dollhouse, and a better fallback while photos load |
| Tools | Blender (Cycles) | three.js materials, `.glb` models, PBR textures |
| Effort | Model the flat once, then one render per spot | Ongoing tuning, and every device has to run it |
| Code changes | Almost none: one URL per spot | Edits in `src/tour/Interior.tsx` |

The demo plan's quality bar is the Convrse.ai tour on Shalimar Evara Heights: aim for at least that.

### 4.1 How the interior is described in code

Everything is in **`src/data/interior2bhk.ts`** and **`src/data/interior1rk.ts`** (same format), in **feet**.
`src/data/plans.ts` puts the two together for the tour. For the 2 BHK:

- **Origin** is the top-left corner of the 2 BHK plan image (`public/vpark/plans/unit-2bhk.png`).
  **x** runs right and **z** runs *down* the plan. The flat covers x 0–24.5 and z 0–38.1.
- `CEILING` = 9.3 ft (≈ 2.85 m) and `EYE` = 5.1 ft (≈ 1.55 m) camera height.
- `ROOMS`: room rectangles with their floor type and ceiling-light position. `size` is the label
  printed on the plan, and `clear` is the same space measured wall face to wall face.
  `node blender/export_plan.mjs` stops with an error if the two, or the walls, disagree.
- `WALLS`: centre lines from `a` to `b` with thickness `t`. The optional `h` is a low wall (balcony
  parapet). `openings` are measured along the wall from `a`: `o` is the offset and `w` the width.
  `OPENING` sets the sill and head heights for each kind of opening.
- `NODES`: the walk-through spots. Each has a position (`x`, `z`), the starting direction `yaw`
  (0 = towards the top of the plan, +π/2 = right, π = down) and an optional `pano`. A spot with `via`
  is only walked through (the 2 BHK lobby): it needs a panorama but has no button.
- `LINKS`: which spots you can walk between in a straight line. The export checks that no link crosses
  a wall. Every walk, sign and **Back** step is worked out from these (`src/tour/route.ts`).

> The main 3D scene (`src/scene/*`, `src/data/project.ts`) is in **metres**. The interior is in
> **feet**. Don't mix them up.

The walls were traced from a low-resolution plan and then set so that every room matches its printed
size. Wall thickness, door positions and the ceiling height are still estimates. When the brochure
arrives, correct `WALLS` and `ROOMS` first. Everything else (walls, floors, minimap, which circles
can see each other) is rebuilt from those numbers.

### 4.2 Path A: render a panorama for every spot

This is **built and scripted**. `blender/build_2bhk.py` builds either flat in Blender from the same
plan data the tour uses, dresses it to match the builder's renders, and renders one 360° panorama per
spot into `public/vpark/panos/<2bhk or 1rk>/<spot-id>.jpg`. Each spot in `NODES` points at its file with `pano`.

**Rebuild and re-render** (from `vpark-demo/`, Blender 5.3 or newer, no add-on needed):

```bash
node blender/export_plan.mjs        # writes plan.json, plan-1rk.json and city.json (git-ignored): run this first,
                                    # and again after editing an interior*.ts file or cityLayout.ts
blender -b --factory-startup -P blender/build_2bhk.py -- --preview --nodes drawing,dining   # quick look
blender -b --factory-startup -P blender/build_2bhk.py -- --nodes all                        # final panoramas, 2 BHK
blender -b --factory-startup -P blender/build_2bhk.py -- --flat 1rk --nodes all             # final panoramas, 1 RK
```

- **Quick looks** go to `blender/out/previews/` (git-ignored), at 1536 px. Finals are 3072 × 1536 JPEGs.
- **The `.blend`** is saved to `blender/out/vpark_2bhk.blend` on every run. Open it to tweak by hand,
  but put lasting changes into the script, because the script rebuilds the scene from scratch.
- **Options:** `--samples N` (default 40, denoised), `--exposure E`, `--floor N` (view out of the
  windows; default 8th floor), `--no-city` (faster look at the furniture), `--skip-existing` (resume a
  stopped batch), `--out DIR`, `--device CPU|CUDA|OPTIX`. The full list is at the top of the script.
- **Small fixes without a full render:** `--patches FILE` renders only vertical strips of a view, and
  `blender/patch_panos.py` blends them in. Use it after a small change, and to hide the faint line where a
  panorama's left and right edges meet: `{"dining": [[180, 10]]}` is a 20° strip over that line.

**What the script does** (and where to change it):

| Part | Function | Notes |
|---|---|---|
| Walls, openings, glass, door frames | `build_walls()`, `opening()`, `solid()` | Straight from `WALLS` / `OPENING`, same maths as `wallFrame()` in `Interior.tsx`. `solid()` joins overlapping boxes into one watertight mesh: overlapping faces render as black patches |
| Floors, ceiling, drawing/dining false ceiling + LED cove | `build_floors_ceiling()`, `bulkheads()` | |
| Furniture | `furniture()`, `furniture_1rk()` | **Same positions as `Furniture2BHK()` and `Furniture1RK()` in `src/tour/Interior.tsx`.** Move both together |
| Cushions, mattress, duvet, throws | `soft_mesh()`, `duvet()`, `fabric(wrinkle=…)` | Modelled pillow shapes, plus true displacement in the material for folds and creases |
| Materials | `build_materials()` | Procedural PBR, no texture files: tile, marble, wood (grain follows each piece), woven fabric, rugs, terrazzo, glass |
| Plants | `vpark_plants.py`, `grow()` | Fractal branching; leaves are cards cut out by an alpha mask; copies are instances that share one mesh |
| Lights | `build_lights()`, `build_world()` | Large soft downlights, LED coves, pendant, bedside lamps; physical sky and a slightly enlarged sun for soft shadow edges; window light portals |
| Outside | `vpark_city.py`, `build_outside()` | The same neighbourhood as the web aerial view, at the real height of the chosen floor |
| Panorama camera | `setup_render()` | Equirectangular, at `(x, EYE, z)`, rotation (90°, 0°, 90°) so the image centre faces plan −x, matching `PanoSphere`. Exposure per spot is in `OPEN_UP` |

**In the web tour:** when the camera stops at a spot, its photo covers the live model. While walking,
`src/tour/Projection.ts` paints the live model with the photos from both ends of the stretch, so the
room keeps its real depth. The live furniture must therefore stand exactly where the Blender furniture
does. Panoramas of the next rooms are preloaded, and only the last seven (four on phones) stay in GPU
memory.

**Hardware: important.** Blender 5.3 needs **NVIDIA driver 580 or newer** for GPU rendering. The main
dev PC has driver 555.99, so Cycles falls back to the CPU (Ryzen 5 5600H). A full 3072 × 1536 panorama then
takes about 7 minutes at `--samples 16`, which is how the current images were made (all 16 views: about
1 h 45 min). Close memory-heavy programs first: Blender crashes with "Malloc returns null" when the PC runs
out of memory, so render one spot per Blender run. After updating the driver, add `--device CUDA` (GTX cards) to use the GPU.

**Next steps for realism**, in the order that pays off most:

1. **Real texture sets** (floor tile, fabric, wood) from Poly Haven or ambientCG (CC0), loaded in
   `build_materials()` instead of the procedural ones.
2. **Real furniture models** (CC0 `.glb`/`.blend`) placed at the `furniture()` positions.
3. **Door leaves, switches, sheers and more decor:** the small things the builder's renders have.
4. **Higher samples** (`--samples 256`) for the hero rooms once the GPU works.

### 4.3 Path B: improve the live 3D model

- **Materials:** in `useMaterials()` in `src/tour/Interior.tsx`. Swap a procedural texture for a real
  one by loading it from `public/textures/...` (for example with drei's `useTexture`). Set the
  texture to repeat in world feet, as `Floor` already does for tiles.
- **Furniture:** made of boxes and cylinders in `Furniture2BHK()` and `Furniture1RK()`. Replace pieces with `.glb` models from
  `public/models/` (drei `useGLTF`). Position them in feet, using the same coordinates as the plan.
- **Lighting:** `Lighting()` in `src/tour/TourScene.tsx` (sun through the windows, soft
  environment light) and `RoomLights()` in `Interior.tsx` (one ceiling light per room plus the
  dining pendant). Baked lightmaps from Blender give the biggest jump in realism.
- **Performance budget:** builders' phones and office laptops are weak. Aim for textures at 1K–2K,
  compressed (`.webp`, or KTX2 later), and no new real-time shadow-casting lights. Check that the
  tour still feels smooth on a mid-range phone.

### 4.4 The look to match

Open the builder's own renders in **`public/vpark/renders/interior/`** (three hall views and three
2 BHK room views) and keep them next to your work.

What they show: greige or light-grey walls, a **marble TV panel with a floating grey TV unit**, a
light-grey vitrified floor, **cove and recessed ceiling lights**, a **pendant over a round dining
table**, grey and beige armchairs, and a **round marble coffee table**. Warm, bright, "premium but
attainable". Keep the Indian context: a modular kitchen with a chimney, Indian-style bathrooms, and
balcony planters.

A good first goal: at the drawing-room and dining spots, our panorama should look like it belongs
in the same brochure as `2bhk-hall-1.jpg`.

## 5. Working on the rest of the demo

- **Project data:** `src/data/project.ts` holds the three blocks, flat types and areas,
  floor-to-floor height and the north direction (assumed to be −Z). Update it from the brochure.
- **Statuses** are generated sample data (seeded random). The sales console can change them.
- **Traced plans (exterior groundwork):** `tools/plans/trace_plans.py` ties every plan image to one site
  frame in metres and writes `src/data/plans.generated.ts`. `src/data/site.ts` wraps it with types: building
  outline, all 33 flats per floor (A: 7 × 1 RK, B: 16 × 2 BHK, C: 10 × 2 BHK; only 4 of Block C's flats on
  the 18th floor, so 588 flats in total), lift/stair cores, and the main site features (road, gates,
  drop-off, pool, J.D.A. plot, ramps, roof courts). The scale is an estimate (±10 %), explained at the top
  of the script. Rerun it with `python tools/plans/trace_plans.py --check` (needs `numpy` and
  `opencv-python`) after editing its control points or flat boundaries. **To check it in the app,** open
  `http://localhost:5173/?plans`: P steps through the plans laid into the scene at their own height, O
  toggles the traced outlines.
- **Real facade:** for more detail, replace the generated building in `src/scene/Towers.tsx` with a Blender model of the
  real building. Keep one clickable shape per flat, named like `TB_F12_U01`, as in
  `docs/DEMO-PLAN.md`. Work from `public/vpark/renders/exterior/` and `public/vpark/plans/`.
- **Sync and leads:** state and cross-window sync are in `src/store.ts` (localStorage +
  BroadcastChannel). A real version needs a shared backend, such as Supabase, so phones and kiosks
  stay in sync and leads reach the builder.
- **Look and feel:** all styles are in `src/styles.css`, with colours as CSS variables at the top.

**5-minute pitch flow:** aerial view at dusk → pick Block B → 12th floor → a 2 BHK → balcony view →
walk-through (drawing room → balcony → bedroom) → Dollhouse → Book a site visit → switch to the sales console
and mark the flat Booked while the buyer window recolors.

## 6. Code map

| File | What it holds |
|---|---|
| `src/data/project.ts` | **All project data**: towers, flats per floor, flat types, sizes, RERA, amenities |
| `src/data/site.ts` | **Traced site and building** (metres): plan images' positions, flats, cores, site features. Data from `plans.generated.ts` |
| `src/scene/PlanOverlay.tsx` | `?plans` developer overlay: plan images and traced outlines in the 3D scene |
| `tools/plans/trace_plans.py` | Traces the plans into `src/data/plans.generated.ts` |
| `src/data/interior2bhk.ts` | **2 BHK interior**: rooms, walls, openings (feet) and walk-through spots |
| `src/store.ts` | App state: selection, filters, statuses, enquiries, tour open/closed, cross-window sync |
| `src/scene/Towers.tsx` | The building: every flat is its traced outline, clickable, coloured by status while choosing a home |
| `src/data/cityLayout.ts` | **Where everything in the neighbourhood stands** (shared by the web scene and Blender). `Neighbourhood.tsx` moves it so its road and plot meet the traced site |
| `src/data/windowView.ts`, `src/tour/Grounds.tsx` | The older, simplified building and plot seen from the rooms' windows. Keep until the room photos are rendered again: the live 3D flat must match them |
| `src/scene/Neighbourhood.tsx` | Draws the neighbourhood; `cityTextures.ts`, `flora.ts` and `vehicles.ts` supply its textures, trees and parked vehicles |
| `src/scene/SkyDome.tsx` | Day and dusk sky, and the haze colour that matches it |
| `src/scene/Site.tsx` | Site around the building: ground, paving, ramps, courtyard deck, compound wall; places the neighbourhood around it |
| `src/scene/site/` | Site parts generated in code from the traced plans: `Road` (median, street lights), `Frontage` (fin wall, gatehouses), `Amenities` (drop-off, stairs, pool, roof courts, terraces), `Vegetation` (palms, trees, shrubs), `geo.ts` (layout and procedural geometry) |
| `src/App.tsx`, `src/scene/Stage.tsx` | What loads when: interface first, then the 3D view, then the walk-through. `Stage` prepares the materials in the background and draws only when something changes |
| `src/scene/Scene.tsx` | Day/dusk lighting and camera moves, including the balcony view |
| `src/scene/materials.ts` | Facade textures drawn on canvases (panels, glazing, timber), status materials, day/dusk switch |
| `src/scene/Look.tsx` | Sky environment for reflections, effects chain (corner shading, dusk glow, colour grade), day/dusk light levels |
| `src/scene/quality.ts` | High/low render quality (phones get low); override with `?quality=high` or `?quality=low` |
| `src/scene/facade.ts` | Per-flat facade layout: balcony recess, wall kinds, joints between flats, balcony camera position |
| `src/scene/prism.ts` | Builds 3D shapes from traced outlines (walls with facade UVs, multi-material flats, flat polygons) |
| `src/tour/Interior.tsx` | The 3D flat: walls, floors, ceilings, furniture, lights, view outside |
| `src/tour/TourScene.tsx` | Walk-through camera, floor circles, Dollhouse, panorama sphere |
| `src/data/interior1rk.ts`, `plans.ts` | The 1 RK interior, and both flats together for the tour |
| `src/tour/InteriorTour.tsx` | Walk-through screen: header, Back and Next, room list, minimap |
| `src/tour/tourState.ts` | Current spot, mode, walking, Back history and look direction |
| `src/tour/route.ts` | The way from any spot to any other, and the signs shown at each |
| `src/tour/Signs.tsx` | Room signs, and the room sizes drawn on the walls |
| `src/tour/panos.ts`, `Projection.ts` | Panorama loading, and painting them on the model while walking |
| `src/tour/sightlines.ts` | Which spots can see each other (used over panoramas) |
| `src/tour/soft.tsx` | Cushions, mattresses and fractal house plants |
| `src/tour/textures.ts` | Procedural textures (tiles, marble, wood, weave, deck, rugs, labels) |
| `src/ui/Overlay.tsx` | Screen layout: top bar, start bar, and the one drawer (a bottom sheet on phones) |
| `src/ui/HomesPanel.tsx`, `homes.ts` | Flat finder, and the rules for filters and similar homes |
| `src/ui/FlatCard.tsx`, `AboutPanel.tsx`, `EnquiryModal.tsx`, `SalesConsole.tsx` | One flat, photos and amenities, site-visit form, sales console |
| `src/ui/SceneLabels.tsx`, `src/scene/anchors.ts`, `anchorMap.ts` | Block labels and flat tag that follow the 3D view |
| `docs/UX-RESEARCH.md` | Research behind the screen, and a usability-test plan |
| `docs/DEMO-PLAN.md` | Why V Park, the full demo plan, data checklist, timeline, ground rules |
| `public/vpark/` | Builder's plans and renders (copyright Aashish Group; sources in `docs/assets/vpark-sources.md`) |

Stack: Vite, React 19, TypeScript, three.js 0.187, @react-three/fiber 9, @react-three/drei 10,
zustand 5.

### Keeping it fast on the web

- **Code the interface uses must not import three.js** (`src/ui/`, `src/store.ts`, `src/data/`), or the 3D library moves
  into the first download again.
- **The main view is drawn on demand.** Anything you animate there must call `invalidate()` in its `useFrame` until it is
  done, otherwise it stops halfway.
- **Textures painted in code run on every visitor's device.** Avoid `filter` or many gradients in a loop: one blurred
  building at a time, the ground texture alone took 8 seconds.
- `vercel.json` lets browsers keep `/assets/` for a year (file names change with every build) and `/vpark/` for a day. After
  replacing a picture under the same name, some visitors see the old one for up to a week; use a new name if it matters.

## 7. Team workflow

- **Branch per task** off `main` (`interior/drawing-room-pano`, `demo/facade-model`, …) and open a
  pull request into `main`. Don't push straight to `main`.
- **Before opening a PR:** `npm run build` passes, there are no errors in the browser console, and
  you've clicked through the flow you changed. Add screenshots to the PR for visual changes.
- **Never commit** `node_modules/`, `dist/`, `.env` files, API keys, or files over about 50 MB
  (see Git LFS in section 3).
- **Units:** metres in the main scene, feet in the interior.
- **Keep** the "Concept demo" disclaimer, the RERA number and the "indicative" note in the tour.
  `index.html` sets `noindex`, so search engines skip any preview deploy. Keep it that way.

## 8. Known gaps and backlog

**Interiors (main focus)**

- [x] Photoreal panoramas for every spot of the 2 BHK (section 4.2), also used while walking
- [ ] Real texture sets and furniture models in the Blender build (section 4.2, next steps)
- [ ] Match the neighbourhood to the real streets around Sirsi Road (it is invented)
- [ ] Panoramas for other floors (the window view is rendered for the 8th floor)
- [ ] Correct wall positions and room sizes from the high-res brochure
- [ ] Better materials, lighting and furniture in the live model (section 4.3)
- [x] 1 RK interior: data file, spots, panoramas and walk-through
- [ ] Check the walk-through layout on real phones; it has only been checked in a desktop browser at phone size

**Overall demo**

- [ ] Usability test with real buyers and sales staff (`docs/UX-RESEARCH.md`)
- [ ] Price range from the builder
- [x] Flats per floor and block layout traced from the plans (`src/data/site.ts`); confirm with the brochure
- [ ] Get the brochure: north direction, floor height, exact dimensions, flat numbering
- [ ] Render the 16 room photos again with the traced building and plot outside the windows (about 1 h 45 min; see `src/data/windowView.ts`)
- [ ] More detailed facade model (the generated one follows the plans and the builder's renders)
- [ ] Shared backend for live inventory and leads (e.g. Supabase)
- [ ] Kiosk mode (full-screen, touch-friendly) for the sales office
- [ ] Measure performance on a low-end laptop and a mid-range phone
- [ ] Private hosted preview for pitching (password-protected or unlisted link)
