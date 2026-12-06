# Demo Project Plan: Interactive Sales Suite for V Park (Aashish Group, Jaipur)

_Researched 7 Dec 2026. Nothing has been built yet._

---

## 1. Which project, and why

### Pick: **V Park by Aashish Group**, Sirsi Road, Bindayaka, Jaipur
- RERA: RAJ/P/2026/5154. A **new launch**, so they are selling right now.
- **3 towers**, Basement + Stilt + Ground + **18 floors** each
- **Only 2 flat types**: 1 RK (475.88 sq ft saleable) and 2 BHK (1048.20 sq ft saleable)
- **No 3D tour, flat picker or inventory tool on their website today.** The page has only static images and a "Request Brochure" button on WhatsApp.
- Source: https://aashishgroup.com/vpark-by-aashish-group/

Why it's the best demo target:
| Reason | Why it matters |
|---|---|
| Brand-new launch | They need sales tools now, not after the flats are sold |
| 3 towers × 18 floors × many flats per floor | The tower → floor → flat picker looks impressive at this scale |
| Only 2 flat types | Only 2 interiors to model, so the 3D work stays small |
| Public plans for every level + exterior and interior renders | Enough to build an accurate demo without their help |
| No competitor tool in place | Nothing to replace; we fill an empty slot |
| You have a contact | A warm introduction beats cold outreach |

### Backup: **Shalimar Evara Heights**, Lucknow-Ayodhya Road, Lucknow (Shalimar Corp)
- RERA: UPRERAPRJ908475/05/2026. 14.23-acre township; Blocks A1, A2, B1, B2; Ground + 6 floors; 4 flats per floor; 2 & 3 BHK (3 BHK carpet area 1115.70 sq ft)
- **Better data:** high-resolution (7318 px) site plan, master plan, a plan for every unit with a key plan showing its position, carpet areas, e-brochure PDF
- **But Shalimar already has this product.** Their Evara page embeds an aerial inventory picker and 360° VR tour **built by Convrse.ai** (an Indian company doing exactly what we plan). Pitching Evara means replacing an existing vendor.
- Better angle with Shalimar: pitch **their other projects** (Sky Garden, Pinnacle, Marbella, TwentyOne) if those don't have it yet.

### Competitor benchmark: Convrse.ai (seen on Shalimar Evara)
- Photoreal aerial render with clickable inventory; 360° walkthrough with Map, Inventory, Amenities and Interior buttons; disclaimer popup
- **This is the quality bar.** Our demo must look at least this good. Our edge: speed of delivery, live inventory sync, lead analytics, price.

---

## 2. What the V Park demo will include

| # | Module | What the buyer sees | How we build it |
|---|---|---|---|
| 1 | **Aerial view** | 3D site with 3 towers, podium, pool, landscaping; orbit around it; day/dusk lighting; pins for nearby landmarks (DMart, Capital Galleria Mall, Kanakpura station, airport, Vaishali Nagar) | Three.js / React Three Fiber; towers modeled in Blender from the floor plans and elevation renders |
| 2 | **Flat picker** | Click a tower, then a floor (1–18), then a flat. Colors: 🟢 available, 🟡 on hold, 🔴 booked. Filter by 1 RK / 2 BHK, floor, facing | Every flat is its own 3D shape named `T{A,B,C}_F{01-18}_U{nn}`, matched to an inventory JSON |
| 3 | **Flat details** | Plan, saleable area, floor, facing, "Price on request", Enquire button | Plan images + JSON data |
| 4 | **View from your balcony** | The real view from that flat's floor height and direction | Camera placed at that flat's balcony in the 3D scene |
| 5 | **360° walkthrough** | Photoreal room-by-room tour of the 2 BHK (1 RK as a stretch goal) | Interior modeled in Blender from the plan, styled after their interior renders, rendered as 360° panoramas |
| 6 | **Enquiry + share** | Enquiry form, WhatsApp share of the chosen flat | Form saves locally in the demo (no real data sent) |
| 7 | **"Live inventory" moment** | Salesperson marks a flat booked and the 3D building recolors instantly | Small admin page; the main pitch moment |
| 8 | **Kiosk mode** | Full-screen, touch-friendly mode for the sales office | Same app, different layout |

**Not in the demo** (keep for later): real CRM integration, payments, interior customizer, Unreal / VR.

---

## 3. Data: what we have and what's missing

**Already public on their site:**
- Building section showing all levels (B + S + G + 1–18 + terrace)
- Floor plans: basement, stilt, ground, 1st, typical, 18th, terrace
- Unit plans: 1 RK, 2 BHK (low resolution, 700 × 420)
- Exterior renders (distant view, porch, rooftop, pool) and interior renders (hall, 2 BHK rooms)
- Saleable areas, amenity list, location landmarks

**Missing; get it before modeling:**
- [ ] **High-resolution brochure PDF.** Use "Request Brochure" on WhatsApp or ask your contact. This is the most important item.
- [ ] Exact flat count per floor per tower, and tower names
- [ ] Room dimensions (unreadable in the low-res unit plans)
- [ ] North direction / site orientation (for facing and balcony views)
- [ ] Floor-to-floor height (assume about 3.0 m until confirmed)
- [ ] Facade colors and materials (we can match their renders)

---

## 4. Build timeline (about 4 weeks, part-time)

**Week 1: Data and 3D massing**
- Collect the brochure and missing data; set up the inventory JSON (sample statuses, clearly marked as demo data)
- Model the 3 towers in Blender: footprint from the typical floor plan, height from the building section, facade style from the renders. Claude writes Python scripts for the repetitive parts: stacking floors, splitting and naming flats, exporting
- Scaffold the Next.js + React Three Fiber app

