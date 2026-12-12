"""
Traces the builder's published V Park plans into site coordinates (metres) for the 3D scene.

Writes src/data/plans.generated.ts. Run from vpark-demo/ after changing anything below:

    python tools/plans/trace_plans.py            # write the data file
    python tools/plans/trace_plans.py --check    # also write check images to tools/plans/out/

Needs Python 3.10+ with numpy and opencv-python.

HOW IT WORKS
- World frame = the stilt plan (stilt.webp, the one that shows the road, gates and drop-off), in metres:
  x = (px - ORIGIN_PX.x) * M_PER_PX, z = (py - ORIGIN_PX.y) * M_PER_PX.
  +x is to the right of the plan, +z is down the plan, towards the main road. North is unknown (see site.ts).
- Every other plan image is tied to the stilt plan by a similarity transform (scale, rotation, shift)
  fitted to features both images show (control points below). The typical, first and 18th floor plans
  share one framing up to a small scale/shift (found with SIFT feature matching, stored as constants).
- Flats come from the typical floor plan: each wing's corridor centre line is fitted to the corridor's
  grey colour, and each flat is a strip along that line (boundaries in SLOTS, read off the plan, where
  flats meet or where the open slots between them sit). A flat's depth is measured from the plan's
  transparent background (its alpha channel), so balconies and projecting bedrooms are included.

SCALE (the plans have no scale bar), so it is an estimate, ±10 %:
- 2 BHK flat ≈ 7.09 m wide × 11.6 m deep (src/data/interior2bhk.ts, from the room sizes printed on
  the unit plan). On the typical floor plan a flat is 78.5 px wide and 137 px deep → 0.090 and 0.085
  m/px. Using 0.0875 m/px (typical) = 0.1070 m/px (stilt plan).
- Cross-checks on the stilt plan at 0.107 m/px: "4.50 M WIDE DRIVEWAY" measures 5.2 m, "2.00 M"
  aisles 2.1 m, the "J.D.A. FACILITY AREA 522.28 SQ.MT." plot ≈ 495 m², parked cars ≈ 4.1 m long.
"""

import json
import math
import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
PLANS = ROOT / 'public' / 'vpark' / 'plans'
OUT_TS = ROOT / 'src' / 'data' / 'plans.generated.ts'
CHECK_DIR = Path(__file__).resolve().parent / 'out'

M_PER_PX_TYPICAL = 0.0875
ORIGIN_PX = (910.0, 350.0)  # stilt-plan pixel that becomes world (0, 0): roughly under the middle of the building

# ---- Control points (pixel positions of the same feature in two plans) ----
# typical floor -> stilt: centres of the lift shafts (west lift stack, the two lift pairs at Block C's lobby)
TYP_TO_STILT = ([(322, 384), (1131, 338), (1210, 365)], [(522, 287), (1184, 262), (1250, 278)])
# typical floor -> terrace: the projecting bays on Block B's north face (1st, 2nd, 7th and 8th)
TYP_TO_TERRACE = ([(424, 216), (1011, 155), (490, 205), (946, 165)], [(573, 372), (1087, 308), (628, 365), (1030, 316)])
# terrace -> ground: same aerial backdrop, SIFT match (269 inliers): scale 0.9842, no rotation
TERRACE_TO_GROUND = np.float64([[0.9842, 0, 19.9], [0, 0.9842, -58.5]])
# typical floor -> first floor / 18th floor: SIFT match (587 / 528 inliers), no rotation
TYP_TO_FIRST = np.float64([[0.9977, 0, 1.9], [0, 0.9977, 116.5]])
TYP_TO_TOP18 = np.float64([[0.9533, 0, 37.0], [0, 0.9533, 131.3]])

