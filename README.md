# V Park: Interactive Project Explorer (concept demo)

A browser demo we will pitch to builders: a 3D aerial view of a housing project, a tower → floor →
flat picker with live availability, a view from each balcony, an enquiry form, a sales console, and a
**360° walk-through of the 2 BHK flat**.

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
| Aerial view, day / dusk | Opening screen | Working. Towers are **placeholder blocks**, not the real facade |
| Tower → floor → flat picker, colored by status | Left panel, or click any flat | Working. Flats per floor are guesses until we get the brochure |
| Flat card: plan, area, facing, enquire, WhatsApp share | Click a flat | Working |
| View from the balcony | Flat card → **View from this balcony** | Working. The neighbourhood is simplified |
| Sales console and "live inventory" | **Sales console** button | Working. Syncs between windows of the **same browser** only |
| Enquiry form | Flat card or walk-through | Working. Saved in the browser only, nothing is sent |
| **360° walk-through, 2 BHK** | Any 2 BHK flat → **Walk through this home · 360°** | Working as a **real-time 3D model**. Photoreal panoramas not done yet |
| 360° walk-through, 1 RK | n/a | Not started (button shows "2 BHK only") |

**Try the "live inventory" moment:** open the Sales console, click **Open buyer screen in a new
window**, then set any flat to **Booked** in the first window. The buyer window recolors that flat
instantly.

**Walk-through controls:** drag to look around, scroll to zoom, click a circle on the floor to walk
there, use the room list or the minimap to jump, and use **Dollhouse** to see the whole flat from
above. Esc closes the tour.

## 3. Assets: what is in this repo and what isn't

### 3.1 Builder material: in the repo, under `public/vpark/`

Every plan and render on the builder's V Park page is included (30 files, about 6 MB). Each file's
original URL is listed in [`docs/assets/vpark-sources.md`](docs/assets/vpark-sources.md).

| Folder | What's in it | Use it for |
|---|---|---|
| `public/vpark/plans/` | `unit-1rk.png`, `unit-2bhk.png` (700 × 420, low-res), plus the basement, stilt, ground, first, typical, 18th-floor and terrace plans and the building-levels section | The flat card shows the unit plans. The 2 BHK plan is what `src/data/interior2bhk.ts` was traced from. Floor plans: flats per floor, cores, corridors |
| `public/vpark/renders/interior/` | `2bhk-hall-1..3.jpg`, `2bhk-room-angle-1/2.jpg`, `2bhk-room-type-2.jpg` | **The look to match** for photoreal interiors (section 4.4) |
| `public/vpark/renders/exterior/` | `aerial-top-dusk.jpg`, `aerial-front-dusk.jpg`, `facade-sunset.jpg`, `distant-view.jpg`, `porch.jpg`, `rooftop.jpg`, `swimming-pool.jpg` | Real tower massing, facade, podium, landscaping, rooftop court, pool |
| `public/vpark/renders/amenities/` | Gym, indoor games, kids' play, multipurpose hall, senior wellness hub, pool, yoga studio | A future amenities gallery |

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
| Towers, site, trees, neighbourhood | Simple shapes built in `src/scene/*` |
| Interior walls, doors, windows, furniture | Shapes built in `src/tour/Interior.tsx` from the numbers in `src/data/interior2bhk.ts` |
| Floor tiles, marble, wood deck, rugs | Drawn on a canvas in `src/tour/textures.ts` |
| Sky and lighting | three.js / drei (`Sky`, `RoomEnvironment`), no HDRI files |

There are no 3D model, HDRI or PBR texture files yet.

### 3.3 Where new assets should go

```
public/                      # served as-is at the site root by Vite
  vpark/                     #   builder material (see 3.1); don't edit, add new versions alongside
  panos/2bhk/<spot-id>.jpg   #   360° renders, e.g. /panos/2bhk/entry.jpg
  panos/1rk/<spot-id>.jpg
  models/                    #   .glb furniture or building models
  textures/                  #   PBR texture sets (1K–2K, .jpg/.webp)
docs/assets/CREDITS.md       # source and licence of every third-party asset
```

- **Large files:** keep `.blend` files, raw EXR renders and the brochure PDF on the team drive, not
  in git. If panoramas and models start to add up (more than about 50 MB), set up Git LFS first:
  `git lfs install` then `git lfs track "public/panos/**" "public/models/**"`, and commit
  `.gitattributes`.