**Week 2: Aerial view + flat picker**
- Load the optimized model (GLB with Draco / KTX2 compression)
- Orbit camera, fly-to-tower and fly-to-floor animations (GSAP)
- Clickable flats, status colors, filters, flat details panel
- Balcony view camera

**Week 3: Interior walkthrough**
- Model the 2 BHK interior from the plan (walls, doors, windows, furniture), matching their interior renders
- Render 6–8 panoramas (living, kitchen, bedrooms, toilet, balcony), link them with hotspots in a 360° viewer
- Stretch goal: 1 RK

**Week 4: Polish + pitch**
- Enquiry form, WhatsApp share, admin "mark as booked" page, kiosk mode
- Performance pass on a cheap Android phone (target: loads in under 5 s on 4G)
- Deploy to a **private, unlisted link** (not indexed by search engines)
- Pitch deck plus a 60-second screen-recording video

---

## 5. Tech stack

| Layer | Choice |
|---|---|
| App | Next.js + React + TypeScript + Tailwind |
| 3D | Three.js via React Three Fiber + drei; GSAP for camera moves |
| 360° tours | Equirectangular renders shown in Three.js (or the Pannellum / Marzipano viewers) |
| 3D production | Blender (free), with Claude-written Python scripts |
| Model optimization | gltf-transform (Draco geometry, KTX2 / WebP textures) |
| Data (demo) | JSON file → later Supabase (Postgres + auth) |
| Hosting | Vercel (app) + Cloudflare R2 or another CDN (3D files and panoramas) |

---

## 6. Skills and tools

### A. Claude skills you already have that apply to this build
| Phase | Skill / plugin | What it does for us |
|---|---|---|
| 3D scene | `threejs-animation` | Camera fly-ins, transitions, scene animation |
| 3D scene | **`parallax-threejs` plugin** (threejs-devtools MCP, `visual-debugger` and `shader-reviewer` agents, `/checkpoint`, `/diff`, `/memcheck`, `/ship-check`) | Inspect and debug the live 3D scene, catch visual regressions, check memory use on phones |
| Motion | `gsap-core`, `gsap-timeline` | Smooth camera paths and UI animation |
| Performance | `60fps-animation` | Keep it smooth on low-end phones |
| UI look | `frontend-design`, `ui-ux-pro-max`, `taste-skill` | Premium, non-template interface |
| UI behavior | `design-skills:interaction-design` | Picker states, hover/select, touch gestures |
| Testing | Built-in browser / Playwright | Test mobile and kiosk layouts |
| Data intake | `anthropic-skills:pdf` | Pull plans and pages out of the brochure PDF |
| Selling | `anthropic-skills:pptx`, `b2b-sales-enablement:sales-proposal-builder`, `sales:call-prep`, `cold-email` | Pitch deck, proposal, meeting prep |
| Later | `unreal-engine-skills-for-claude-code` | Premium cinematic tier (not needed for the demo) |
| Reuse | `anthropic-skills:skill-creator` | Package our own pipeline as a reusable skill after the first build |

### B. Tool worth adding: **Blender MCP**
- Open-source MCP server (github.com/ahujasid/blender-mcp) that lets Claude **control Blender directly**: create geometry, apply materials, place cameras, render.
- It's the biggest speed-up for the 3D work. Third-party, so review it before installing.

### C. Custom skills we'll create after the demo (using `skill-creator`)
- **`floorplan-to-blender`**: floor plan image + dimensions → Blender script that builds walls, openings and flat shapes with the right names
- **`new-project-setup`**: turns a builder's data into a ready app configuration (towers, floors, flats, types, renders)

These two turn "2 months per project" into "2 weeks per project."

### D. Skills **you** should learn (about 1–2 weeks of evenings)
1. **Blender basics**: navigation, modeling over a plan image, materials, cameras, 360° panorama rendering (Cycles / Eevee). Free: Blender Guru's YouTube tutorials, Blender's official manual.
2. **Reading architectural drawings**: plans, sections, elevations; carpet vs built-up vs saleable area
3. **Real estate sales basics**: how builders sell (channel partners, site visits, booking amounts) so you can pitch in their language

---

## 7. Your computer: important constraint

Checked on this PC: **NVIDIA GTX 1650 (4 GB)**, **about 6 GB RAM**, **Blender not installed**, Node.js installed.

- ✅ Fine for coding the web app and modeling in Blender
- ⚠️ Tight for photoreal interior renders: slow, and 6 GB RAM may crash on heavy scenes
- Options: (1) render with Eevee (faster, lighter) for the demo, (2) rent a cloud GPU or render farm for final panoramas (a few dollars per project), (3) upgrade to 16 GB RAM, the cheapest big improvement

---

## 8. Ground rules for the demo (protect yourself)

- The demo uses the builder's **public** marketing material. Show it **privately** to the builder. Don't publish it, advertise it, or let search engines index it until they agree.
- Mark it clearly on screen as **"Concept demo, not an official Aashish Group product."**
- Inventory statuses are **sample data**, not their real availability.
- Keep the RERA number and disclaimer on screen, as their own site does.

---

## 9. Next steps (in order)

1. **You:** Get the V Park high-resolution brochure via WhatsApp or your contact, and if possible the flat count per floor and orientation.
2. **You:** Install Blender (free, blender.org). Decide whether to add Blender MCP.
3. **Claude:** Scaffold the app and build the aerial view + flat picker using placeholder tower blocks while the brochure arrives.
4. **Together:** Model towers → interiors → 360° renders → polish → pitch.