# ---- Wings: corridor search areas on the typical floor plan (px) ----
# Block A = west wing (1 RK), Block B = central wing, Block C = east L (two arms). The terrace plan labels
# the central wing "BLOCK B" and shows expansion joints between the blocks.
ARMS = {
    'A': dict(block='A', roi=[(80, 300), (300, 290), (300, 370), (80, 380)], half_width_px=10),
    'B': dict(block='B', roi=[(420, 300), (1060, 250), (1060, 330), (420, 380)], half_width_px=15),
    'Ctop': dict(block='C', roi=[(1250, 320), (1430, 360), (1420, 410), (1240, 370)], half_width_px=14.5),
    'Cbot': dict(block='C', roi=[(1330, 430), (1370, 440), (1290, 680), (1250, 670)], half_width_px=15, flip=True),
}

# How far each corridor runs, in px from its fitted centre (for carving corridors out of the floor plate).
CORRIDOR_U = {'A': (-145, 160), 'B': (-385, 385), 'Ctop': (-130, 175), 'Cbot': (-160, 195)}

# Flat boundaries along each corridor, in typical-plan px from the corridor's fitted centre.
# side -1 = the side the corridor normal points away from, +1 = the side it points to (see `outward`).
# For A, B and C-top, -1 is the north / upper side of the plan. For C-bottom, -1 is the east side.
SLOTS = [
    # arm, side, type, boundaries, skip (indices of gaps that are open slots, not flats)
    ('A', -1, '1RK', [-130, -70.75, -11.5, 47.75, 107], []),
    ('A', +1, '1RK', [-69, -11, 47, 105], []),
    ('B', -1, '2BHK', [-361, -269, -181.5, -94, -6.75, 80.5, 168.25, 256, 347], []),
    ('B', +1, '2BHK', [-361, -269, -181.5, -94, -6.75, 80.5, 168.25, 256, 347], []),
    ('Ctop', -1, '2BHK', [-103, -20, 63, 81, 165], [2]),
    ('Cbot', -1, '2BHK', [-155, -69.5, 16, 98.5, 181], []),
    ('Cbot', +1, '2BHK', [-76, 12, 95, 178], []),
]
# The 18th floor plan drops Block C's lower arm except its first east-side flat (the rest is a roof terrace).
TOP18_ONLY_IN_C = {('Ctop', -1, 0), ('Ctop', -1, 1), ('Ctop', -1, 2), ('Cbot', -1, 0)}

# Lift and stair cores on the typical floor plan: centre px, size px (along, across the wing), wing.
CORES = [
    ('A-lifts', 'lift', (322, 384), (34, 74), 'A'),
    ('A-stair', 'stair', (319, 283), (42, 46), 'A'),
    ('AB-lobby', 'lobby', (362, 368), (40, 128), 'A'),
    ('B-stair', 'stair', (1099, 245), (38, 58), 'B'),
    ('C-lifts-1', 'lift', (1131, 338), (38, 62), 'Ctop'),
    ('C-lifts-2', 'lift', (1210, 365), (40, 62), 'Ctop'),
    ('C-stair', 'stair', (1278, 428), (48, 56), 'Cbot'),
]