- **Licences:** use only assets we are allowed to use, for example CC0 from
  [Poly Haven](https://polyhaven.com) and [ambientCG](https://ambientcg.com), or paid assets with a
  commercial licence. Record each one in `docs/assets/CREDITS.md`.
- **Builder material:** when new files arrive (for example the brochure), keep the brochure PDF on the
  team drive. Add any images you use to `public/vpark/` and list them in
  `docs/assets/vpark-sources.md`.

## 4. Photoreal interiors: how to work on them

The 2 BHK walk-through is a live three.js scene today. There are two ways to make it look real, and
they combine well.

| | A. Rendered 360° panoramas (recommended first) | B. Upgrade the live 3D model |
|---|---|---|
| Result | Photoreal at each of the 10 spots | Better everywhere, including Dollhouse and while walking between spots |
| Tools | Blender (Cycles) | three.js materials, `.glb` models, PBR textures |
| Effort | Model the flat once, then one render per spot | Ongoing tuning, and every device has to run it |
| Code changes | Almost none: one URL per spot | Edits in `src/tour/Interior.tsx` |

The demo plan's quality bar is the Convrse.ai tour on Shalimar Evara Heights: aim for at least that.

### 4.1 How the interior is described in code

Everything is in **`src/data/interior2bhk.ts`**, in **feet**:

- **Origin** is the top-left corner of the 2 BHK plan image (`public/vpark/plans/unit-2bhk.png`).
  **x** runs right and **z** runs *down* the plan. The flat covers x 0–23.25 and z 0–38.
- `CEILING` = 9.3 ft (≈ 2.85 m) and `EYE` = 5.1 ft (≈ 1.55 m) camera height.
- `ROOMS`: room rectangles with their floor type and ceiling-light position. `size` is the label
  printed on the plan.
- `WALLS`: centre lines from `a` to `b` with thickness `t`. The optional `h` is a low wall (balcony
  parapet). `openings` are measured along the wall from `a`: `o` is the offset and `w` the width.
  `OPENING` sets the sill and head heights for each kind of opening.
- `NODES`: the walk-through spots. Each has a position (`x`, `z`), the starting direction `yaw`
  (0 = towards the top of the plan, +π/2 = right, π = down) and an optional `pano`.

> The main 3D scene (`src/scene/*`, `src/data/project.ts`) is in **metres**. The interior is in
> **feet**. Don't mix them up.

The positions were read from a low-resolution plan, so they are approximate. When the brochure
arrives, correct `WALLS` and `ROOMS` first. Everything else (walls, floors, minimap, which circles
can see each other) is rebuilt from those numbers.

### 4.2 Path A: render a panorama for every spot

1. **Model the flat in Blender** from the plan and the numbers above. Use metres in Blender:
   **Blender X = x × 0.3048**, **Blender Y = −z × 0.3048** (so a top view looks like the plan image),
   **Blender Z = height**, with the floor at Z = 0.
2. **Add one camera per spot** in `NODES`:
   - Camera type *Panoramic → Equirectangular*.
   - Location `(x × 0.3048, −z × 0.3048, 1.554)`.
   - Rotation (XYZ Euler) **(90°, 0°, 90°)**. This points the centre of the image at the **plan's left
     side (−x)**, which is how the viewer maps the image.
3. **Render settings (suggested):** Cycles, **4096 × 2048** (8192 × 4096 for hero rooms), denoising
   on, AgX or Filmic view transform. Save as **JPEG at quality 85**, aiming for under about 4 MB.
4. **Save** as `public/panos/2bhk/<spot-id>.jpg`, using the ids in `NODES` (`entry`, `drawing`,
   `dining`, `kitchen`, `balcony`, `passage`, `room2`, `toilet1`, `room1`, `toilet2`).
5. **Hook it up:** add `pano: '/panos/2bhk/entry.jpg'` to that spot in `NODES`. When the camera stops
   at that spot, the panorama replaces the live view. The floor circles for spots in plain sight
   are drawn on top of it. Dollhouse mode and the walk between spots still use the live model.
6. **Check the orientation the first time.** Open the tour, stop at the spot and compare the photo
   with the live view as you pan. They should line up. If the photo is turned or mirrored, fix the
   camera rotation in Blender rather than in the code.

Tips:

- Render from **exactly** the spot position and eye height. Otherwise the jump from the live view to
  the photo is noticeable.
- Match the furniture positions in `Furniture()` in `src/tour/Interior.tsx`, or move both together,
  so the Dollhouse and the photos agree.
- **Hardware:** the main dev PC has a GTX 1650 (4 GB) and about 6 GB RAM, which is slow for Cycles.
  Use a stronger machine or a cloud GPU for the final renders, and Eevee for quick drafts.
- **Blender MCP** (github.com/ahujasid/blender-mcp) lets Claude drive Blender, for example to build
  walls from `WALLS` automatically. It is third-party, so review it before installing.
- **Not tested yet with a real render:** the panorama path has only been type-checked. The first
  person to add a panorama should verify it and update this section.

### 4.3 Path B: improve the live 3D model

- **Materials:** in `useMaterials()` in `src/tour/Interior.tsx`. Swap a procedural texture for a real
  one by loading it from `public/textures/...` (for example with drei's `useTexture`). Set the
  texture to repeat in world feet, as `Floor` already does for tiles.
- **Furniture:** made of boxes and cylinders in `Furniture()`. Replace pieces with `.glb` models from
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

- **Project data:** `src/data/project.ts` holds the towers, flats per floor (`TOWERS[].north` /
  `.south`: `R` = 1 RK, `B` = 2 BHK, `C` = lift/stair core), flat sizes, tower positions,
  floor-to-floor height and the north direction (assumed to be −Z). Update it from the brochure.
- **Statuses** are generated sample data (seeded random). The sales console can change them.
- **Real facade:** replace the block towers in `src/scene/Towers.tsx` with a Blender model of the
  real building. Keep one clickable shape per flat, named like `TB_F12_U01`, as in
  `docs/DEMO-PLAN.md`. Work from `public/vpark/renders/exterior/` and `public/vpark/plans/`.
  **Note:** the aerial renders show the three towers **joined into one stepped block around a
  central podium garden**, not three separate towers as our placeholder has. They also show grey and
  charcoal facade bands, balconies with planters, a rooftop sports court on the middle tower, and the
  pool at the left end. Use `typical-floor.webp` for flats per floor and the core positions.
- **Sync and leads:** state and cross-window sync are in `src/store.ts` (localStorage +
  BroadcastChannel). A real version needs a shared backend, such as Supabase, so phones and kiosks
  stay in sync and leads reach the builder.
- **Look and feel:** all styles are in `src/styles.css`, with colours as CSS variables at the top.

**5-minute pitch flow:** aerial view at dusk → pick Tower B → 12th floor → a 2 BHK → balcony view →
walk-through (drawing room → balcony → bedroom) → Dollhouse → Enquire → switch to the sales console
and mark the flat Booked while the buyer window recolors.

## 6. Code map

| File | What it holds |
|---|---|
| `src/data/project.ts` | **All project data**: towers, flats per floor, flat types, sizes, RERA, amenities |
| `src/data/interior2bhk.ts` | **2 BHK interior**: rooms, walls, openings (feet) and walk-through spots |
| `src/store.ts` | App state: selection, filters, statuses, enquiries, tour open/closed, cross-window sync |
| `src/scene/Towers.tsx` | 3D towers: every flat is a clickable block colored by status |
| `src/scene/Site.tsx` | Plot, landscaping, pool, roads, trees, neighbourhood |
| `src/scene/Scene.tsx` | Day/dusk lighting and camera moves, including the balcony view |
| `src/scene/materials.ts` | Facade and status materials |
| `src/tour/Interior.tsx` | The 3D flat: walls, floors, ceilings, furniture, lights, view outside |
| `src/tour/TourScene.tsx` | Walk-through camera, floor circles, Dollhouse, panorama sphere |
| `src/tour/InteriorTour.tsx` | Walk-through screen: header, room list, minimap |
| `src/tour/tourState.ts` | Current spot, mode, camera glide and look direction |
| `src/tour/sightlines.ts` | Which spots can see each other (used over panoramas) |
| `src/tour/textures.ts` | Procedural textures (tiles, marble, deck, rugs, labels) |
| `src/ui/*` | Navigator, flat card, enquiry form, sales console |
| `docs/DEMO-PLAN.md` | Why V Park, the full demo plan, data checklist, timeline, ground rules |
| `public/vpark/` | Builder's plans and renders (copyright Aashish Group; sources in `docs/assets/vpark-sources.md`) |

Stack: Vite, React 19, TypeScript, three.js 0.187, @react-three/fiber 9, @react-three/drei 10,
zustand 5.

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

- [ ] Photoreal panoramas for the 10 spots of the 2 BHK (section 4.2)
- [ ] First panorama: verify orientation, and add a short crossfade from the live view to the photo
- [ ] Correct wall positions and room sizes from the high-res brochure
- [ ] Better materials, lighting and furniture in the live model (section 4.3)
- [ ] 1 RK interior: data file, spots and walk-through button
- [ ] Check the walk-through layout on real phones; it has only been checked on desktop

**Overall demo**

- [ ] Get the brochure: flats per floor, tower names, north direction, floor height
- [ ] Real facade model instead of block towers
- [ ] Shared backend for live inventory and leads (e.g. Supabase)
- [ ] Kiosk mode (full-screen, touch-friendly) for the sales office
- [ ] Measure performance on a low-end laptop and a mid-range phone
- [ ] Private hosted preview for pitching (password-protected or unlisted link)