# ---- Site features, hand-traced (approximate) in their own plan's pixels ----
SITE_PX = {
    'stilt': {
        # front edge of the 24 m "PROPOSED ZONAL ROAD" (its width is printed on the plan)
        'roadEdge': [(0, 796), (1600, 796)],
        # site edge: compound wall on the road, around the J.D.A. plot, the parking rows and the pool lawn
        'boundary': [(707, 796), (1600, 796), (1600, 150), (1545, 115), (1350, 40), (1120, 42), (495, 45),
                     (340, 60), (300, 85), (190, 95), (30, 100), (28, 200), (110, 300), (230, 330),
                     (300, 440), (400, 530), (545, 530), (707, 530)],
        'jdaPlot': [(545, 530), (707, 530), (707, 796), (545, 796)],
        'entryGate': [(785, 796), (865, 796)],
        'exitGate': [(1365, 796), (1430, 796)],
        'gatehouse1': [(755, 745), (785, 745), (785, 775), (755, 775)],
        'gatehouse2': [(865, 745), (895, 745), (895, 775), (865, 775)],
        'gatehouse3': [(1335, 745), (1365, 745), (1365, 775), (1335, 775)],
        'dropOff': [(899, 601), (974, 601)],  # circle: centre, point on the rim
        'pool': [(53, 150), (70, 138), (150, 132), (237, 128), (242, 142), (220, 170), (187, 190), (125, 198),
                 (80, 185)],
        'frontGarden': [(880, 620), (1400, 615), (1400, 790), (880, 790)],
        'featureGarden': [(755, 425), (925, 415), (1060, 550), (1085, 610), (980, 600), (870, 545)],
        'rampWest': [(395, 470), (625, 480), (625, 525), (400, 515)],
        'rampEast': [(1545, 385), (1595, 385), (1540, 595), (1490, 590)],
        'multipurposeHall': [(1250, 415), (1420, 450), (1380, 585), (1195, 580)],
        'shops': [(1270, 140), (1510, 215), (1440, 450), (1330, 425)],
    },
    'ground': {
        'courtyardLawn': [(930, 530), (1175, 520), (1230, 560), (1180, 610), (1180, 790), (1080, 795),
                          (970, 700), (935, 600)],
    },
    'terrace': {
        'tennisCourt': [(607, 402), (850, 398), (865, 535), (612, 545)],
        'pickleballCourt': [(908, 452), (1048, 450), (1050, 522), (912, 527)],
        'court10': [(902, 378), (1055, 375), (1055, 432), (905, 437)],
        'cRoofGarden': [(1330, 390), (1520, 420), (1490, 540), (1310, 500)],
        'cSitOutTerrace': [(1200, 560), (1500, 600), (1420, 830), (1160, 760)],
    },
}


def load_rgba(name):
    im = cv2.imread(str(PLANS / f'{name}.webp'), cv2.IMREAD_UNCHANGED)
    if im is None:
        sys.exit(f'missing {name}.webp')
    return im


def similarity(src, dst):
    m, _ = cv2.estimateAffinePartial2D(np.float64(src), np.float64(dst), method=cv2.LMEDS)
    return m


def h(m):
    return np.vstack([m, [0, 0, 1]])


def apply(m, pts):
    p = np.asarray(pts, float).reshape(-1, 2)
    return p @ m[:2, :2].T + m[:2, 2]


def r2(v):
    return round(float(v), 2)


def main(check):
    typ = load_rgba('typical-floor')
    alpha = typ[:, :, 3] > 128
    bgr = typ[:, :, :3].astype(int)

    # ---- transforms (plan px -> stilt px -> world m) ----
    t_typ_stilt = similarity(*TYP_TO_STILT)
    t_typ_ter = similarity(*TYP_TO_TERRACE)
    s_typ_stilt = math.hypot(t_typ_stilt[0, 0], t_typ_stilt[1, 0])
    m_per_px_stilt = M_PER_PX_TYPICAL / s_typ_stilt
    stilt_to_world = np.float64([[m_per_px_stilt, 0, -ORIGIN_PX[0] * m_per_px_stilt],
                                 [0, m_per_px_stilt, -ORIGIN_PX[1] * m_per_px_stilt]])
    W = h(stilt_to_world)
    to_world = {
        'stilt': W,
        'typical': W @ h(t_typ_stilt),
    }
    to_world['terrace'] = to_world['typical'] @ np.linalg.inv(h(t_typ_ter))
    to_world['ground'] = to_world['terrace'] @ np.linalg.inv(h(TERRACE_TO_GROUND))
    to_world['first'] = to_world['typical'] @ np.linalg.inv(h(TYP_TO_FIRST))
    to_world['top18'] = to_world['typical'] @ np.linalg.inv(h(TYP_TO_TOP18))
    T = to_world['typical']

    def world(pts, plan='typical'):
        return [[r2(x), r2(z)] for x, z in apply(to_world[plan], pts)]

    # ---- corridor centre lines ----
    sat = bgr.max(2) - bgr.min(2)
    val = bgr.mean(2)
    corridor = ((sat < 20) & (val > 180) & (val < 232) & alpha).astype(np.uint8)
    corridor = cv2.morphologyEx(corridor, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    axes = {}
    for k, a in ARMS.items():
        roi = np.zeros_like(corridor)
        cv2.fillPoly(roi, [np.int32(a['roi'])], 1)
        ys, xs = np.nonzero(corridor & roi)
        p = np.stack([xs, ys], 1).astype(float)
        c = p.mean(0)
        d = np.linalg.svd(p - c, full_matrices=False)[2][0]
        if a.get('flip'):
            d = d if d[1] > 0 else -d  # C-bottom runs down the plan, away from the lobby
        else:
            d = d if d[0] > 0 else -d  # the others run left to right
        axes[k] = (c, d)

    def flat_depth(c, d, n, side, u0, u1):
        """Furthest opaque pixel from the corridor centre line across the strip (gaps of <4 px are wall lines)."""
        best = 0
        for u in np.arange(u0 + 2, u1 - 2, 1.0):
            last, gap = None, 0
            for t in range(0, 260):
                x, y = (c + d * u + side * n * t).round().astype(int)
                if 0 <= x < alpha.shape[1] and 0 <= y < alpha.shape[0] and alpha[y, x]:
                    last, gap = t, 0
                else:
                    gap += 1
                    if gap > 3:
                        break
            if last:
                best = max(best, last)
        return best

    # ---- flats ----
    flats = []
    flat_quads_px = []
    slot_no = {'A': 0, 'B': 0, 'C': 0}
    for arm, side, typ_name, bounds, skip in SLOTS:
        c, d = axes[arm]
        n = np.array([-d[1], d[0]])
        hw = ARMS[arm]['half_width_px']
        block = ARMS[arm]['block']
        i = 0
        for g in range(len(bounds) - 1):
            if g in skip:
                continue
            u0, u1 = bounds[g], bounds[g + 1]
            depth = flat_depth(c, d, n, side, u0, u1)
            quad = [c + d * u0 + side * n * hw, c + d * u1 + side * n * hw,
                    c + d * u1 + side * n * depth, c + d * u0 + side * n * depth]
            out_dir = apply(T, [c + side * n])[0] - apply(T, [c])[0]
            out_dir /= np.linalg.norm(out_dir)
            slot_no[block] += 1
            top = 17 if (block == 'C' and (arm, side, i) not in TOP18_ONLY_IN_C) else 18
            flats.append({
                'block': block, 'arm': arm, 'side': side, 'index': i, 'slot': slot_no[block], 'type': typ_name,
                'quad': world(quad), 'outward': [r2(out_dir[0]), r2(out_dir[1])], 'topFloor': top,
                'widthM': r2((u1 - u0) * M_PER_PX_TYPICAL), 'depthM': r2((depth - hw) * M_PER_PX_TYPICAL),
            })
            flat_quads_px.append(quad)
            i += 1

    arms_out = {}
    for k, (c, d) in axes.items():
        p0, p1 = apply(T, [c, c + d])
        dw = (p1 - p0) / np.linalg.norm(p1 - p0)
        arms_out[k] = {'block': ARMS[k]['block'], 'origin': [r2(p0[0]), r2(p0[1])], 'dir': [round(dw[0], 4), round(dw[1], 4)],
                       'angleDeg': round(math.degrees(math.atan2(dw[1], dw[0])), 2),
                       'corridorWidthM': r2(2 * ARMS[k]['half_width_px'] * M_PER_PX_TYPICAL)}

    cores = []
    for cid, kind, centre, size, arm in CORES:
        c0, d = axes[arm]
        n = np.array([-d[1], d[0]])
        cc = np.array(centre, float)
        a2, b2 = size[0] / 2, size[1] / 2
        quad = [cc - d * a2 - n * b2, cc + d * a2 - n * b2, cc + d * a2 + n * b2, cc - d * a2 + n * b2]
        cores.append({'id': cid, 'kind': kind, 'block': ARMS[arm]['block'], 'quad': world(quad)})

    # ---- footprints (outer outline of the floor plate, simplified) ----
    def footprint(mask, plan):
        cs, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        cs = [c for c in cs if cv2.contourArea(c) > 2000]
        return [world(cv2.approxPolyDP(c, 1.5, True).reshape(-1, 2), plan) for c in cs]

    top18 = load_rgba('18th-floor')
    foot = {'typical': footprint(alpha, 'typical'), 'top18': footprint(top18[:, :, 3] > 128, 'top18')}

    masses = building_masses(alpha, top18, axes, flats, flat_quads_px, world)

    site = {}
    for plan, feats in SITE_PX.items():
        for name, pts in feats.items():
            site[name] = world(pts, plan)

    planes = {}
    for plan, file in [('stilt', 'stilt'), ('ground', 'ground'), ('terrace', 'terrace'), ('typical', 'typical-floor'),
                       ('first', 'first-floor'), ('top18', '18th-floor')]:
        m = to_world[plan]
        planes[plan] = {'url': f'/vpark/plans/{file}.webp', 'size': [1600, 900],
                        'affine': [round(v, 6) for v in m[:2].reshape(-1)]}

    counts = {}
    for f in flats:
        counts.setdefault(f['block'], {'1RK': 0, '2BHK': 0})[f['type']] += 1
    per_floor = len(flats)
    per_top = sum(f['topFloor'] == 18 for f in flats)
    data = {
        'scale': {'mPerPxTypical': M_PER_PX_TYPICAL, 'mPerPxStilt': round(m_per_px_stilt, 5), 'originStiltPx': ORIGIN_PX},
        'planes': planes,
        'arms': arms_out,
        'flats': flats,
        'cores': cores,
        'footprints': foot,
        'masses': masses,
        'site': site,
        'summary': {'flatsPerTypicalFloor': per_floor, 'flatsOn18th': per_top, 'byBlock': counts,
                    'totalFlats': per_floor * 17 + per_top},
    }

    header = ('// GENERATED by tools/plans/trace_plans.py from the plans in public/vpark/plans/. Do not edit by hand:\n'
              '// change the script and run `python tools/plans/trace_plans.py`. Units: metres, world frame (see site.ts).\n\n')
    body = json.dumps(data, separators=(',', ':'))
    OUT_TS.write_text(header + f'export const TRACE = {body} as const;\n', encoding='utf-8')
    print(f'wrote {OUT_TS.relative_to(ROOT)}: {per_floor} flats per typical floor, {per_top} on the 18th, '
          f'{data["summary"]["totalFlats"]} in total; {m_per_px_stilt:.4f} m/px on the stilt plan')
    print('by block:', counts)
    for k, a in arms_out.items():
        print(f'  arm {k}: angle {a["angleDeg"]}°, corridor {a["corridorWidthM"]} m')

    if check:
        CHECK_DIR.mkdir(exist_ok=True)
        vis = typ[:, :, :3].copy()
        vis[~alpha] = 255
        inv = np.linalg.inv(T)
        for f in flats:
            q = np.int32(apply(inv, f['quad']))
            cv2.polylines(vis, [q], True, (0, 140, 255) if f['type'] == '1RK' else (200, 60, 0), 2)
            m = q.mean(0).astype(int)
            cv2.putText(vis, f"{f['block']}{f['slot']}", (m[0] - 10, m[1]), 0, 0.4, (0, 0, 200), 1)
        for c in cores:
            cv2.polylines(vis, [np.int32(apply(inv, c['quad']))], True, (0, 160, 0), 2)
        cv2.imwrite(str(CHECK_DIR / 'flats-on-typical.png'), vis)
        for plan, file in [('stilt', 'stilt'), ('ground', 'ground'), ('terrace', 'terrace')]:
            img = load_rgba(file)[:, :, :3].copy()
            inv_p = np.linalg.inv(to_world[plan])
            for poly in foot['typical']:
                cv2.polylines(img, [np.int32(apply(inv_p, poly))], True, (0, 0, 255), 2)
            for name, poly in site.items():
                cv2.polylines(img, [np.int32(apply(inv_p, poly))], len(poly) > 2, (255, 0, 255), 2)
            cv2.imwrite(str(CHECK_DIR / f'outline-on-{plan}.png'), img)
        print(f'check images in {CHECK_DIR.relative_to(ROOT)}')


def building_masses(alpha, top18, axes, flats, flat_quads_px, world):
    """
    Polygons (world m) for modelling the building, cut from the typical floor plate:
    each flat's own outline (balconies and projecting rooms included), the common areas left over
    (corridors, lobbies, stairs), the floor slab (plate grown by ~0.2 m) and the stilt core (plate shrunk).
    Masks are drawn at 4x the plan's resolution so neighbouring flats meet cleanly.
    """
    ss = 4
    h0, w0 = alpha.shape

    def up(mask):
        return cv2.resize(mask.astype(np.uint8), (w0 * ss, h0 * ss), interpolation=cv2.INTER_NEAREST)

    plate = up(alpha)
    top18_in_typ = cv2.warpAffine((top18[:, :, 3] > 128).astype(np.uint8) * 255,
                                  cv2.invertAffineTransform(TYP_TO_TOP18), (w0, h0)) > 128
    plate18 = up(top18_in_typ)

    def raster(pts):
        m = np.zeros_like(plate)
        cv2.fillPoly(m, [np.int32(np.round(np.asarray(pts, float) * ss))], 1)
        return m

    def polys(mask, min_area_px=40, eps=1.0):
        cs, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        cs = sorted(cs, key=cv2.contourArea, reverse=True)
        return [world(cv2.approxPolyDP(c, eps * ss, True).reshape(-1, 2) / ss) for c in cs
                if cv2.contourArea(c) >= min_area_px * ss * ss]

    corridors = np.zeros_like(plate)
    for k, (c, d) in axes.items():
        n = np.array([-d[1], d[0]])
        hw = ARMS[k]['half_width_px']
        u0, u1 = CORRIDOR_U[k]
        corridors |= raster([c + d * u0 - n * hw, c + d * u1 - n * hw, c + d * u1 + n * hw, c + d * u0 + n * hw])
    cores = np.zeros_like(plate)
    core_px = []
    for cid, kind, centre, size, arm in CORES:
        c0, d = axes[arm]
        n = np.array([-d[1], d[0]])
        cc = np.array(centre, float)
        a2, b2 = size[0] / 2, size[1] / 2
        q = [cc - d * a2 - n * b2, cc + d * a2 - n * b2, cc + d * a2 + n * b2, cc - d * a2 + n * b2]
        if kind != 'lobby':
            cores |= raster(q)
    taken = (corridors | cores) & plate
    flat_all = np.zeros_like(plate)
    flat_18 = np.zeros_like(plate)
    shapes = []
    for f, q in zip(flats, flat_quads_px):
        m = raster(q) & plate & (1 - taken)
        taken |= m
        flat_all |= m
        if f['topFloor'] == 18:
            flat_18 |= m
        ps = polys(m)
        shapes.append(ps[0] if ps else f['quad'])
    for f, sh in zip(flats, shapes):
        f['shape'] = sh

    k_grow = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * 9 + 1, 2 * 9 + 1))    # ~0.2 m
    k_shrink = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * 46 + 1, 2 * 46 + 1))  # ~1 m
    k_clean = np.ones((7, 7), np.uint8)  # drops slivers thinner than ~0.15 m left along the flats' edges
    def common(pl, fl):
        return polys(cv2.morphologyEx(pl & (1 - fl) & (1 - cores), cv2.MORPH_OPEN, k_clean), min_area_px=25)
    return {
        'commons': common(plate, flat_all),
        'commons18': common(plate18, flat_18),
        'slab': polys(cv2.dilate(plate, k_grow)),
        'slab18': polys(cv2.dilate(plate18, k_grow)),
        'stilt': polys(cv2.erode(plate, k_shrink), min_area_px=200),
    }


if __name__ == '__main__':
    main('--check' in sys.argv)
