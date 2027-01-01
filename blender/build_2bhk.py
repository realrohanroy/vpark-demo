"""
V Park 2 BHK: photoreal build + 360° panorama renders (Blender 5.x, Cycles).

Builds the flat from blender/plan.json (exported from src/data/interior2bhk.ts),
dresses it to match the builder's interior renders, puts the same neighbourhood outside as the
web aerial view (vpark_city.py), and renders one equirectangular
panorama per tour spot into public/vpark/panos/2bhk/<spot>.jpg.

Run from vpark-demo/ (Blender needs no add-on for this):

  node blender/export_plan.mjs      (writes plan.json and city.json)
  blender -b --factory-startup -P blender/build_2bhk.py -- --preview --nodes drawing
  blender -b --factory-startup -P blender/build_2bhk.py -- --nodes all

Options after "--":
  --flat 2bhk|1rk   which flat to build (default 2bhk)
  --nodes a,b|all   spots to render (default: none, just build + save .blend)
  --res N           panorama width in px (height = N/2), default 3072 (use 4096 once the GPU works)
  --samples N       Cycles samples, default 40 (denoised, with path guiding on the CPU)
  --preview         quick look: 1536 px, saved to blender/out/previews/ (not the site)
  --no-city         leave the neighbourhood out (faster look at the furniture)
  --floor N         which floor the flat is on (sets the view out of the windows), default 8
  --skip-existing   don't re-render spots whose panorama file already exists (resume a stopped batch)
  --device D        CPU (default), CUDA or OPTIX (GPU needs NVIDIA driver 580+ on Blender 5.3)
  --exposure E      view exposure, default 0.3
  --blend PATH      where to save the .blend (default blender/out/vpark_2bhk.blend)
  --patches FILE    re-render only strips {spot: [[degrees right of image centre, half width], ...]} into --out;
                    blender/patch_panos.py blends them into the panoramas
  --out DIR         panorama folder (default public/vpark/panos/2bhk)

Conventions (same as the web tour):
  plan feet: origin = plan top-left, x right, z down the plan
  Blender metres: X = x*0.3048, Y = -z*0.3048, Z = height*0.3048
  Panorama camera at (x, EYE, z), rotation (90°, 0, 90°): image centre faces plan -x.
"""

import bpy
import bmesh
import json
import math
import os
import random
import sys
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vpark_city  # noqa: E402
import vpark_plants as plants  # noqa: E402

# ------------------------------------------------------------------ args

ARGV = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def arg(name, default=None, flag=False):
    if flag:
        return name in ARGV
    if name in ARGV:
        return ARGV[ARGV.index(name) + 1]
    return default


HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PREVIEW = arg('--preview', flag=True)
RES = int(arg('--res', 1536 if PREVIEW else 3072))
SAMPLES = int(arg('--samples', 40))
FLOOR = int(arg('--floor', 8))
FLAT_ID = arg('--flat', '2bhk').lower()   # 2bhk or 1rk
BLEND = os.path.abspath(arg('--blend', os.path.join(HERE, 'out', f'vpark_{FLAT_ID}.blend')))
OUT = os.path.abspath(arg('--out', os.path.join(ROOT, 'public', 'vpark', 'panos', FLAT_ID)))  # Blender reads a relative path from the drive root
NODES_ARG = arg('--nodes', '')

with open(os.path.join(HERE, 'plan.json' if FLAT_ID == '2bhk' else f'plan-{FLAT_ID}.json'), encoding='utf-8') as f:
    PLAN = json.load(f)

CEILING = PLAN['CEILING']
EYE = PLAN['EYE']
OPENING = PLAN['OPENING']
F = 0.3048  # feet -> metres
DROP_M = PLAN['STILT_HEIGHT'] + 4 + (FLOOR - 1) * PLAN['FLOOR_HEIGHT']  # same formula as the web tour

random.seed(7)


def P(x, z, y=0.0):
    """plan feet -> Blender metres"""
    return Vector((x * F, -z * F, y * F))


# ------------------------------------------------------------------ scene reset

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.unit_settings.system = 'METRIC'
    s.unit_settings.scale_length = 1.0
    return s


SCENE = reset()
COLLS = {}


def coll(name):
    if name not in COLLS:
        c = bpy.data.collections.new(name)
        SCENE.collection.children.link(c)
        COLLS[name] = c
    return COLLS[name]


# ------------------------------------------------------------------ node helpers

def sock(sockets, ident):
    for s in sockets:
        if s.identifier == ident or s.name == ident:
            return s
    raise KeyError(ident)


class NB:
    """Tiny node-tree builder."""

    def __init__(self, mat):
        mat.use_nodes = True
        self.nt = mat.node_tree
        self.nt.nodes.clear()
        self.out = self.nt.nodes.new('ShaderNodeOutputMaterial')
        self.x = 0

    def n(self, kind, **props):
        node = self.nt.nodes.new(kind)
        self.x -= 220
        node.location = (self.x, 0)
        inputs = props.pop('inputs', {})
        for k, v in props.items():
            setattr(node, k, v)
        for k, v in inputs.items():
            s = sock(node.inputs, k)
            if hasattr(v, 'is_output'):
                self.nt.links.new(v, s)
            else:
                s.default_value = v
        return node

    def link(self, a, b):
        self.nt.links.new(a, b)

    def math(self, op, a, b=0.0):
        m = self.n('ShaderNodeMath', operation=op)
        for i, v in enumerate((a, b)):
            if hasattr(v, 'is_output'):
                self.link(v, m.inputs[i])
            else:
                m.inputs[i].default_value = v
        return m.outputs[0]

    def mix(self, fac, a, b):
        m = self.n('ShaderNodeMix', data_type='RGBA')
        for ident, v in (('Factor_Float', fac), ('A_Color', a), ('B_Color', b)):
            s = sock(m.inputs, ident)
            if hasattr(v, 'is_output'):
                self.link(v, s)
            else:
                s.default_value = v
        return sock(m.outputs, 'Result_Color')

    def ramp(self, fac, stops):
        r = self.n('ShaderNodeValToRGB')
        self.link(fac, r.inputs[0])
        els = r.color_ramp.elements
        while len(els) > len(stops):
            els.remove(els[-1])
        while len(els) < len(stops):
            els.new(0.5)
        for e, (pos, col) in zip(els, stops):
            e.position = pos
            e.color = (*col, 1) if len(col) == 3 else col
        return r.outputs[0]

    def principled(self, **inputs):
        return self.n('ShaderNodeBsdfPrincipled', inputs=inputs)

    def finish(self, shader):
        self.link(shader, self.out.inputs['Surface'])


def world_pos(nb):
    return nb.n('ShaderNodeNewGeometry').outputs['Position']


def object_coords(nb):
    return nb.n('ShaderNodeTexCoord').outputs['Object']


def bump(nb, height, strength=0.2, dist=0.002):
    b = nb.n('ShaderNodeBump', inputs={'Strength': strength, 'Distance': dist})
    nb.link(height, sock(b.inputs, 'Height'))
    return b.outputs['Normal']


def lin(hex_or_rgb):
    """sRGB 0-1 or '#rrggbb' -> linear tuple"""
    if isinstance(hex_or_rgb, str):
        h = hex_or_rgb.lstrip('#')
        c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    else:
        c = list(hex_or_rgb)
    return tuple(((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in c)


# ------------------------------------------------------------------ materials

MATS = {}


def mat(name):
    m = bpy.data.materials.new('MAT_' + name)
    MATS[name] = m
    return m


def simple(name, color, rough, metal=0.0, **extra):
    nb = NB(mat(name))
    nb.finish(nb.principled(**{'Base Color': (*lin(color), 1), 'Roughness': rough, 'Metallic': metal, **extra}).outputs[0])


def tiles(name, size_ft, c1, c2, grout, rough, vein=False, offset=0.0, aspect=1.0, wall=False, gloss_coat=0.0):
    """Tiles laid in world space. vein=True adds soft marble veining."""
    nb = NB(mat(name))
    pos = world_pos(nb)
    if wall:
        # axis-aligned walls: run along X+Y, up along Z
        sep = nb.n('ShaderNodeSeparateXYZ')
        nb.link(pos, sep.inputs[0])
        along = nb.math('ADD', sep.outputs[0], sep.outputs[1])
        vec = nb.n('ShaderNodeCombineXYZ')
        nb.link(along, vec.inputs[0])
        nb.link(sep.outputs[2], vec.inputs[1])
        pos = vec.outputs[0]
    br = nb.n('ShaderNodeTexBrick', offset=offset, offset_frequency=2, squash=1.0, squash_frequency=2, inputs={
        'Color1': (*lin(c1), 1), 'Color2': (*lin(c2), 1), 'Mortar': (*lin(grout), 1),
        'Scale': 1.0, 'Mortar Size': 0.0018, 'Mortar Smooth': 0.2, 'Bias': 0.0,
        'Brick Width': size_ft * F * aspect, 'Row Height': size_ft * F})
    nb.link(pos, br.inputs['Vector'])
    col = br.outputs['Color']
    if vein:
        nz = nb.n('ShaderNodeTexNoise', inputs={'Scale': 1.4, 'Detail': 6.0, 'Roughness': 0.6, 'Distortion': 0.0})
        nb.link(pos, nz.inputs['Vector'])
        wave = nb.n('ShaderNodeTexWave', wave_type='BANDS', bands_direction='DIAGONAL', inputs={
            'Scale': 0.5, 'Distortion': 4.0, 'Detail': 6.0, 'Detail Scale': 1.5, 'Detail Roughness': 0.65})
        nb.link(nz.outputs['Color'], wave.inputs['Vector'])
        veins = nb.ramp(wave.outputs['Fac'], [(0.0, (0.86, 0.86, 0.86)), (0.012, (0.94, 0.94, 0.94)), (0.035, (1, 1, 1)), (1.0, (1, 1, 1))])
        cloud = nb.ramp(nz.outputs['Fac'], [(0.3, (0.985, 0.985, 0.985)), (0.7, (1, 1, 1))])
        tone = nb.n('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY')
        sock(tone.inputs, 'Factor_Float').default_value = 1.0
        nb.link(br.outputs['Color'], sock(tone.inputs, 'A_Color'))
        nb.link(veins, sock(tone.inputs, 'B_Color'))
        tone2 = nb.n('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY')
        sock(tone2.inputs, 'Factor_Float').default_value = 1.0
        nb.link(sock(tone.outputs, 'Result_Color'), sock(tone2.inputs, 'A_Color'))
        nb.link(cloud, sock(tone2.inputs, 'B_Color'))
        col = sock(tone2.outputs, 'Result_Color')
    groove = br.outputs['Fac']  # 1 in the grout line
    r = nb.math('ADD', nb.math('MULTIPLY', groove, 0.75 - rough), rough)
    # faint polishing streaks so reflections are not perfectly clean
    smudge = nb.n('ShaderNodeTexNoise', inputs={'Scale': 3.0, 'Detail': 3.0})
    nb.link(pos, smudge.inputs['Vector'])
    r = nb.math('ADD', r, nb.math('MULTIPLY', nb.math('SUBTRACT', smudge.outputs['Fac'], 0.5), 0.08))
    n = bump(nb, nb.math('SUBTRACT', 1.0, groove), 0.35, 0.0015)
    sh = nb.principled(**{'Base Color': col, 'Roughness': r, 'Normal': n, 'Coat Weight': gloss_coat, 'Coat Roughness': 0.05})
    nb.finish(sh.outputs[0])
    return MATS[name]


def wood(name, light, dark, rough, plank=None):
    """
    Veneer: long growth-ring contours, fine fibres and open pores, all procedural. The grain follows the
    longest side of each piece (object property "grain" = a rotation) and every piece gets its own cut.
    """
    nb = NB(mat(name))
    co = object_coords(nb)
    turn = nb.n('ShaderNodeAttribute', attribute_type='OBJECT', attribute_name='grain')
    mp = nb.n('ShaderNodeMapping')
    nb.link(co, mp.inputs['Vector'])
    nb.link(turn.outputs['Vector'], mp.inputs['Rotation'])
    # a face cut across the grain would show bullseyes; veneer never does, so lay the grain along it instead
    nr = nb.n('ShaderNodeMapping', vector_type='NORMAL')
    nb.link(nb.n('ShaderNodeTexCoord').outputs['Normal'], nr.inputs['Vector'])
    nb.link(turn.outputs['Vector'], nr.inputs['Rotation'])
    nx, c3 = nb.n('ShaderNodeSeparateXYZ'), nb.n('ShaderNodeSeparateXYZ')
    nb.link(nr.outputs[0], nx.inputs[0])
    nb.link(mp.outputs[0], c3.inputs[0])
    end = nb.math('GREATER_THAN', nb.math('ABSOLUTE', nx.outputs[0]), 0.7)
    swap = nb.n('ShaderNodeCombineXYZ')
    for i, j in enumerate((1, 0, 2)):
        nb.link(c3.outputs[j], swap.inputs[i])
    pick = nb.n('ShaderNodeMix', data_type='VECTOR')
    nb.link(end, sock(pick.inputs, 'Factor_Float'))
    nb.link(mp.outputs[0], sock(pick.inputs, 'A_Vector'))
    nb.link(swap.outputs[0], sock(pick.inputs, 'B_Vector'))
    own = nb.n('ShaderNodeVectorMath', operation='ADD')
    nb.link(sock(pick.outputs, 'Result_Vector'), own.inputs[0])
    cut = nb.n('ShaderNodeCombineXYZ')
    rnd = nb.n('ShaderNodeObjectInfo').outputs['Random']
    for i, k in enumerate((13.0, 5.0, 9.0)):
        nb.link(nb.math('MULTIPLY', rnd, k), cut.inputs[i])
    nb.link(cut.outputs[0], own.inputs[1])

    def stretched(sx, sy, scale, detail):
        m = nb.n('ShaderNodeMapping', inputs={'Scale': (sx, sy, sy)})
        nb.link(own.outputs[0], m.inputs['Vector'])
        t = nb.n('ShaderNodeTexNoise', inputs={'Scale': scale, 'Detail': detail, 'Roughness': 0.6})
        nb.link(m.outputs[0], t.inputs['Vector'])
        return t.outputs[0]

    field = stretched(0.35, 3.2, 1.0, 1.5)
    ring = nb.math('PINGPONG', nb.math('MULTIPLY', field, 13.0), 1.0)       # contour lines = growth rings
    fibre = stretched(4.0, 170.0, 1.0, 3.0)
    tone = stretched(0.5, 6.0, 1.0, 2.0)
    fac = nb.math('ADD', nb.math('MULTIPLY', ring, 0.34), nb.math('ADD', nb.math('MULTIPLY', fibre, 0.46), nb.math('MULTIPLY', tone, 0.3)))
    col = nb.ramp(fac, [(0.3, lin(dark)), (0.72, lin(light))])
    pores = nb.ramp(fibre, [(0.34, (0, 0, 0)), (0.44, (1, 1, 1))])
    r = nb.math('ADD', rough, nb.math('MULTIPLY', nb.math('SUBTRACT', 1.0, fibre), 0.16))
    sh = nb.principled(**{'Base Color': col, 'Roughness': r, 'Coat Weight': 0.15, 'Coat Roughness': 0.3,
                          'Normal': bump(nb, pores, 0.12, 0.0006)})
    nb.finish(sh.outputs[0])


def marble(name, base, vein, rough=0.08, scale=0.7, amount=1.0):
    """Veins are the zero-lines of warped noise: a few bold ones, many hairlines, clouds in between."""
    nb = NB(mat(name))
    co = object_coords(nb)
    warp = nb.n('ShaderNodeTexNoise', inputs={'Scale': scale * 1.6, 'Detail': 5.0, 'Roughness': 0.6})
    nb.link(co, warp.inputs['Vector'])
    wv = nb.n('ShaderNodeVectorMath', operation='MULTIPLY_ADD')
    nb.link(warp.outputs['Color'], wv.inputs[0])
    wv.inputs[1].default_value = (0.9, 0.9, 0.9)
    nb.link(co, wv.inputs[2])

    def lines(sc, width, detail):
        t = nb.n('ShaderNodeTexNoise', inputs={'Scale': sc, 'Detail': detail, 'Roughness': 0.5})
        nb.link(wv.outputs[0], t.inputs['Vector'])
        d = nb.math('ABSOLUTE', nb.math('SUBTRACT', t.outputs[0], 0.5))
        return nb.ramp(d, [(0.0, (1, 1, 1)), (width * 0.3, (0.55, 0.55, 0.55)), (width, (0, 0, 0))])

    bold = lines(scale * 1.1, 0.02, 2.0)
    fine = lines(scale * 3.6, 0.012, 3.0)
    here = nb.n('ShaderNodeTexNoise', inputs={'Scale': scale * 1.4, 'Detail': 2.0})
    nb.link(co, here.inputs['Vector'])
    k = nb.math('ADD', nb.math('MULTIPLY', bold, 0.75), nb.math('MULTIPLY', fine, 0.3))
    k = nb.math('MULTIPLY', k, nb.math('MULTIPLY', nb.ramp(here.outputs[0], [(0.38, (0.1, 0.1, 0.1)), (0.62, (1, 1, 1))]), amount))
    cloud = nb.ramp(warp.outputs[0], [(0.35, tuple(c * 0.93 for c in lin(base))), (0.65, lin(base))])
    col = nb.mix(k, cloud, (*lin(vein), 1))
    sh = nb.principled(**{'Base Color': col, 'Roughness': rough, 'Coat Weight': 0.3, 'Coat Roughness': 0.03})
    nb.finish(sh.outputs[0])


def fabric(name, color, sheen=0.35, pattern=None, wrinkle=0.0, slub=1.0):
    """
    Woven cloth: crossed threads with slubs as relief, a touch of sheen, colour drifting slightly.
    wrinkle > 0 adds true displacement (metres) for dense meshes: cushions, duvets, pillows.
    """
    nb = NB(mat(name))
    co = object_coords(nb)

    def threads(sx, sy, sz):
        m = nb.n('ShaderNodeMapping', inputs={'Scale': (sx, sy, sz)})
        nb.link(co, m.inputs['Vector'])
        t = nb.n('ShaderNodeTexNoise', inputs={'Scale': 1.0, 'Detail': 2.0})
        nb.link(m.outputs[0], t.inputs['Vector'])
        return t.outputs[0]

    warp, weft = threads(420.0, 26.0, 420.0), threads(26.0, 420.0, 26.0)
    weave = nb.math('ADD', nb.math('MULTIPLY', warp, 0.5), nb.math('MULTIPLY', weft, 0.5))
    drift = nb.n('ShaderNodeTexNoise', inputs={'Scale': 3.0, 'Detail': 3.0})
    nb.link(co, drift.inputs['Vector'])
    k = nb.math('ADD', 0.78, nb.math('ADD', nb.math('MULTIPLY', weave, 0.32 * slub), nb.math('MULTIPLY', drift.outputs[0], 0.12)))
    col = (*lin(color), 1)
    if pattern:
        c2, sc = pattern
        st = nb.n('ShaderNodeTexWave', wave_type='BANDS', bands_direction='X', inputs={'Scale': sc, 'Distortion': 0.4})
        nb.link(co, st.inputs['Vector'])
        col = nb.mix(nb.ramp(st.outputs['Fac'], [(0.45, (0, 0, 0)), (0.55, (1, 1, 1))]), col, (*lin(c2), 1))
    col = scaled(nb, col, k)
    sh = nb.principled(**{'Base Color': col, 'Roughness': 0.9, 'Sheen Weight': sheen, 'Sheen Roughness': 0.45,
                          'Normal': bump(nb, weave, 0.45, 0.0012)})
    nb.finish(sh.outputs[0])
    if wrinkle:
        displace(nb, name, co, wrinkle)


def scaled(nb, col, k):
    v = nb.n('ShaderNodeVectorMath', operation='SCALE')
    if hasattr(col, 'is_output'):
        nb.link(col, v.inputs[0])
    else:
        v.inputs[0].default_value = col[:3]
    nb.link(k, v.inputs['Scale'])
    return v.outputs[0]


def displace(nb, name, co, amount):
    """Real displacement: soft dents plus creases (ridged noise), moved along the normal at render time."""
    off = nb.n('ShaderNodeVectorMath', operation='ADD')
    nb.link(co, off.inputs[0])
    rnd = nb.n('ShaderNodeCombineXYZ')
    r = nb.n('ShaderNodeObjectInfo').outputs['Random']
    for i, k in enumerate((31.0, 17.0, 23.0)):
        nb.link(nb.math('MULTIPLY', r, k), rnd.inputs[i])
    nb.link(rnd.outputs[0], off.inputs[1])
    a = nb.n('ShaderNodeTexNoise', inputs={'Scale': 2.6, 'Detail': 2.0, 'Roughness': 0.4, 'Distortion': 0.5})
    b = nb.n('ShaderNodeTexNoise', inputs={'Scale': 2.9, 'Detail': 1.0, 'Roughness': 0.4, 'Distortion': 0.8})
    nb.link(off.outputs[0], a.inputs['Vector'])
    nb.link(off.outputs[0], b.inputs['Vector'])
    crease = nb.math('POWER', nb.math('SUBTRACT', 1.0, nb.math('MULTIPLY', nb.math('ABSOLUTE', nb.math('SUBTRACT', b.outputs[0], 0.5)), 2.0)), 7.0)
    h = nb.math('ADD', a.outputs[0], nb.math('MULTIPLY', crease, 0.32))
    d = nb.n('ShaderNodeDisplacement', inputs={'Midlevel': 0.62, 'Scale': amount})
    nb.link(h, d.inputs['Height'])
    nb.link(d.outputs[0], nb.out.inputs['Displacement'])
    MATS[name].displacement_method = 'BOTH'


def rug(name, field, line, border):
    """Hand-tufted rug: tone-on-tone lattice, a border, and pile that catches the light."""
    nb = NB(mat(name))
    co = object_coords(nb)
    g = nb.n('ShaderNodeSeparateXYZ')
    nb.link(nb.n('ShaderNodeTexCoord').outputs['Generated'], g.inputs[0])
    o = nb.n('ShaderNodeSeparateXYZ')
    wob = nb.n('ShaderNodeTexNoise', inputs={'Scale': 24.0, 'Detail': 3.0})
    nb.link(co, wob.inputs['Vector'])
    nb.link(co, o.inputs[0])
    w = nb.math('MULTIPLY', nb.math('SUBTRACT', wob.outputs[0], 0.5), 0.05)
    a = nb.math('ADD', nb.math('MULTIPLY', nb.math('ADD', o.outputs[0], o.outputs[1]), 4.2), w)
    b = nb.math('ADD', nb.math('MULTIPLY', nb.math('SUBTRACT', o.outputs[0], o.outputs[1]), 4.2), w)
    near = lambda t, wd: nb.math('LESS_THAN', nb.math('ABSOLUTE', nb.math('SUBTRACT', nb.math('FRACT', t), 0.5)), wd)
    lat = nb.math('MAXIMUM', near(a, 0.035), near(b, 0.035))
    edge = nb.math('MINIMUM', nb.math('MINIMUM', g.outputs[0], nb.math('SUBTRACT', 1.0, g.outputs[0])),
                   nb.math('MINIMUM', g.outputs[1], nb.math('SUBTRACT', 1.0, g.outputs[1])))
    col = nb.mix(lat, (*lin(field), 1), (*lin(line), 1))
    col = nb.mix(nb.math('LESS_THAN', edge, 0.07), col, (*lin(border), 1))
    col = nb.mix(nb.math('MULTIPLY', nb.math('LESS_THAN', edge, 0.08), nb.math('GREATER_THAN', edge, 0.07)), col, (*lin(line), 1))
    pile = nb.n('ShaderNodeTexNoise', inputs={'Scale': 190.0, 'Detail': 3.0, 'Roughness': 0.7})
    brush = nb.n('ShaderNodeTexNoise', inputs={'Scale': 3.5, 'Detail': 3.0})
    nb.link(co, pile.inputs['Vector'])
    nb.link(co, brush.inputs['Vector'])
    k = nb.math('ADD', 0.55, nb.math('ADD', nb.math('MULTIPLY', pile.outputs[0], 0.6), nb.math('MULTIPLY', brush.outputs[0], 0.3)))
    sh = nb.principled(**{'Base Color': scaled(nb, col, k), 'Roughness': 1.0, 'Sheen Weight': 0.4, 'Sheen Roughness': 0.6,
                          'Normal': bump(nb, nb.math('ADD', pile.outputs[0], nb.math('MULTIPLY', lat, -0.4)), 0.8, 0.006)})
    nb.finish(sh.outputs[0])


def glass(name, tint=(0.95, 0.97, 0.97), view=1.0):
    """
    Thin architectural pane: see-through plus a Fresnel reflection, no refraction (a real pane barely bends light).
    view < 1 holds back the daylight for the camera only, the way photographers blend a window exposure.
    """
    nb = NB(mat(name))
    lp = nb.n('ShaderNodeLightPath')
    t = nb.n('ShaderNodeBsdfTransparent', inputs={'Color': (*tint, 1)})
    if view < 1:
        nb.link(nb.mix(lp.outputs['Is Camera Ray'], (*tint, 1), (*(c * view for c in tint), 1)), t.inputs[0])
    g = nb.n('ShaderNodeBsdfAnisotropic', inputs={'Roughness': 0.0})
    # Schlick's Fresnel from |cos|, so both faces of the pane behave the same (no black total reflection inside)
    geo = nb.n('ShaderNodeNewGeometry')
    dot = nb.n('ShaderNodeVectorMath', operation='DOT_PRODUCT')
    nb.link(geo.outputs['Normal'], dot.inputs[0])
    nb.link(geo.outputs['Incoming'], dot.inputs[1])
    graze = nb.math('SUBTRACT', 1.0, nb.math('MINIMUM', nb.math('ABSOLUTE', dot.outputs['Value']), 1.0))
    fr = nb.math('ADD', 0.035, nb.math('MULTIPLY', nb.math('POWER', graze, 5.0), 0.9))
    ms = nb.n('ShaderNodeMixShader')
    nb.link(nb.math('MULTIPLY', fr, nb.math('SUBTRACT', 1.0, lp.outputs['Is Shadow Ray'])), ms.inputs[0])
    nb.link(t.outputs[0], ms.inputs[1])
    nb.link(g.outputs[0], ms.inputs[2])
    nb.finish(ms.outputs[0])


def emissive(name, color, strength):
    nb = NB(mat(name))
    e = nb.n('ShaderNodeEmission', inputs={'Color': (*color, 1), 'Strength': strength})
    nb.finish(e.outputs[0])


def walls_material():
    """Greige matte paint, with tiled zones (toilets to 7 ft, kitchen backsplash) picked out by world position."""
    nb = NB(mat('wall'))
    pos = world_pos(nb)
    sep = nb.n('ShaderNodeSeparateXYZ')
    nb.link(pos, sep.inputs[0])
    px = nb.math('DIVIDE', sep.outputs[0], F)
    pz = nb.math('DIVIDE', nb.math('MULTIPLY', sep.outputs[1], -1.0), F)
    ph = nb.math('DIVIDE', sep.outputs[2], F)

    def inside(x1, z1, x2, z2, h1, h2):
        m = nb.math('MULTIPLY', nb.math('GREATER_THAN', px, x1), nb.math('LESS_THAN', px, x2))
        m = nb.math('MULTIPLY', m, nb.math('GREATER_THAN', pz, z1))
        m = nb.math('MULTIPLY', m, nb.math('LESS_THAN', pz, z2))
        m = nb.math('MULTIPLY', m, nb.math('GREATER_THAN', ph, h1))
        return nb.math('MULTIPLY', m, nb.math('LESS_THAN', ph, h2))

    if FLAT_ID == '1rk':
        bath = inside(11.065, 0.0, 16.14, 7.56, -1, 7.0)
        splash = inside(0.0, 11.2, 0.5, 19.3, 3.0, 5.2)
    else:
        bath = nb.math('MAXIMUM', inside(3.705, 12.595, 8.83, 20.065, -1, 7.0), inside(3.705, 20.065, 8.83, 27.535, -1, 7.0))
        splash = nb.math('MAXIMUM', inside(14.33, 8.5, 14.8, 15.45, 3.0, 5.2), inside(14.33, 8.5, 20.1, 8.9, 3.0, 5.2))

    # paint
    speck = nb.n('ShaderNodeTexNoise', inputs={'Scale': 900.0, 'Detail': 2.0})
    nb.link(pos, speck.inputs['Vector'])
    paint = nb.principled(**{'Base Color': (*lin('#dcd9d3'), 1), 'Roughness': 0.88,
                             'Normal': bump(nb, speck.outputs['Fac'], 0.06, 0.0005)})

    def tile_bsdf(size, c1, c2, grout, rough, aspect, offset):
        sep2 = nb.n('ShaderNodeSeparateXYZ')
        nb.link(pos, sep2.inputs[0])
        vec = nb.n('ShaderNodeCombineXYZ')
        nb.link(nb.math('ADD', sep2.outputs[0], sep2.outputs[1]), vec.inputs[0])
        nb.link(sep2.outputs[2], vec.inputs[1])
        br = nb.n('ShaderNodeTexBrick', offset=offset, offset_frequency=2, squash=1.0, squash_frequency=2, inputs={
            'Color1': (*lin(c1), 1), 'Color2': (*lin(c2), 1), 'Mortar': (*lin(grout), 1), 'Scale': 1.0,
            'Mortar Size': 0.0018, 'Bias': 0.0, 'Brick Width': size * F * aspect, 'Row Height': size * F})
        nb.link(vec.outputs[0], br.inputs['Vector'])
        r = nb.math('ADD', nb.math('MULTIPLY', br.outputs['Fac'], 0.6), rough)
        return nb.principled(**{'Base Color': br.outputs['Color'], 'Roughness': r,
                                'Normal': bump(nb, nb.math('SUBTRACT', 1.0, br.outputs['Fac']), 0.4, 0.0015)})

    bath_t = tile_bsdf(2.0, '#e6e3dd', '#dfdbd4', '#c2bdb5', 0.18, 0.5, 0.0)       # 1x2 ft stacked, greige
    splash_t = tile_bsdf(0.25, '#f1efea', '#e8e5df', '#bcb7ae', 0.06, 2.0, 0.5)    # white subway
    m1 = nb.n('ShaderNodeMixShader')
    nb.link(bath, m1.inputs[0])
    nb.link(paint.outputs[0], m1.inputs[1])
    nb.link(bath_t.outputs[0], m1.inputs[2])
    m2 = nb.n('ShaderNodeMixShader')
    nb.link(splash, m2.inputs[0])
    nb.link(m1.outputs[0], m2.inputs[1])
    nb.link(splash_t.outputs[0], m2.inputs[2])
    skirt = nb.math('MULTIPLY', nb.math('LESS_THAN', ph, 0.33), nb.math('SUBTRACT', 1.0, bath))
    line = nb.math('GREATER_THAN', ph, 0.315)   # shadow gap above the skirting tile
    sk = nb.principled(**{'Base Color': nb.mix(line, (*lin('#d6d4d0'), 1), (0.12, 0.11, 0.1, 1)), 'Roughness': 0.15})
    m3 = nb.n('ShaderNodeMixShader')
    nb.link(skirt, m3.inputs[0])
    nb.link(m2.outputs[0], m3.inputs[1])
    nb.link(sk.outputs[0], m3.inputs[2])
    nb.finish(m3.outputs[0])


def foliage():
    """Alpha-masked leaves (the outline is cut in the shader) and bark for the fractal plants."""
    plants.bark_material(NB(mat('bark')), lin, '#5a4632', '#8a7355')
    plants.leaf_material(NB(mat('leafRubber')), lin, 'blade', '#1f3d1c', '#4f7a38', 0.22)
    plants.leaf_material(NB(mat('leafPalm')), lin, 'blade', '#35591f', '#7d9f45', 0.4)
    plants.leaf_material(NB(mat('leafShrub')), lin, 'blade', '#35601f', '#86a94a', 0.4)
    nb = NB(mat('soil'))
    nz = nb.n('ShaderNodeTexNoise', inputs={'Scale': 60.0, 'Detail': 6.0})
    nb.link(object_coords(nb), nz.inputs['Vector'])
    nb.finish(nb.principled(**{'Base Color': nb.ramp(nz.outputs[0], [(0.3, lin('#2c2018')), (0.7, lin('#5a4635'))]), 'Roughness': 1.0,
                               'Normal': bump(nb, nz.outputs[0], 1.0, 0.01)}).outputs[0])


def curtain_cloth():
    """Linen drape that glows a little when the sun is behind it."""
    nb = NB(mat('drape'))
    nz = nb.n('ShaderNodeTexNoise', inputs={'Scale': 300.0, 'Detail': 2.0})
    nb.link(object_coords(nb), nz.inputs['Vector'])
    p = nb.principled(**{'Base Color': (*lin('#e9e2d5'), 1), 'Roughness': 0.95, 'Normal': bump(nb, nz.outputs[0], 0.3, 0.001)})
    t = nb.n('ShaderNodeBsdfTranslucent', inputs={'Color': (*lin('#efe6d4'), 1)})
    ms = nb.n('ShaderNodeMixShader')
    ms.inputs[0].default_value = 0.35
    nb.link(p.outputs[0], ms.inputs[1])
    nb.link(t.outputs[0], ms.inputs[2])
    nb.finish(ms.outputs[0])


def terrazzo(name, base):
    nb = NB(mat(name))
    vo = nb.n('ShaderNodeTexVoronoi', inputs={'Scale': 70.0})
    nb.link(object_coords(nb), vo.inputs['Vector'])
    chip = nb.math('LESS_THAN', vo.outputs['Distance'], 0.3)
    hue = nb.n('ShaderNodeSeparateColor')
    nb.link(vo.outputs['Color'], hue.inputs[0])
    chips = nb.ramp(hue.outputs[0], [(0.0, lin('#8f7f6a')), (0.4, lin('#efe6d8')), (0.7, lin('#a5826a')), (1.0, lin('#6f6a64'))])
    nb.finish(nb.principled(**{'Base Color': nb.mix(chip, (*lin(base), 1), chips), 'Roughness': 0.5}).outputs[0])


def painting():
    nb = NB(mat('painting'))
    co = object_coords(nb)
    nz = nb.n('ShaderNodeTexNoise', inputs={'Scale': 2.2, 'Detail': 3.0, 'Distortion': 2.0})
    nb.link(co, nz.inputs['Vector'])
    col = nb.ramp(nz.outputs['Fac'], [(0.3, lin('#e9e2d6')), (0.48, lin('#c39867')), (0.56, lin('#5d6f86')), (0.7, lin('#efe9df'))])
    nb.finish(nb.principled(**{'Base Color': col, 'Roughness': 0.8}).outputs[0])


def lamp_shade():
    nb = NB(mat('lampShade'))
    p = nb.principled(**{'Base Color': (*lin('#efe3cc'), 1), 'Roughness': 0.9})
    tr = nb.n('ShaderNodeBsdfTranslucent', inputs={'Color': (*lin('#ffd9a0'), 1)})
    ms = nb.n('ShaderNodeMixShader')
    ms.inputs[0].default_value = 0.6
    nb.link(p.outputs[0], ms.inputs[1])
    nb.link(tr.outputs[0], ms.inputs[2])
    nb.finish(ms.outputs[0])


def build_materials():
    walls_material()
    simple('ceiling', '#f4f2ee', 0.92)
    simple('bulkhead', '#f4f2ee', 0.92)
    tiles('tile', 2.0, '#dcdbd8', '#d4d3d0', '#b4b3b0', 0.1, vein=True, gloss_coat=0.0)      # 2x2 ft polished vitrified
    tiles('bath', 1.0, '#b3afa8', '#aaa69e', '#918c84', 0.4)
    tiles('deck', 0.5, '#8a6a4c', '#7a5a3e', '#3a2d22', 0.6, offset=0.5, aspect=8.0)        # WPC decking planks
    simple('ledge', '#bdb7ad', 0.9)
    simple('slab', '#cfcac2', 0.75)
    marble('marble', '#efede9', '#8d8a86', 0.08, scale=1.1, amount=0.7)
    marble('tvMarble', '#efedea', '#77726c', 0.1, scale=0.55)
    wood('wood', '#8a6446', '#573a27', 0.4)
    wood('lightWood', '#c3a07a', '#a27e59', 0.45)
    wood('doorWood', '#6f4d38', '#432c1e', 0.38)
    simple('lacquer', '#6f737b', 0.32)
    fabric('fabric', '#a9a49c', wrinkle=0.006)
    fabric('beige', '#cdbfa8', wrinkle=0.005)
    fabric('blue', '#56708f', wrinkle=0.012)
    fabric('terracotta', '#b4674d', wrinkle=0.012)
    fabric('cushion', '#e9e4da', wrinkle=0.009)
    fabric('linen', '#f1eee8', 0.15, wrinkle=0.012, slub=0.5)         # sheets and pillowcases
    fabric('duvet', '#d9d0c2', 0.15, wrinkle=0.02, slub=0.6)
    fabric('duvetBlue', '#62758c', 0.25, wrinkle=0.02, slub=0.8)
    fabric('throw', '#54493f', 0.5, pattern=('#6a5d50', 9.0), wrinkle=0.01)
    fabric('throwLight', '#d8d0c3', 0.5, pattern=('#c6bcab', 9.0), wrinkle=0.01)
    fabric('towel', '#dfd6c6', 0.6, wrinkle=0.006)
    fabric('flat', '#cdbfa8')                                          # upholstered boards, no displacement
    curtain_cloth()
    rug('rugA', '#cfc5b6', '#b9ab97', '#bfb19c')
    rug('rugB', '#a3aeb4', '#8797a0', '#929fa8')
    simple('terracottaGlaze', '#a9674c', 0.3, **{'Coat Weight': 0.3})
    simple('bookA', '#33475b', 0.6)
    simple('bookB', '#d9d2c4', 0.6)
    simple('bookC', '#a3553d', 0.6)
    simple('ceramic', '#fbfbf9', 0.06, **{'Coat Weight': 0.6})
    simple('chrome', '#d8dbe0', 0.07, 1.0)
    simple('brass', '#b08d57', 0.25, 1.0)
    simple('paper', '#f4f1ea', 0.8)
    simple('mirror', '#f2f4f5', 0.0, 1.0)
    simple('black', '#1c1d20', 0.3)
    simple('screen', '#050506', 0.04, **{'Coat Weight': 1.0})
    marble('stone', '#2a2b2e', '#57585c', 0.08, scale=2.5)
    simple('kitchenBase', '#5b6871', 0.42)
    simple('kitchenUpper', '#ece7de', 0.3)
    simple('steel', '#c3c7cc', 0.28, 1.0, **{'Anisotropic': 0.5})
    glass('glass', view=0.72)   # a pane has two faces: 0.72 x 0.72 = 0.5
    glass('showerGlass', (0.95, 0.985, 0.975))
    simple('frame', '#3b3d40', 0.45)
    simple('trim', '#2a2b2d', 0.35)
    foliage()
    terrazzo('pot', '#c9baa4')
    painting()
    lamp_shade()
    emissive('glow', (1.0, 0.93, 0.85), 12.0)
    emissive('led', (1.0, 0.9, 0.78), 6.0)
    simple('fan', '#f2f0ec', 0.35)


# ------------------------------------------------------------------ geometry helpers

BEVEL = {  # material -> (width m, segments)
    'fabric': (0.03, 3), 'beige': (0.035, 3), 'linen': (0.03, 3), 'blue': (0.02, 3), 'terracotta': (0.03, 3),
    'throw': (0.01, 2),
    'wood': (0.004, 2), 'lightWood': (0.004, 2), 'doorWood': (0.003, 2), 'marble': (0.004, 2),
    'tvMarble': (0.003, 2), 'stone': (0.004, 2), 'lacquer': (0.004, 2), 'kitchenBase': (0.003, 2),
    'kitchenUpper': (0.003, 2), 'ceramic': (0.02, 3), 'pot': (0.01, 2), 'steel': (0.002, 1), 'black': (0.003, 2),
}
COUNTER = {}


def uname(base):
    COUNTER[base] = COUNTER.get(base, 0) + 1
    return f'{base}_{COUNTER[base]:03d}'


def link(o, c):
    coll(c).objects.link(o)
    return o


def finish_obj(o, m, bevel=None):
    if m:
        o.data.materials.append(MATS[m])
    if m in ('wood', 'lightWood', 'doorWood'):
        xs = [max(v.co[i] for v in o.data.vertices) - min(v.co[i] for v in o.data.vertices) for i in range(3)]
        o['grain'] = {0: (0.0, 0.0, 0.0), 1: (0.0, 0.0, math.pi / 2), 2: (0.0, math.pi / 2, 0.0)}[xs.index(max(xs))]
    b = bevel if bevel is not None else BEVEL.get(m)
    if b:
        w, seg = b
        dims = o.dimensions
        w = min(w, 0.45 * min(d for d in dims if d > 0))
        if w > 0.0005:
            mod = o.modifiers.new('Bevel', 'BEVEL')
            mod.width = w
            mod.segments = seg
            mod.limit_method = 'ANGLE'
            try:
                mod.harden_normals = True
            except Exception:
                pass
            for p in o.data.polygons:
                p.use_smooth = True
    return o


def box_mesh(name, sx, sy, sz):
    hx, hy, hz = sx / 2, sy / 2, sz / 2
    v = [(-hx, -hy, -hz), (hx, -hy, -hz), (hx, hy, -hz), (-hx, hy, -hz),
         (-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(v, [], f)
    me.update()
    return me


def box(name, loc, size, m, c, rot=(0, 0, 0), bevel=None):
    o = bpy.data.objects.new(name, box_mesh(name, *size))
    o.location = loc
    o.rotation_euler = rot
    link(o, c)
    o.dimensions  # noqa
    return finish_obj(o, m, bevel)


def bx(r, y, m, c='COL_Furniture', name='SM_Box', bevel=None):
    x1, z1, x2, z2 = r
    return box(uname(name), P((x1 + x2) / 2, (z1 + z2) / 2, (y[0] + y[1]) / 2),
               ((x2 - x1) * F, (z2 - z1) * F, (y[1] - y[0]) * F), m, c, bevel=bevel)


def cy(x, z, r, y, m, c='COL_Furniture', seg=32, name='SM_Cyl', bevel=None):
    me = bpy.data.meshes.new(uname(name))
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r * F, radius2=r * F, depth=(y[1] - y[0]) * F)
    for fc in bm.faces:
        fc.smooth = abs(fc.normal.z) < 0.5
    bm.to_mesh(me)
    bm.free()
    o = link(bpy.data.objects.new(me.name, me), c)
    o.location = P(x, z, (y[0] + y[1]) / 2)
    return finish_obj(o, m, bevel if bevel is not None else (0.003, 2) if m in ('marble', 'wood', 'black', 'pot') else 0)


def crease(x, y, s):
    return math.sin(x * 2.1 + s) * math.sin(y * 1.7 + s * 2.3) * 0.5 + math.sin(x * 4.3 - y * 3.1 + s) * 0.3


def soft_mesh(w, d, h, kind, step=0.018):
    """
    Dense cushion mesh (metres). 'pillow' is full in the middle and pinched to a seam; 'pad' keeps its outline
    with rolled edges and a slight crown. The fabric's displacement adds the creases on top.
    """
    dims = [w, d, h]
    thin = dims.index(min(dims))
    a, b = [i for i in range(3) if i != thin]
    na, nb_ = (max(8, min(110, round(dims[i] / step))) for i in (a, b))
    layers = 2 if kind == 'pillow' else max(5, round(dims[thin] / step / 1.5))
    T, seed = dims[thin], random.random() * 20
    verts, faces = [], []

    def put(ua, ub, t):
        p = [0, 0, 0]
        p[a], p[b] = ua * dims[a] / 2, ub * dims[b] / 2
        if kind == 'pillow':
            fill = (max(0, 1 - abs(ua) ** 2.6) * max(0, 1 - abs(ub) ** 2.6)) ** 0.5
            p[thin] = t * T / 2 * (0.05 + 1.05 * fill) * (1 + 0.06 * crease(p[a] * 9, p[b] * 9, seed))
            p[a] *= 1 - 0.07 * (1 - ub * ub) * abs(ua)
            p[b] *= 1 - 0.07 * (1 - ua * ua) * abs(ub)
        else:
            r = min(0.05, T * 0.42)
            ea = max(0, abs(p[a]) - (dims[a] / 2 - r)) / r
            eb = max(0, abs(p[b]) - (dims[b] / 2 - r)) / r
            e = min(1, math.hypot(ea, eb))
            k = math.sqrt(max(0, 1 - e * e))
            p[thin] = t * (T / 2 - r + r * k)
            if t > 0:
                p[thin] += 0.012 * (1 - ua * ua) * (1 - ub * ub)
        return p

    def ease(i, n):  # more rows near the edges, where the roll is
        return math.sin((i / n - 0.5) * math.pi) * 0.5 + (i / n - 0.5) * 1.0

    idx = {}
    for side in (-1, 1):
        for i in range(na + 1):
            for j in range(nb_ + 1):
                idx[side, i, j] = len(verts)
                verts.append(put(ease(i, na), ease(j, nb_), side))
    flip = (thin == 1)
    for side in (-1, 1):
        for i in range(na):
            for j in range(nb_):
                q = (idx[side, i, j], idx[side, i + 1, j], idx[side, i + 1, j + 1], idx[side, i, j + 1])
                faces.append(q if (side > 0) != flip else q[::-1])
    ring = [(i, 0) for i in range(na)] + [(na, j) for j in range(nb_)] + [(i, nb_) for i in range(na, 0, -1)] + [(0, j) for j in range(nb_, 0, -1)]
    prev = [idx[-1, i, j] for i, j in ring]
    for l in range(1, layers + 1):
        if l == layers:
            cur = [idx[1, i, j] for i, j in ring]
        else:
            cur = []
            t = l / layers
            bulge = 1 + (0.006 if kind == 'pad' else 0) * math.sin(t * math.pi) / max(w, d)
            for i, j in ring:
                lo, hi = verts[idx[-1, i, j]], verts[idx[1, i, j]]
                cur.append(len(verts))
                q = [lo[c] + (hi[c] - lo[c]) * t for c in range(3)]
                q[a] *= bulge
                q[b] *= bulge
                verts.append(q)
        n = len(ring)
        for i in range(n):
            j = (i + 1) % n
            q = (prev[i], prev[j], cur[j], cur[i])
            faces.append(q if not flip else q[::-1])
        prev = cur
    me = bpy.data.meshes.new(uname('SM_Soft'))
    me.from_pydata(verts, [], faces)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.update()
    return me


def soft(r, y, m, kind='pad', rot=(0, 0, 0), lift=0.0):
    """Cushion filling the plan rectangle r between heights y (feet), optionally leaned over."""
    x1, z1, x2, z2 = r
    me = soft_mesh((x2 - x1) * F, (z2 - z1) * F, (y[1] - y[0]) * F, kind)
    o = link(bpy.data.objects.new(me.name, me), 'COL_Furniture')
    o.location = P((x1 + x2) / 2, (z1 + z2) / 2, (y[0] + y[1]) / 2 + lift)
    o.rotation_euler = rot
    o.data.materials.append(MATS[m])
    return o


def soft_local(g, cx, cy_, cz, sx, sy, sz, m, tilt=0.0, kind='pad'):
    """Same, in a furniture group's local frame (see local_box)."""
    gx, gz, rot = g
    cr, sr = math.cos(rot), math.sin(rot)
    me = soft_mesh(sx * F, sz * F, sy * F, kind)
    o = link(bpy.data.objects.new(me.name, me), 'COL_Furniture')
    o.location = P(gx + cx * cr + cz * sr, gz - cx * sr + cz * cr, cy_)
    o.rotation_euler = (tilt, 0, rot)
    o.data.materials.append(MATS[m])
    return o


def duvet(r, top, head, m, hang=0.95, cover=0.66, band=None, puff=0.16):
    """
    Duvet laid over a bed. r = mattress rect, top = its height (feet), head = which side the pillows are on
    ('-x', '+x' or '+z'), cover = how much of the bed it covers from the foot. Built as a sheet that lies on top,
    rolls over the edges and hangs in folds; the cloth's displacement does the creases.
    """
    x1, z1, x2, z2 = r
    if head == '-x':
        ln, wd = x2 - x1, z2 - z1
        place = lambda u, v, h: P(x2 - u, (z1 + z2) / 2 + v, h)          # u from the foot toward the head
    elif head == '+x':
        ln, wd = x2 - x1, z2 - z1
        place = lambda u, v, h: P(x1 + u, (z1 + z2) / 2 - v, h)
    else:
        ln, wd = z2 - z1, x2 - x1
        place = lambda u, v, h: P((x1 + x2) / 2 + v, z1 + u, h)
    rnd = random.Random(int(x1 * 100))
    R = 0.2
    nu, nv = 120, 150
    U0, U1 = band or (-hang, ln * cover)   # band: a throw across the bed, from/to distance off the foot
    V = wd / 2 + hang
    ph = [rnd.uniform(0, 6.28) for _ in range(6)]

    def over(s, half):
        """distance along the sheet -> (sideways, drop): flat, then a quarter-circle roll, then straight down"""
        a = abs(s) - (half - R * 0.4)
        sg = 1 if s >= 0 else -1
        if a <= 0:
            return s, 0.0
        arc = R * math.pi / 2
        if a < arc:
            t = a / R
            return sg * (half - R * 0.4 + R * math.sin(t)), R * (1 - math.cos(t))
        return sg * (half + R * 0.6), R + (a - arc)

    verts, faces = [], []
    for i in range(nu + 1):
        u = U0 + (U1 - U0) * i / nu
        for j in range(nv + 1):
            v = -V + 2 * V * j / nv
            sv, dv = over(v, wd / 2)
            # the foot end, measured from the edge u = 0
            su, du = over(-u + 1000, 1000) if u < R else (1000, 0.0)
            pu = u if u >= R * 0.4 else -(su - 1000)
            drop = max(dv, du) if (dv > 0 and du > 0) else dv + du
            f = min(1, drop / hang)
            wave = (math.sin(u * 2.3 + ph[0]) + 0.6 * math.sin(u * 4.9 + ph[1])) * (1 if dv > 0 else 0) * 0.1 * f
            wavu = (math.sin(v * 2.1 + ph[2]) + 0.6 * math.sin(v * 4.4 + ph[3])) * (1 if du > 0 else 0) * 0.1 * f
            sgn = 1 if sv > 0 else -1
            crown = puff * (0.8 + 0.2 * math.sin(u * 1.7 + ph[4]) * math.sin(v * 1.9 + ph[5]))
            lip = min(1, max(0, (U1 - u) / 0.35)) ** 0.5                 # thin at the turned-down edge
            verts.append(place(pu - wavu - (crown if du > R else 0) * 0.6, sv + sgn * (wave + (crown * 0.6 if dv > R else 0)), top + (crown * (0.3 + 0.7 * lip)) * (1 - f * 0.6) - drop + 0.02))
    w = nv + 1
    for i in range(nu):
        for j in range(nv):
            k = i * w + j
            faces.append((k, k + 1, k + w + 1, k + w))
    me = bpy.data.meshes.new(uname('SM_Duvet'))
    me.from_pydata(verts, [], faces)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.update()
    if sum(p.normal.z for p in me.polygons) < 0:
        me.flip_normals()
    o = link(bpy.data.objects.new(me.name, me), 'COL_Furniture')
    o.data.materials.append(MATS[m])
    return o


SPECIES = {}


def grow(kind, x, z, y, scale=1.0, turn=0.0):
    """Places an instance of a fractal plant: each species is built once and shared."""
    if kind not in SPECIES:
        make, leaf = {'rubber': (plants.rubber_plant, 'leafRubber'), 'areca': (plants.areca_palm, 'leafPalm'),
                      'shrub': (plants.balcony_shrub, 'leafShrub')}[kind]
        SPECIES[kind] = make(MATS['bark'], MATS[leaf])
    o = link(bpy.data.objects.new(uname('SM_Plant_' + kind), SPECIES[kind]), 'COL_Dressing')
    o.location = P(x, z, y)
    o.rotation_euler = (0, 0, turn)
    o.scale = (scale, scale, scale)
    return o


def local_box(g, cx, cy_, cz, sx, sy, sz, m, tilt=0.0, c='COL_Furniture', name='SM_Part'):
    """Box in a furniture group's local frame (three.js-style: x right, y up, z toward plan bottom)."""
    gx, gz, rot = g
    cr, sr = math.cos(rot), math.sin(rot)
    wx = gx + cx * cr + cz * sr
    wz = gz - cx * sr + cz * cr
    return box(uname(name), P(wx, wz, cy_), (sx * F, sz * F, sy * F), m, c, rot=(tilt, 0, rot))


# ------------------------------------------------------------------ architecture

def wall_frame(w):
    (ax, az), (bx_, bz) = w['a'], w['b']
    ln = math.hypot(bx_ - ax, bz - az)
    ux, uz = (bx_ - ax) / ln, (bz - az) / ln
    H = w.get('h') or CEILING
    ext = w['t'] / 2
    pieces, cur = [], -ext
    ops = sorted(w.get('openings', []), key=lambda o: o['o'])
    for op in ops:
        k = OPENING[op['kind']]
        pieces.append((cur, op['o'], 0, H))
        if k['sill'] > 0:
            pieces.append((op['o'], op['o'] + op['w'], 0, k['sill']))
        if k['head'] < H:
            pieces.append((op['o'], op['o'] + op['w'], k['head'], H))
        cur = op['o'] + op['w']
    pieces.append((cur, ln + ext, 0, H))
    return ax, az, ux, uz, ln, H, ops, [p for p in pieces if p[1] - p[0] > 0.02]


def wall_box(fr, s0, s1, y0, y1, depth, m, c, off=0.0, name='SM_Wall', bevel=0):
    ax, az, ux, uz = fr[:4]
    sc = (s0 + s1) / 2
    x, z = ax + ux * sc - uz * off, az + uz * sc + ux * off
    rot = math.atan2(-uz, ux)
    return box(uname(name), P(x, z, (y0 + y1) / 2), ((s1 - s0) * F, depth * F, (y1 - y0) * F), m, c, rot=(0, 0, rot), bevel=(bevel, 2) if bevel else 0)


def solid(boxes, m, c, name):
    """
    One closed surface around the union of axis-aligned boxes (x1, z1, x2, z2, y0, y1 in plan feet).
    Overlapping boxes share faces, and two faces in the same place render as black patches: here only the
    outside of the union is kept, so there is nothing to clash.
    """
    def cuts(i, j):
        out = []
        for v in sorted({round(b[k], 4) for b in boxes for k in (i, j)}):
            if not out or v - out[-1] > 0.002:
                out.append(v)
        return out

    xs, zs, ys = cuts(0, 2), cuts(1, 3), cuts(4, 5)
    full = set()
    for b in boxes:
        rng = [[i for i in range(len(g) - 1) if lo - 0.003 < g[i] and g[i + 1] < hi + 0.003] for g, lo, hi in ((xs, b[0], b[2]), (zs, b[1], b[3]), (ys, b[4], b[5]))]
        full.update((i, j, k) for i in rng[0] for j in rng[1] for k in rng[2])
    vid, verts, faces = {}, [], []

    def V(i, j, k):
        if (i, j, k) not in vid:
            vid[i, j, k] = len(verts)
            verts.append(tuple(P(xs[i], zs[j], ys[k])))
        return vid[i, j, k]

    for i, j, k in full:
        if (i - 1, j, k) not in full:
            faces.append((V(i, j, k), V(i, j, k + 1), V(i, j + 1, k + 1), V(i, j + 1, k)))
        if (i + 1, j, k) not in full:
            faces.append((V(i + 1, j, k), V(i + 1, j + 1, k), V(i + 1, j + 1, k + 1), V(i + 1, j, k + 1)))
        if (i, j - 1, k) not in full:
            faces.append((V(i, j, k), V(i + 1, j, k), V(i + 1, j, k + 1), V(i, j, k + 1)))
        if (i, j + 1, k) not in full:
            faces.append((V(i, j + 1, k), V(i, j + 1, k + 1), V(i + 1, j + 1, k + 1), V(i + 1, j + 1, k)))
        if (i, j, k - 1) not in full:
            faces.append((V(i, j, k), V(i, j + 1, k), V(i + 1, j + 1, k), V(i + 1, j, k)))
        if (i, j, k + 1) not in full:
            faces.append((V(i, j, k + 1), V(i + 1, j, k + 1), V(i + 1, j + 1, k + 1), V(i, j + 1, k + 1)))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.materials.append(MATS[m])
    me.update()
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    return link(bpy.data.objects.new(name, me), c)


def build_walls():
    boxes, coping = [], []
    for w in PLAN['WALLS']:
        fr = wall_frame(w)
        ax, az, ux, uz, ln, H, ops, pieces = fr
        t = w['t'] / 2
        for s0, s1, y0, y1 in pieces:
            x = sorted((ax + ux * s0, ax + ux * s1)) if abs(ux) > 0.5 else [ax - t, ax + t]
            z = sorted((az + uz * s0, az + uz * s1)) if abs(uz) > 0.5 else [az - t, az + t]
            boxes.append((x[0], z[0], x[1], z[1], y0 - 0.02 if y0 == 0 else y0, y1 + 0.02 if y1 == CEILING else y1))
        if w.get('h') and w['h'] < CEILING:  # parapet coping
            lo, hi, k = pieces[0][0] - 0.1, pieces[-1][1] + 0.1, t + 0.1
            x = sorted((ax + ux * lo, ax + ux * hi)) if abs(ux) > 0.5 else [ax - k, ax + k]
            z = sorted((az + uz * lo, az + uz * hi)) if abs(uz) > 0.5 else [az - k, az + k]
            coping.append((x[0], z[0], x[1], z[1], w['h'] + 0.001, w['h'] + 0.12))
        for op in ops:
            opening(fr, op, w['t'])
    solid(boxes, 'wall', 'COL_Walls', 'SM_Walls')
    solid(coping, 'slab', 'COL_Walls', 'SM_Coping')


def opening(fr, op, t):
    k = OPENING[op['kind']]
    sill, head, o, w = k['sill'], k['head'], op['o'], op['w']
    h = head - sill
    cx = o + w / 2
    frw = 0.14
    c = 'COL_Openings'
    if k['glazed']:
        wall_box(fr, o, o + w, sill, head, 0.03, 'glass', c, name='SM_Glass')
        d = 0.22
        for s0, s1, y0, y1 in [(o, o + frw, sill, head), (o + w - frw, o + w, sill, head),
                               (o + frw, o + w - frw, head - frw, head), (o + frw, o + w - frw, sill, sill + frw)]:
            wall_box(fr, s0, s1, y0, y1, d, 'frame', c, name='SM_Frame', bevel=0.003)
        panes = max(1, round(w / 3))
        for i in range(1, panes):
            m = o + w * i / panes
            wall_box(fr, m - frw * 0.4, m + frw * 0.4, sill + frw, head - frw, d * 0.9, 'frame', c, name='SM_Mullion', bevel=0.003)
        if op['kind'] == 'window' and h > 4:
            wall_box(fr, o + frw, o + w - frw, head - 1.4 - frw * 0.4, head - 1.4 + frw * 0.4, d * 0.8, 'frame', c, name='SM_Transom', bevel=0.003)
        if sill > 0:  # stone sill
            wall_box(fr, o - 0.15, o + w + 0.15, sill - 0.05, sill + 0.01, t + 0.25, 'marble', c, name='SM_Sill', bevel=0.004)
    else:
        d = t + 0.12
        wall_box(fr, o, o + 0.18, 0, head - 0.18, d, 'lightWood', c, name='SM_Jamb', bevel=0.004)
        wall_box(fr, o + w - 0.18, o + w, 0, head - 0.18, d, 'lightWood', c, name='SM_Jamb', bevel=0.004)
        wall_box(fr, o, o + w, head - 0.18, head + 0.01, d, 'lightWood', c, name='SM_Head', bevel=0.004)
        if op['kind'] == 'mainDoor':
            wall_box(fr, o + 0.18, o + w - 0.18, 0, head - 0.18, 0.18, 'doorWood', c, name='SM_MainDoor', bevel=0.004)
            for g in (0.26, 0.5, 0.74):          # routed grooves, one with a brass inlay
                gx = o + 0.18 + (w - 0.36) * g
                wall_box(fr, gx - 0.012, gx + 0.012, 0.02, head - 0.2, 0.186, 'brass' if g == 0.26 else 'black', c, name='SM_Groove')
            wall_box(fr, o + w - 0.64, o + w - 0.56, 2.85, 3.95, 0.34, 'chrome', c, name='SM_Handle', bevel=0.004)


def build_floors_ceiling():
    for room in PLAN['ROOMS']:
        for r in room['rects']:
            bx(r, (-0.25, 0.0), room['floor'] if room['floor'] in MATS else 'tile', 'COL_Floors', 'SM_Floor_' + room['id'], bevel=0)
    b = PLAN['PLAN_BOUNDS']
    bx((b['minX'] - 1, b['minZ'] - 1, b['maxX'] + 1, b['maxZ'] + 1), (CEILING, CEILING + 0.6), 'ceiling', 'COL_Ceiling', 'SM_Ceiling', bevel=0)
    # slab edge below the balconies so the view down is not a void
    bx((b['minX'] - 0.5, b['minZ'] - 0.5, b['maxX'] + 0.5, b['maxZ'] + 0.5), (-1.2, -0.25), 'slab', 'COL_Floors', 'SM_Slab', bevel=0)


def bulkheads():
    """Drawing + dining false ceiling: a 1.6 ft perimeter band with a warm LED cove, like the builder's renders."""
    c = 'COL_Ceiling'
    y0 = CEILING - 0.85
    areas = [(5.57, 7.56, 16.14, 21.62)] if FLAT_ID == '1rk' else [(12.665, 27.535, 24.455, 38.13), (8.83, 17.79, 24.455, 27.535)]
    for (x1, z1, x2, z2) in areas:
        bw = 1.25 if FLAT_ID == '1rk' else 1.6
        top = CEILING + 0.02
        solidb = [(x1, z1, x2, z1 + bw, y0, top), (x1, z2 - bw, x2, z2, y0, top), (x1, z1, x1 + bw, z2, y0, top), (x2 - bw, z1, x2, z2, y0, top)]
        ix1, iz1, ix2, iz2 = x1 + bw, z1 + bw, x2 - bw, z2 - bw
        led = (y0 + 0.06, y0 + 0.08)
        # per side: (ledge rect, upstand-lip rect, led rect), each sticking 0.35 ft into the room
        sides = [
            ((ix1, iz1, ix2, iz1 + 0.35), (ix1, iz1 + 0.3, ix2, iz1 + 0.35), (ix1, iz1 + 0.03, ix2, iz1 + 0.1)),
            ((ix1, iz2 - 0.35, ix2, iz2), (ix1, iz2 - 0.35, ix2, iz2 - 0.3), (ix1, iz2 - 0.1, ix2, iz2 - 0.03)),
            ((ix1, iz1, ix1 + 0.35, iz2), (ix1 + 0.3, iz1, ix1 + 0.35, iz2), (ix1 + 0.03, iz1, ix1 + 0.1, iz2)),
            ((ix2 - 0.35, iz1, ix2, iz2), (ix2 - 0.35, iz1, ix2 - 0.3, iz2), (ix2 - 0.1, iz1, ix2 - 0.03, iz2)),
        ]
        for ledge, lip, strip in sides:
            solidb += [(*ledge, y0, y0 + 0.05), (*lip, y0, y0 + 0.25)]
            bx(strip, led, 'led', 'COL_Lights', 'SM_CoveLED', bevel=0)
        solid(solidb, 'bulkhead', c, 'SM_Bulkhead')


# ------------------------------------------------------------------ furniture (same layout as src/tour/Interior.tsx)

def chair(x, z, rot, seat):
    g = (x, z, rot)
    if seat in ('wood', 'lightWood'):
        local_box(g, 0, 1.5, 0, 1.45, 0.12, 1.4, seat)
        for i in range(4):
            local_box(g, 0, 1.95 + i * 0.36, 0.64 + i * 0.03, 1.45, 0.24, 0.07, seat, tilt=-0.08)
        for s in (-0.64, 0.64):
            local_box(g, s, 2.3, 0.7, 0.09, 1.65, 0.08, 'black', tilt=-0.08)
        soft_local(g, 0, 1.64, -0.02, 1.3, 0.2, 1.25, 'cushion')
    else:
        soft_local(g, 0, 1.55, 0, 1.5, 0.3, 1.45, seat)
        soft_local(g, 0, 2.5, 0.63, 1.45, 1.65, 0.24, seat, tilt=-0.1)
    for lx, lz in [(-0.6, -0.58), (0.6, -0.58), (-0.6, 0.58), (0.6, 0.58)]:
        local_box(g, lx, 0.72, lz, 0.09, 1.44, 0.09, 'black')


def armchair(x, z, rot):
    g = (x, z, rot)
    soft_local(g, 0, 0.75, 0, 2.3, 1.1, 2.2, 'beige')
    soft_local(g, 0, 1.45, 0.02, 1.68, 0.42, 1.85, 'cushion')
    soft_local(g, 0, 2.05, 0.95, 2.3, 1.7, 0.42, 'beige', tilt=-0.08)
    soft_local(g, 0, 2.15, 0.58, 1.3, 1.1, 0.5, 'terracotta', tilt=-0.28, kind='pillow')
    for ax in (-1.0, 1.0):
        soft_local(g, ax, 1.45, 0.05, 0.36, 0.75, 2.15, 'beige')
    for lx in (-0.95, 0.95):
        for lz in (-0.9, 0.9):
            local_box(g, lx, 0.1, lz, 0.12, 0.2, 0.12, 'wood')


def trim_leaves(o, wall_x):
    """Drops the leaves that would pass through the wall at plan x = wall_x (their tips showed up floating on it)."""
    me = o.data = o.data.copy()            # the species mesh is shared
    place = o.matrix_basis.copy()          # the plant is turned as well as moved
    bm = bmesh.new()
    bm.from_mesh(me)
    seen, gone = set(), []
    for v in bm.verts:
        if v in seen:
            continue
        part, stack = [], [v]
        seen.add(v)
        while stack:
            a = stack.pop()
            part.append(a)
            for e in a.link_edges:
                b = e.other_vert(a)
                if b not in seen:
                    seen.add(b)
                    stack.append(b)
        if max((place @ a.co).x for a in part) > wall_x * F:
            gone.append(part)
    bmesh.ops.delete(bm, geom=[a for part in gone for a in part], context='VERTS')
    bm.to_mesh(me)
    bm.free()
    print(f'[vpark] {o.name}: {len(gone)} leaves trimmed at the wall', flush=True)


def plant(x, z, kind, r=0.5, h=1.35, scale=1.0, wall_x=None):
    pot = cy(x, z, r, (0, h), 'pot', 'COL_Dressing', seg=48, bevel=(0.012, 3))
    for v in pot.data.vertices:          # slight taper toward the foot
        if v.co.z < 0:
            v.co.x *= 0.78
            v.co.y *= 0.78
    cy(x, z, r * 0.9, (h, h + 0.02), 'soil', 'COL_Dressing', bevel=0)
    o = grow(kind, x, z, h, scale, x)
    if wall_x:
        trim_leaves(o, wall_x)


def lamp(x, z, y0):
    cy(x, z, 0.08, (y0, y0 + 0.8), 'chrome', 'COL_Dressing', seg=12)
    cy(x, z, 0.38, (y0 + 0.8, y0 + 1.45), 'lampShade', 'COL_Dressing', bevel=0)
    point_light(x, z, y0 + 1.1, 7.0, 2700, 0.08, 'LGT_Lamp')


def curtain(x, z1, z2, along='z', amp=0.13, waves=None):
    """Drape: pinched pleats at the track that open and drift toward the hem."""
    ln = abs(z2 - z1)
    waves = waves or max(3, round(ln / 0.27))
    n, rows = waves * 14, 24
    rnd = random.Random(int(x * 100 + z1 * 10))
    ph = [rnd.uniform(0, 6.28) for _ in range(4)]
    verts, faces = [], []
    for k in range(rows + 1):
        down = k / rows
        y = CEILING - 0.05 - down * (CEILING - 0.1)
        for i in range(n + 1):
            t = i / n
            a = t * waves * 2 * math.pi
            off = math.sin(a + 0.5 * down * math.sin(t * 9 + ph[0])) * amp * (0.55 + 0.55 * down) + 0.05 * down * math.sin(t * 7 + ph[1] + down * 2)
            side = z1 + (z2 - z1) * (t + 0.02 * down * math.sin(a * 0.5 + ph[2]))
            verts.append(tuple(P(x + off, side, y) if along == 'z' else P(side, x + off, y)))
    w = n + 1
    for k in range(rows):
        for i in range(n):
            a = k * w + i
            faces.append((a, a + 1, a + w + 1, a + w))
    me = bpy.data.meshes.new(uname('SM_Curtain'))
    me.from_pydata(verts, [], faces)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.update()
    o = link(bpy.data.objects.new(me.name, me), 'COL_Dressing')
    o.data.materials.append(MATS['drape'])
    return o


def fan(x, z):
    c = 'COL_Dressing'
    cy(x, z, 0.04, (CEILING - 1.0, CEILING), 'fan', c, seg=10)
    cy(x, z, 0.32, (CEILING - 1.25, CEILING - 0.95), 'fan', c, seg=24, bevel=(0.01, 2))
    for i in range(3):
        a = i * 2 * math.pi / 3 + 0.4
        local_box((x, z, a), 1.15, CEILING - 1.08, 0, 1.7, 0.03, 0.34, 'fan', tilt=0.0, c=c, name='SM_FanBlade')


def wc_bowl(x0, z, s=1):
    """Wall-hung style WC: rounded ceramic bowl in front of the cistern box (x0 = cistern face, s = -1 when it faces plan -x)."""
    me = bpy.data.meshes.new(uname('SM_WC'))
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=40, radius1=0.5 * F, radius2=0.62 * F, depth=1.05 * F)
    for v in bm.verts:
        v.co.x *= 1.35
        v.co.x = max(v.co.x, -0.55 * F) * s  # flat back against the cistern
    for fc in bm.faces:
        fc.smooth = True
    bm.to_mesh(me)
    bm.free()
    o = link(bpy.data.objects.new(me.name, me), 'COL_Furniture')
    o.location = P(x0 + 0.8 * s, z, 0.3 + 1.05 / 2)
    finish_obj(o, 'ceramic', (0.012, 3))
    cy(x0 + 0.8 * s, z, 0.62, (1.35, 1.42), 'ceramic', seg=40, bevel=(0.01, 2)).scale.x = 1.35
    cy(x0 + 0.8 * s, z, 0.28, (0, 0.3), 'ceramic', seg=24)


def tube(pts, r, m, c='COL_Furniture'):
    """Bent pipe through points given in plan feet (x, z, height)."""
    cu = bpy.data.curves.new(uname('SM_Pipe'), 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = r * F
    cu.bevel_resolution = 4
    sp = cu.splines.new('BEZIER')
    sp.bezier_points.add(len(pts) - 1)
    for bp, (x, z, y) in zip(sp.bezier_points, pts):
        bp.co = P(x, z, y)
        bp.handle_left_type = bp.handle_right_type = 'AUTO'
    o = link(bpy.data.objects.new(cu.name, cu), c)
    cu.materials.append(MATS[m])
    return o


def bathroom(wall, basin_z, shower_z, back_z, s=1):
    """Chrome fittings and towels for a toilet whose fixtures stand against x = wall (s = -1: wall on the right)."""
    tube([(wall, shower_z, 6.75), (wall + 0.5 * s, shower_z, 6.8), (wall + 0.95 * s, shower_z, 6.7), (wall + 1.0 * s, shower_z, 6.45)], 0.035, 'chrome')
    cy(wall + 1.0 * s, shower_z, 0.36, (6.38, 6.45), 'chrome', seg=48)
    for dz in (-0.25, 0.25):
        cy(wall + 0.1 * s, shower_z + dz, 0.09, (3.5, 3.62), 'chrome', seg=24)
    bx((min(wall, wall + 0.12 * s), shower_z - 0.4, max(wall, wall + 0.12 * s), shower_z + 0.4), (3.45, 3.68), 'chrome')
    tube([(wall + 0.1 * s, shower_z + 0.3, 3.5), (wall + 0.25 * s, shower_z + 0.5, 2.4), (wall + 0.2 * s, shower_z + 0.6, 3.6), (wall + 0.1 * s, shower_z + 0.55, 4.9)], 0.022, 'chrome')
    # basin mixer
    cy(wall + 0.28 * s, basin_z, 0.06, (2.82, 3.75), 'chrome', seg=24)
    tube([(wall + 0.28 * s, basin_z, 3.7), (wall + 0.5 * s, basin_z, 3.78), (wall + 0.85 * s, basin_z, 3.6)], 0.045, 'chrome')
    # folded hand towels and a soap bottle on the counter
    for i in range(2):
        soft((min(wall + 0.5 * s, wall + 1.3 * s), basin_z - 0.92, max(wall + 0.5 * s, wall + 1.3 * s), basin_z - 0.62), (2.83 + i * 0.12, 2.96 + i * 0.12), 'towel')
    cy(wall + 0.5 * s, basin_z + 0.75, 0.1, (2.82, 3.2), 'terracottaGlaze', seg=24)
    cy(wall + 0.5 * s, basin_z + 0.75, 0.03, (3.2, 3.33), 'chrome', seg=12)


def vase(x, z, y, twigs=True):
    """Turned ceramic vase, with a sprig of the same fractal shrub."""
    prof = [(0.0, 0.0), (0.16, 0.0), (0.24, 0.25), (0.25, 0.45), (0.15, 0.72), (0.1, 0.85), (0.13, 0.95), (0.1, 0.94), (0.08, 0.85)]
    n = 40
    verts = [tuple(Vector((r * F * math.cos(a), r * F * math.sin(a), h * F))) for r, h in prof[1:] for a in (i / n * math.tau for i in range(n))]
    faces = [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(len(prof) - 2) for i in range(n)]
    faces.append(tuple(reversed(range(n))))
    me = bpy.data.meshes.new(uname('SM_Vase'))
    me.from_pydata(verts, [], faces)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.materials.append(MATS['terracottaGlaze'])
    me.update()
    o = link(bpy.data.objects.new(me.name, me), 'COL_Dressing')
    o.location = P(x, z, y)
    if twigs:
        grow('shrub', x, z, y + 0.75, 0.85, x + z)


def frame_photo(x, z, y, w, h, turn):
    """Framed print leaning on a unit, facing plan +x."""
    for (d, m, k) in ((0.0, 'black', 1.0), (0.021, 'paper', 0.88), (0.0225, 'painting', 0.5)):
        o = box(uname('SM_Print'), P(x + d, z, y + h / 2), (0.04 * F, w * F * k, h * F * k), m, 'COL_Dressing', rot=(0, math.radians(-7), turn), bevel=0)


def candle(x, z, y, h):
    cy(x, z, 0.12, (y, y + 0.03), 'brass', 'COL_Dressing', seg=32)
    cy(x, z, 0.03, (y + 0.03, y + h), 'brass', 'COL_Dressing', seg=16)
    cy(x, z, 0.1, (y + h, y + h + 0.3), 'paper', 'COL_Dressing', seg=32, bevel=(0.004, 2))


def books(x, z, y, turn=0.15):
    rnd = random.Random(int(x * 10 + z * 7))
    for i, m in enumerate(('bookA', 'bookB', 'bookC')):
        w, d = 0.95 - i * 0.1, 0.68 - i * 0.05
        a = turn + rnd.uniform(-0.2, 0.2)
        h = y + 0.005 + i * 0.13
        box(uname('SM_Book'), P(x, z, h + 0.06), (d * F, w * F, 0.12 * F), m, 'COL_Dressing', rot=(0, 0, a), bevel=(0.0015, 2))


def furniture():
    """Two bedrooms, hall and kitchen, laid out as on the builder's 2 BHK plan. Sizes are real furniture sizes."""
    # ----- Bedroom 2 -----
    L, R = 4.08, 14.08             # inner faces of the left and right walls
    for i in range(4):   # channelled headboard
        soft((L, 2.95 + i * 1.55, 4.53, 2.95 + (i + 1) * 1.55), (0.2, 3.9), 'beige')
    bx((4.5, 3.25, 10.7, 8.85), (0, 1.25), 'wood')
    soft((4.58, 3.3, 10.65, 8.8), (1.25, 1.98), 'linen')
    duvet((4.58, 3.3, 10.65, 8.8), 1.98, '-x', 'duvetBlue')
    duvet((4.58, 3.3, 10.65, 8.8), 2.12, '-x', 'throwLight', hang=0.8, band=(0.45, 1.9), puff=0.07)
    for z in (3.65, 6.25):
        soft((4.9, z, 6.5, z + 2.25), (1.93, 2.6), 'linen', 'pillow', rot=(0, math.radians(20), 0), lift=0.12)
    soft((6.2, 4.95, 6.65, 7.15), (2.0, 3.25), 'cushion', 'pillow', rot=(0, math.radians(-24), 0), lift=0.02)
    bx((4.2, 1.35, 5.7, 2.8), (0, 1.9), 'wood')
    lamp(4.95, 2.1, 1.9)
    bx((6.6, 2.0, 12.2, 9.6), (0.0, 0.045), 'rugB', bevel=(0.006, 2))
    # desk below the bed, as on the plan
    bx((L, 9.35, 5.75, 12.2), (2.35, 2.5), 'wood')
    for z0 in (9.35, 12.1):
        bx((L, z0, 5.75, z0 + 0.1), (0, 2.35), 'wood')
    bx((4.15, 11.0, 5.7, 12.1), (1.75, 2.35), 'wood')
    bx((L, 9.75, 4.13, 11.8), (3.3, 6.1), 'mirror', bevel=0)
    books(4.9, 9.95, 2.5, 1.4)
    vase(4.6, 11.7, 2.5)
    chair(6.55, 10.75, math.pi / 2, 'fabric')
    # TV on the wall facing the bed, over a slim floating shelf
    bx((13.93, 6.0, R, 12.0), (0, CEILING), 'kitchenUpper')
    for zz in (7.5, 9.0, 10.5):
        bx((13.915, zz - 0.02, 13.94, zz + 0.02), (0.0, CEILING), 'trim', bevel=0)
    bx((13.05, 6.3, 13.93, 10.2), (1.15, 1.6), 'lacquer')
    bx((13.82, 6.6, 13.93, 9.5), (3.2, 4.85), 'screen', bevel=(0.004, 1))
    books(13.5, 6.9, 1.6, 1.5)
    vase(13.5, 9.8, 1.6)
    curtain(0.72, 4.2, 5.35, along='x')
    curtain(0.72, 12.8, 13.95, along='x')
    fan(9.1, 6.3)

    # ----- Dressing area: wardrobe opposite Toilet 1 -----
    bx((12.15, 12.5, R, 17.5), (0, 7.8), 'lightWood')
    for i in range(1, 4):
        gz = 12.5 + i * 1.25
        bx((12.12, gz - 0.02, 12.16, gz + 0.02), (0.1, 7.7), 'trim', bevel=0)
    for gz in (13.6, 13.9, 16.1, 16.4):
        bx((12.06, gz - 0.03, 12.15, gz + 0.03), (3.0, 4.4), 'black', bevel=0)

    # ----- Toilet 1: basin, WC, shower from the door inwards -----
    bx((L, 12.95, 5.75, 14.65), (0, 2.7), 'wood')
    bx((L, 12.9, 5.8, 14.7), (2.7, 2.82), 'marble')
    bx((4.4, 13.25, 5.5, 14.35), (2.82, 3.1), 'ceramic')
    bx((L, 13.05, 4.13, 14.55), (3.6, 6.2), 'mirror', bevel=0)
    bx((L, 13.05, 4.2, 14.55), (6.25, 6.32), 'led', bevel=0)
    bx((L, 15.2, 4.75, 16.7), (0, 2.6), 'ceramic')
    wc_bowl(4.75, 15.95)
    bx((L, 17.3, 6.7, 17.36), (0, 6.8), 'showerGlass', bevel=0)
    bathroom(L, 13.8, 18.5, 19.8)

    # ----- Toilet 2: the same, mirrored -----
    bx((L, 25.4, 5.75, 27.1), (0, 2.7), 'wood')
    bx((L, 25.35, 5.8, 27.15), (2.7, 2.82), 'marble')
    bx((4.4, 25.7, 5.5, 26.8), (2.82, 3.1), 'ceramic')
    bx((L, 25.5, 4.13, 27.0), (3.6, 6.2), 'mirror', bevel=0)
    bx((L, 25.5, 4.2, 27.0), (6.25, 6.32), 'led', bevel=0)
    bx((L, 23.2, 4.75, 24.7), (0, 2.6), 'ceramic')
    wc_bowl(4.75, 23.95)
    bx((L, 22.64, 6.7, 22.7), (0, 6.8), 'showerGlass', bevel=0)
    bathroom(L, 26.25, 21.4, 20.3)

    # ----- Kitchen: L-shaped counter, hob under the window, sink and fridge on the left -----
    K, T = 14.58, 8.653            # inner faces of the left and top walls
    bx((K, T, 16.55, 15.4), (0.3, 2.85), 'kitchenBase')
    bx((K, T, 16.65, 15.4), (2.85, 3.0), 'stone')
    bx((16.55, T, 20.0, 10.6), (0.3, 2.85), 'kitchenBase')
    bx((16.55, T, 20.0, 10.7), (2.85, 3.0), 'stone')
    bx((K, T, 16.5, 15.4), (0, 0.3), 'black')
    bx((16.5, T, 20.0, 10.5), (0, 0.3), 'black')
    bx((14.9, 13.2, 16.2, 14.8), (2.95, 3.02), 'steel')
    bx((14.93, 13.3, 16.12, 14.7), (3.0, 3.022), 'black', bevel=0)
    cy(14.8, 14.0, 0.06, (3.0, 4.1), 'chrome', seg=12)
    tube([(14.8, 14.0, 4.0), (14.95, 14.0, 4.35), (15.3, 14.0, 4.35), (15.45, 14.0, 4.0)], 0.05, 'chrome')
    bx((17.1, 9.0, 18.95, 10.3), (3.0, 3.06), 'screen', bevel=(0.003, 1))
    bx((17.1, T, 18.95, 10.1), (7.15, 7.75), 'steel')
    bx((17.7, T, 18.35, 9.3), (7.75, CEILING), 'steel')
    bx((K, 10.75, 15.8, 15.4), (5.2, 7.9), 'kitchenUpper')
    bx((K, 15.45, 16.75, 17.5), (6.45, 7.9), 'kitchenUpper')
    bx((K, 15.5, 16.55, 17.45), (0.08, 6.3), 'steel')       # fridge: two doors, pulls and a shadow gap
    bx((16.55, 15.52, 16.67, 17.43), (0.12, 3.9), 'steel')
    bx((16.55, 15.52, 16.67, 17.43), (3.94, 6.28), 'steel')
    for y0, y1 in ((2.6, 3.7), (4.15, 5.3)):
        bx((16.67, 15.65, 16.81, 15.71), (y0, y1), 'chrome', bevel=(0.003, 2))
    # cabinet shadow gaps (handle-less look)
    for zz in (12.0, 13.4, 14.6):
        bx((16.54, zz - 0.02, 16.57, zz + 0.02), (0.4, 2.75), 'trim', bevel=0)
        bx((15.79, zz - 0.02, 15.82, zz + 0.02), (5.3, 7.8), 'trim', bevel=0)
    for xx in (17.9, 19.0):
        bx((xx - 0.02, 10.59, xx + 0.02, 10.62), (0.4, 2.75), 'trim', bevel=0)
    for i, (m, r, h) in enumerate((('ceramic', 0.16, 0.5), ('terracottaGlaze', 0.14, 0.42), ('lightWood', 0.13, 0.36))):
        cy(14.95 + i * 0.02, 9.1 + i * 0.36, r, (3.0, 3.0 + h), m, seg=32, bevel=(0.008, 3))
    box(uname('SM_Board'), P(14.8, 11.9, 3.6), (0.07 * F, 1.0 * F, 1.2 * F), 'lightWood', 'COL_Dressing', rot=(0, -0.13, 0))
    cy(17.6, 9.6, 0.42, (3.07, 3.5), 'steel', seg=48, bevel=(0.01, 3))

    # ----- Balcony: planters along the railing, a small table and two chairs -----
    bx((16.3, 2.25, 23.9, 3.0), (0, 1.4), 'pot')
    bx((16.37, 2.32, 23.83, 2.93), (1.4, 1.42), 'soil', bevel=0)
    for i in range(17):            # one shrub, seventeen instances
        grow('shrub', 16.7 + i * 0.42, 2.52 + 0.18 * (i % 2), 1.38, 1.45 + 0.35 * ((i * 7) % 3) / 2, i * 2.4)
    cy(19.5, 5.0, 0.08, (0, 2.3), 'black', seg=12)
    cy(19.5, 5.0, 0.95, (2.3, 2.4), 'lightWood')
    chair(17.7, 5.7, -1.107, 'lightWood')
    chair(21.3, 5.7, 1.107, 'lightWood')
    vase(19.5, 5.0, 2.4)
    plant(23.35, 4.1, 'areca', r=0.45, h=1.2, scale=0.7)

    # ----- Dining -----
    dx, dz = 15.1, 22.43
    cy(dx, dz, 1.75, (2.45, 2.55), 'marble', seg=64)
    cy(dx, dz, 0.22, (0.08, 2.45), 'black')
    cy(dx, dz, 0.9, (0, 0.08), 'black', seg=48)
    for i in range(5):
        a = (i + 0.5) / 5 * math.pi * 2
        chair(dx + math.sin(a) * 2.25, dz + math.cos(a) * 2.25, a, 'fabric')
    cy(dx, dz, 0.03, (7.3, CEILING), 'black', seg=6)
    cy(dx, dz, 0.85, (6.7, 7.3), 'black', bevel=(0.005, 2))
    cy(dx, dz, 0.78, (6.68, 6.71), 'glow', bevel=0)
    point_light(dx, dz, 6.55, 12.0, 3000, 0.15, 'LGT_Pendant')
    vase(dx, dz, 2.55)
    for i in range(5):             # place settings
        a = (i + 0.5) / 5 * math.pi * 2
        cy(dx + math.sin(a) * 1.22, dz + math.cos(a) * 1.22, 0.38, (2.55, 2.575), 'ceramic', seg=48, bevel=(0.004, 2))
    bx((22.7, 19.4, 24.08, 24.5), (0.3, 2.7), 'wood')
    bx((22.65, 19.35, 24.08, 24.55), (2.7, 2.8), 'marble')
    for i in range(1, 4):
        bx((22.69, 19.4 + i * 1.275 - 0.015, 22.71, 19.4 + i * 1.275 + 0.015), (0.35, 2.65), 'trim', bevel=0)
    books(23.4, 20.2, 2.8, 1.5)
    vase(23.4, 23.8, 2.8)
    bx((24.005, 20.1, 24.045, 23.7), (4.0, 6.6), 'painting', bevel=0)
    bx((24.045, 20.0, 24.08, 23.8), (3.9, 6.7), 'black', bevel=0)

    # ----- Drawing room -----
    W = 12.955                     # inner face of the TV wall
    bx((W, 28.9, 13.2, 35.9), (0, CEILING), 'tvMarble')
    bx((13.2, 28.6, 14.25, 36.3), (1.0, 1.7), 'lacquer')
    bx((13.2, 30.7, 13.3, 34.3), (3.2, 5.2), 'screen', bevel=(0.004, 1))
    frame_photo(13.42, 29.35, 1.7, 0.85, 1.05, 0.06)
    frame_photo(13.65, 29.95, 1.7, 0.55, 0.7, -0.08)
    books(13.75, 32.3, 1.7, 1.5)
    candle(13.7, 35.2, 1.7, 0.55)
    candle(13.85, 35.6, 1.7, 0.35)
    bx((W, 36.6, 13.95, 37.755), (0.2, 3.2), 'wood')
    # L-shaped sofa in the far corner
    E, S = 24.08, 37.755           # inner faces of the right and entrance walls
    soft((21.9, 29.6, E, S), (0.2, 1.3), 'fabric')
    soft((19.0, 35.45, 21.95, S), (0.2, 1.3), 'fabric')
    soft((23.4, 29.6, E, S), (1.0, 2.45), 'fabric')
    soft((19.0, 37.08, 23.45, S), (1.0, 2.45), 'fabric')
    soft((21.9, 29.55, E, 30.15), (1.0, 2.05), 'fabric')
    soft((18.95, 35.4, 19.5, S), (1.0, 2.05), 'fabric')
    for z0 in (30.15, 32.8):
        soft((21.88, z0, 23.5, z0 + 2.62), (1.27, 1.82), 'cushion')
        soft((23.15, z0 + 0.05, 23.7, z0 + 2.57), (1.75, 3.0), 'fabric', rot=(0, math.radians(13), 0))
    for x0, x1 in ((19.5, 21.5), (21.5, 23.5)):
        soft((x0, 35.43, x1, 37.15), (1.27, 1.82), 'cushion')
        soft((x0 + 0.04, 36.8, x1 - 0.04, 37.35), (1.75, 3.0), 'fabric', rot=(math.radians(13), 0, 0))
    for z0, m, lean, turn in ((30.25, 'terracotta', 24, 10), (31.4, 'cushion', 28, -8)):
        soft((22.55, z0, 23.05, z0 + 1.4), (1.78, 3.15), m, 'pillow', rot=(0, math.radians(lean), math.radians(turn)))
    soft((19.75, 36.2, 21.15, 36.7), (1.78, 3.1), 'blue', 'pillow', rot=(math.radians(24), 0, math.radians(8)))
    armchair(19.85, 27.9, math.pi)
    armchair(22.35, 27.9, math.pi)
    cy(19.6, 32.3, 0.95, (0, 1.15), 'wood')
    cy(19.6, 32.3, 1.25, (1.15, 1.3), 'marble', seg=64)
    bx((17.6, 29.4, 22.6, 35.2), (0.0, 0.045), 'rugA', bevel=(0.006, 2))
    for i in range(36):            # fluted timber panel behind the sofa, like the builder's hall
        z0 = 30.2 + i * 0.165
        bx((23.99, z0, E, z0 + 0.11), (0.33, CEILING - 0.83), 'lightWood', bevel=(0.004, 2))
    bx((24.06, 30.15, E, 36.2), (0.33, CEILING - 0.83), 'black', bevel=0)
    plant(23.3, 25.6, 'rubber', scale=1.15, wall_x=E)
    fan(18.6, 32.6)
    # coffee-table props
    vase(19.15, 31.95, 1.3)
    books(20.05, 32.7, 1.3, 0.5)
    cy(19.5, 32.95, 0.16, (1.3, 1.62), 'ceramic', seg=32, bevel=(0.006, 3))

    # ----- Bedroom 1 -----
    for i in range(4):
        soft((3.35 + i * 1.45, 37.3, 3.35 + (i + 1) * 1.45, S), (0.2, 3.9), 'beige')
    bx((3.5, 31.1, 9.0, 37.3), (0, 1.25), 'wood')
    soft((3.55, 31.15, 8.95, 37.25), (1.25, 1.98), 'linen')
    duvet((3.55, 31.15, 8.95, 37.25), 1.98, '+z', 'duvet')
    duvet((3.55, 31.15, 8.95, 37.25), 2.12, '+z', 'throw', hang=0.8, band=(0.45, 1.9), puff=0.07)
    for x in (3.85, 6.4):
        soft((x, 35.45, x + 2.25, 37.05), (1.93, 2.6), 'linen', 'pillow', rot=(math.radians(20), 0, 0), lift=0.12)
    for x in (4.4, 6.5):
        soft((x, 35.2, x + 1.6, 35.7), (2.02, 3.45), 'terracotta', 'pillow', rot=(math.radians(26), 0, 0))
    bx((9.25, 36.3, 10.55, S), (0, 1.9), 'wood')
    lamp(9.9, 37.05, 1.9)
    bx((10.85, 33.2, 12.375, S), (0, 7.8), 'lightWood')
    for zz in (34.34, 35.48, 36.62):
        bx((10.83, zz - 0.02, 10.86, zz + 0.02), (0.1, 7.7), 'trim', bevel=0)
    for zz in (34.2, 34.48, 36.48, 36.76):
        bx((10.76, zz - 0.03, 10.85, zz + 0.03), (3.0, 4.4), 'black', bevel=0)
    # desk in the corner with a mirror over it
    bx((0.375, 36.3, 3.2, S), (2.35, 2.5), 'wood')
    for x0 in (0.375, 3.1):
        bx((x0, 36.3, x0 + 0.1, S), (0, 2.35), 'wood')
    bx((0.475, 36.35, 1.5, S), (1.75, 2.35), 'wood')
    bx((1.0, 37.7, 2.6, S), (3.3, 6.1), 'mirror', bevel=0)
    books(0.95, 37.0, 2.5, 0.2)
    vase(2.75, 37.25, 2.5)
    chair(1.85, 35.5, math.pi, 'fabric')
    # TV on the wall facing the bed
    bx((4.0, 27.755, 8.3, 28.7), (1.15, 1.6), 'lacquer')
    bx((4.7, 27.755, 7.6, 27.865), (3.2, 4.85), 'screen', bevel=(0.004, 1))
    books(4.7, 28.25, 1.6, 0.1)
    bx((0.41, 30.6, 0.45, 33.6), (3.9, 6.1), 'painting', bevel=0)
    bx((0.375, 30.5, 0.41, 33.7), (3.8, 6.2), 'black', bevel=0)
    bx((2.7, 29.3, 9.8, 33.4), (0.0, 0.045), 'rugA', bevel=(0.006, 2))
    curtain(28.02, 0.42, 1.0, along='x')
    curtain(28.02, 2.9, 3.5, along='x')
    fan(6.3, 32.3)

    # ----- Utility balcony -----
    bx((0.45, 22.75, 2.45, 24.75), (0, 2.8), 'ceramic')
    cy(1.45, 24.76, 0.55, (1.5, 1.52), 'steel')


def furniture_1rk():
    """One room + kitchen, laid out as on the builder's 1 RK plan."""
    w = 15.765                     # inner face of the right-hand wall
    # ----- Room: bed against the right wall -----
    for i in range(3):
        soft((15.32, 10.75 + i * 1.72, w, 10.75 + (i + 1) * 1.72), (0.2, 3.9), 'beige')
    bx((9.3, 10.9, 15.34, 15.75), (0, 1.25), 'wood')
    soft((9.35, 10.95, 15.29, 15.7), (1.25, 1.98), 'linen')
    duvet((9.35, 10.95, 15.29, 15.7), 1.98, '+x', 'duvet')
    duvet((9.35, 10.95, 15.29, 15.7), 2.12, '+x', 'throw', hang=0.8, band=(0.45, 1.9), puff=0.07)
    for z in (11.15, 13.35):
        soft((13.49, z, 15.04, z + 2.1), (1.93, 2.6), 'linen', 'pillow', rot=(0, math.radians(-20), 0), lift=0.12)
    for z, m in ((11.6, 'terracotta'), (13.6, 'blue')):
        soft((13.14, z, 13.59, z + 1.45), (2.0, 3.3), m, 'pillow', rot=(0, math.radians(24), 0), lift=0.02)
    bx((14.49, 9.3, w, 10.6), (0, 1.9), 'wood')
    lamp(15.14, 9.95, 1.9)
    bx((8.2, 10.0, 13.6, 16.6), (0.0, 0.045), 'rugA', bevel=(0.006, 2))
    # dresser with mirror and stool
    bx((14.39, 16.2, w, 19.1), (2.35, 2.5), 'wood')
    for z0, z1 in ((16.2, 16.3), (19.0, 19.1)):
        bx((14.39, z0, w, z1), (0, 2.35), 'wood')
    bx((14.44, 17.9, w, 19.0), (1.7, 2.35), 'wood')
    bx((15.71, 16.6, w, 18.7), (3.2, 6.2), 'mirror', bevel=0)
    bx((15.73, 16.52, w, 18.78), (3.12, 6.28), 'brass', bevel=0)
    soft((13.14, 17.0, 14.34, 18.2), (1.2, 1.55), 'fabric')
    for x in (13.24, 14.14):
        for z in (17.1, 18.0):
            bx((x, z, x + 0.08, z + 0.08), (0, 1.22), 'black', bevel=0)
    vase(15.24, 16.6, 2.5)
    books(15.04, 18.5, 2.5, 1.4)
    # wardrobe beside the main door
    bx((10.64, 19.4, w, 21.245), (0, 7.6), 'lightWood')
    for i in range(1, 4):
        gx = 10.64 + i * (w - 10.64) / 4
        bx((gx - 0.02, 19.37, gx + 0.02, 19.41), (0.1, 7.5), 'trim', bevel=0)
    for gx in (11.74, 12.1, 14.3, 14.66):
        bx((gx - 0.03, 19.31, gx + 0.03, 19.4), (3.1, 4.3), 'brass', bevel=0)
    # TV wall: marble panel, floating unit
    bx((5.765, 10.9, 5.985, 16.4), (0, CEILING), 'tvMarble')
    bx((5.985, 11.3, 7.06, 16.1), (1.0, 1.75), 'lacquer')
    bx((5.985, 12.1, 6.085, 15.2), (3.3, 5.05), 'screen', bevel=(0.004, 1))
    frame_photo(6.21, 11.8, 1.75, 0.75, 0.95, 0.06)
    books(6.56, 13.5, 1.75, 1.5)
    candle(6.56, 15.2, 1.75, 0.5)
    candle(6.66, 15.6, 1.75, 0.32)
    # shoe rack at the entrance, art above it
    bx((5.765, 20.1, 6.665, 21.245), (0.2, 2.9), 'wood')
    vase(6.17, 20.65, 2.9)
    plant(15.1, 8.5, 'rubber', r=0.36, h=1.2, scale=0.42)
    curtain(8.02, 5.9, 6.45, along='x')
    curtain(8.02, 10.3, 10.95, along='x')
    fan(10.75, 14.5)

    # ----- Kitchen: one counter along the left wall -----
    bx((0.375, 11.25, 2.35, 19.3), (0.3, 2.85), 'kitchenBase')
    bx((0.375, 11.25, 2.45, 19.3), (2.85, 3.0), 'stone')
    bx((0.375, 11.25, 2.25, 19.3), (0, 0.3), 'black')
    for zz in (12.9, 14.6, 16.6):
        bx((2.34, zz - 0.02, 2.37, zz + 0.02), (0.4, 2.75), 'trim', bevel=0)
    bx((0.7, 11.6, 2.0, 13.2), (2.95, 3.02), 'steel')
    bx((0.75, 11.7, 1.95, 13.1), (3.0, 3.022), 'black', bevel=0)
    cy(0.55, 12.4, 0.06, (3.0, 4.0), 'chrome', seg=12)
    tube([(0.55, 12.4, 3.95), (0.7, 12.4, 4.3), (1.1, 12.4, 4.3), (1.25, 12.4, 3.95)], 0.05, 'chrome')
    bx((0.65, 15.0, 2.05, 16.8), (3.0, 3.06), 'screen', bevel=(0.003, 1))
    cy(1.3, 15.5, 0.4, (3.07, 3.5), 'steel', seg=48, bevel=(0.01, 3))
    bx((0.375, 15.0, 1.9, 16.8), (6.0, 6.8), 'steel')
    bx((0.375, 15.5, 1.1, 16.3), (6.8, CEILING), 'steel')
    for z0, z1 in ((13.5, 14.95), (16.85, 19.3)):
        bx((0.375, z0, 1.6, z1), (5.2, 7.9), 'kitchenUpper')
    bx((0.375, 19.35, 2.5, 21.245), (0.08, 6.3), 'steel')
    bx((2.5, 19.38, 2.62, 21.2), (0.12, 3.9), 'steel')
    bx((2.5, 19.38, 2.62, 21.2), (3.94, 6.28), 'steel')
    for y0, y1 in ((2.6, 3.7), (4.15, 5.3)):
        bx((2.62, 19.5, 2.76, 19.56), (y0, y1), 'chrome', bevel=(0.003, 2))
    for i, (m, r, h) in enumerate((('ceramic', 0.16, 0.5), ('terracottaGlaze', 0.14, 0.42), ('lightWood', 0.13, 0.36))):
        cy(0.75, 17.4 + i * 0.36, r, (3.0, 3.0 + h), m, seg=32, bevel=(0.008, 3))
    box(uname('SM_Board'), P(0.55, 14.1, 3.6), (0.07 * F, 1.0 * F, 1.2 * F), 'lightWood', 'COL_Dressing', rot=(0, -0.13, 0))

    # ----- Balcony: planters along the railing, two chairs -----
    bx((0.45, 2.45, 10.7, 3.2), (0, 1.4), 'pot')
    bx((0.52, 2.52, 10.63, 3.13), (1.4, 1.42), 'soil', bevel=0)
    for i in range(22):  # kept clear of the toilet wall: leaves reach about a foot sideways
        grow('shrub', 0.85 + i * 0.405, 2.74 + 0.18 * (i % 2), 1.38, 1.4 + 0.35 * ((i * 7) % 3) / 2, i * 2.4)
    cy(5.3, 5.0, 0.08, (0, 2.1), 'black', seg=12)
    cy(5.3, 5.0, 0.85, (2.1, 2.2), 'lightWood')
    chair(3.5, 5.1, -math.pi / 2, 'lightWood')
    chair(7.1, 5.1, math.pi / 2, 'lightWood')
    vase(5.3, 5.0, 2.2)
    plant(1.3, 9.6, 'areca', r=0.45, h=1.1, scale=0.8)

    # ----- Toilet: fixtures against the right wall -----
    bx((14.1, 5.2, w, 7.05), (0, 2.7), 'wood')
    bx((14.05, 5.15, w, 7.1), (2.7, 2.82), 'marble')
    bx((14.38, 5.6, 15.48, 6.65), (2.82, 3.1), 'ceramic')
    bx((15.72, 5.4, w, 6.85), (3.6, 6.2), 'mirror', bevel=0)
    bx((15.64, 5.4, w, 6.85), (6.25, 6.32), 'led', bevel=0)
    bx((15.09, 3.4, w, 4.85), (0, 2.6), 'ceramic')
    wc_bowl(15.09, 4.12, -1)
    bx((13.14, 2.85, w, 2.91), (0, 6.8), 'showerGlass', bevel=0)
    bathroom(w, 6.12, 1.6, 0.4, -1)


# ------------------------------------------------------------------ lights

def kelvin(t):
    """Approximate blackbody colour (linear-ish) for light colours."""
    t /= 100
    r = 255 if t <= 66 else 329.698727446 * ((t - 60) ** -0.1332047592)
    g = 99.4708025861 * math.log(t) - 161.1195681661 if t <= 66 else 288.1221695283 * ((t - 60) ** -0.0755148492)
    b = 255 if t >= 66 else (0 if t <= 19 else 138.5177312231 * math.log(t - 10) - 305.0447927307)
    c = lin([max(0, min(255, c)) / 255 for c in (r, g, b)])
    # the raw blackbody tint looks orange once white-balanced for daylight; keep only a third of it,
    # like a photographer balancing for mixed light
    return tuple(0.76 + 0.24 * v for v in c)


def light_obj(name, kind, energy, kelvin_t, loc, radius=0.05, c='COL_Lights'):
    ld = bpy.data.lights.new(name, kind)
    ld.energy = energy
    ld.color = kelvin(kelvin_t)
    if hasattr(ld, 'shadow_soft_size'):
        ld.shadow_soft_size = radius
    o = link(bpy.data.objects.new(uname(name), ld), c)
    o.location = loc
    return o


def point_light(x, z, y, energy, k, radius, name):
    return light_obj(name, 'POINT', energy, k, P(x, z, y), radius)


def downlight(x, z, energy=18.0, angle=115, k=4000):
    o = light_obj('LGT_Downlight', 'SPOT', energy, k, P(x, z, CEILING - 0.05), 0.09)  # 18 cm diffuser: soft-edged shadows
    o.data.spot_size = math.radians(angle)
    o.data.spot_blend = 0.9
    # visible trim + lens
    cy(x, z, 0.28, (CEILING - 0.02, CEILING), 'fan', 'COL_Lights', seg=24, bevel=0)
    cy(x, z, 0.2, (CEILING - 0.03, CEILING - 0.02), 'glow', 'COL_Lights', seg=24, bevel=0)
    return o


def build_lights():
    """Key: the sun. Fill: sky through the windows, and light bounced off the ceiling. Accents: downlights, lamps, coves."""
    rooms = {
        'room2': [(6.3, 2.6), (11.8, 2.6), (6.3, 10.2), (11.8, 10.2)],
        'room1': [(3.2, 30.1), (9.3, 30.1), (3.2, 35.5), (9.3, 35.5)],
        'drawing': [(15.4, 30.4), (21.6, 30.4), (15.4, 35.2), (21.6, 35.2)],
        'dining': [(11.0, 19.8), (11.0, 25.6), (19.2, 19.8), (19.2, 25.6), (22.3, 16.2)],
        'kitchen': [(15.8, 11.4), (17.9, 15.9), (18.4, 12.2)],
        'passage': [(10.6, 13.9), (10.6, 16.5)],
        'toilet1': [(6.5, 14.2), (6.3, 18.5)],
        'toilet2': [(6.5, 25.9), (6.3, 21.5)],
        'utility': [(1.85, 24.9)],
        'balcony': [(17.0, 5.2), (22.2, 5.2), (22.3, 11.3)],
    }
    if FLAT_ID == '1rk':
        rooms = {'room': [(7.6, 9.6), (14.1, 9.6), (7.6, 19.4), (10.7, 18.6), (14.1, 17.0)], 'kitchen': [(3.8, 12.9), (3.8, 16.4), (3.8, 20.1)],
                 'toilet1': [(13.2, 5.6), (13.5, 1.6)], 'balcony': [(3.0, 5.6), (8.6, 5.6)]}
    for rid, pts in rooms.items():
        for x, z in pts:
            e = {'toilet1': 30.0, 'toilet2': 30.0, 'utility': 10.0, 'balcony': 8.0, 'passage': 20.0, 'room1': 19.0, 'room2': 19.0}.get(rid, 18.0)
            downlight(x, z, e)
    # TV wall washers (grazing light like the builder's hall render)
    washers = ((6.57, 11.9), (6.57, 13.7), (6.57, 15.5)) if FLAT_ID == '1rk' else ((13.75, 30.0), (13.75, 32.5), (13.75, 35.0))
    for x, z in washers:
        o = downlight(x, z, 14.0, angle=55)
        o.rotation_euler = (0, math.radians(12), 0)  # tilt the beam toward the TV wall (-x)
    # cove: a few soft area lights pointing up from the bulkhead strips, backing up the emissive strip
    coves = [(18.56, 32.83, 8.59, 7.4), (16.64, 22.66, 12.4, 6.5), (6.4, 32.7, 9.6, 7.8), (9.1, 6.3, 8.0, 9.0), (10.7, 15.1, 2.2, 4.0), (6.3, 16.3, 3.0, 5.8), (6.301, 23.8, 3.0, 5.8)]
    if FLAT_ID == '1rk':
        coves = [(10.5, 14.5, 7.4, 10.9), (3.4, 16.2, 2.5, 7.4), (13.2, 3.9, 2.9, 5.2)]
    for (cx, cz, sx, sz) in coves:
        e = {10.5: 26.0, 3.4: 10.0, 13.2: 7.0}.get(cx, 12.0) if FLAT_ID == '1rk' else 35.0 if cx > 15 else 7.0 if int(cx * 10) == 63 else 12.0
        a = light_obj('LGT_Cove', 'AREA', e, 3800, P(cx, cz, CEILING - 0.75), 0.1)
        a.data.shape = 'RECTANGLE'
        a.data.size = sx * F
        a.data.size_y = sz * F
        a.rotation_euler = (math.pi, 0, 0)  # face up
        a.visible_camera = False
        a.visible_glossy = False


def indoor(x, z):
    return any(r['floor'] in ('tile', 'bath') and any(a <= x <= c and b <= z <= d for a, b, c, d in r['rects'])
               for r in PLAN['ROOMS'])


def window_portals():
    """Cycles light portals in the outer windows: cleaner sky light indoors."""
    for w in PLAN['WALLS']:
        fr = wall_frame(w)
        ax, az, ux, uz = fr[:4]
        for op in w.get('openings', []):
            k = OPENING[op['kind']]
            if not k['glazed'] or op['kind'] == 'vent':
                continue
            sc = op['o'] + op['w'] / 2
            x, z = ax + ux * sc, az + uz * sc
            ld = bpy.data.lights.new('LGT_Portal', 'AREA')
            ld.shape = 'RECTANGLE'
            ld.size = op['w'] * F
            ld.size_y = (k['head'] - k['sill']) * F
            try:
                ld.cycles.is_portal = True
            except Exception:
                continue
            o = link(bpy.data.objects.new(uname('LGT_Portal'), ld), 'COL_Lights')
            o.location = P(x, z, (k['sill'] + k['head']) / 2)
            # area light emits along local -Z; after these rotations that is plan direction (uz, -ux).
            # Portals must face into the flat, so flip when that side is not indoors.
            rot = math.atan2(-uz, ux)
            if not indoor(x + uz * 1.0, z - ux * 1.0):
                rot += math.pi
            o.rotation_euler = (math.pi / 2, 0, rot)


# ------------------------------------------------------------------ world + outside

SKY = {}
SKY_STRENGTH = 0.35


def sky_node(nt):
    """The one Jaipur afternoon sky, for the world and for the haze on far buildings."""
    sky = nt.nodes.new('ShaderNodeTexSky')
    sky.sky_type = 'MULTIPLE_SCATTERING'
    for k, v in SKY.items():
        setattr(sky, k, v)
    return sky


SUN_DIR = Vector((0.62, 0.6, 0.5)).normalized()  # three.js SUN_DIR (0.62, 0.5, -0.6) in Blender axes


def build_world():
    w = bpy.data.worlds.new('WRL_Jaipur')
    SCENE.world = w
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    az = math.atan2(SUN_DIR.y, SUN_DIR.x)
    SKY.update(sun_elevation=math.asin(SUN_DIR.z), sun_disc=False, altitude=DROP_M + 300,  # the sun lamp gives the direct light
               air_density=1.0, aerosol_density=2.2, ozone_density=1.0)
    sky = sky_node(nt)
    # find the rotation that puts the sky's sun where the lamp is
    best = (9, 0)
    for i in range(72):
        r = i * math.pi / 36
        sky.sun_rotation = r
        d = Vector(sky.sun_direction)
        if d.length > 0:
            err = (Vector((d.x, d.y, 0)).normalized() - Vector((SUN_DIR.x, SUN_DIR.y, 0)).normalized()).length
            best = min(best, (err, r))
    sky.sun_rotation = SKY['sun_rotation'] = best[1]
    bg.inputs['Strength'].default_value = SKY_STRENGTH
    nt.links.new(sky.outputs[0], bg.inputs[0])
    nt.links.new(bg.outputs[0], out.inputs[0])

    sun = bpy.data.lights.new('LGT_Sun', 'SUN')
    sun.energy = 3.2
    sun.angle = math.radians(2.2)  # thin haze: penumbras widen with distance
    sun.color = kelvin(5600)
    so = link(bpy.data.objects.new('LGT_Key_Sun', sun), 'COL_Lights')
    so.rotation_euler = SUN_DIR.to_track_quat('Z', 'Y').to_euler()
    return az


def build_outside():
    vpark_city.City(NB, lin, link, DROP_M, sky_node, SKY_STRENGTH, PLAN.get('FLAT')).build()


# ------------------------------------------------------------------ render setup

# a photographer opens up a little in the rooms with less window
OPEN_UP = {'balcony': -0.9, 'room1': 0.35, 'room2': 0.15, 'passage': 0.2, 'kitchen': 0.3}
if FLAT_ID == '1rk':
    OPEN_UP = {'balcony': -0.9, 'kitchen': 0.2}
EXPOSURE = 0.3

def setup_render():
    s = SCENE
    s.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    gpu = False
    want = arg('--device', 'CPU').upper()  # CPU by default: Blender 5.3 needs NVIDIA driver 580+ for CUDA/OptiX
    for t in ([want] if want in ('OPTIX', 'CUDA') else []):
        try:
            prefs.compute_device_type = t
            prefs.refresh_devices()
            devs = [d for d in prefs.devices if d.type == t]
            if devs:
                for d in prefs.devices:
                    d.use = d.type == t
                gpu = True
                print('[vpark] GPU:', t, [d.name for d in devs])
                break
        except Exception as e:
            print('[vpark] no', t, e)
    cy_ = s.cycles
    cy_.device = 'GPU' if gpu else 'CPU'
    cy_.samples = SAMPLES
    cy_.use_adaptive_sampling = True
    cy_.adaptive_threshold = 0.02 if PREVIEW else 0.012
    cy_.use_denoising = True
    for k, v in (('denoiser', 'OPENIMAGEDENOISE'), ('denoising_input_passes', 'RGB_ALBEDO_NORMAL'),
                 ('denoising_prefilter', 'ACCURATE'), ('denoising_use_gpu', True)):
        try:
            setattr(cy_, k, v)
        except Exception:
            pass
    cy_.max_bounces = 10
    cy_.diffuse_bounces = 4
    cy_.glossy_bounces = 4
    cy_.transmission_bounces = 8
    cy_.transparent_max_bounces = 24  # leaf cut-outs stack up
    cy_.sample_clamp_indirect = 6.0
    cy_.blur_glossy = 0.8
    if cy_.device == 'CPU':  # path guiding is CPU-only and cleans up indirect light in interiors
        for k, v in (('use_guiding', True), ('use_surface_guiding', True), ('use_volume_guiding', False)):
            try:
                setattr(cy_, k, v)
            except Exception:
                pass
    cy_.caustics_reflective = False
    cy_.caustics_refractive = False
    s.render.resolution_x = RES
    s.render.resolution_y = RES // 2
    s.render.resolution_percentage = 100
    s.render.image_settings.file_format = 'JPEG'
    s.render.image_settings.quality = 86
    vs = s.view_settings
    vs.view_transform = 'AgX'
    for look in ('AgX - Medium High Contrast', 'Medium High Contrast', 'AgX - Base Contrast'):
        try:
            vs.look = look
            break
        except Exception:
            pass
    vs.exposure = float(arg('--exposure', 0.3))
    global EXPOSURE
    EXPOSURE = vs.exposure
    print('[vpark] colour:', vs.view_transform, vs.look, 'exposure', vs.exposure)

    cam = bpy.data.cameras.new('CAM_Pano')
    cam.type = 'PANO'
    cam.panorama_type = 'EQUIRECTANGULAR'
    cam.clip_start = 0.05
    cam.clip_end = 8000
    co = link(bpy.data.objects.new('CAM_Pano', cam), 'COL_Cameras')
    co.rotation_euler = (math.pi / 2, 0, math.pi / 2)  # image centre faces plan -x (matches the web PanoSphere)
    s.camera = co
    return co


# ------------------------------------------------------------------ main

def main():
    print(f'[vpark] building: floor {FLOOR}, drop {DROP_M:.1f} m')
    for name in ('COL_Walls', 'COL_Openings', 'COL_Floors', 'COL_Ceiling', 'COL_Furniture', 'COL_Dressing',
                 'COL_Lights', 'COL_Outside', 'COL_Cameras'):
        coll(name)
    build_materials()
    build_walls()
    build_floors_ceiling()
    bulkheads()
    (furniture_1rk if FLAT_ID == '1rk' else furniture)()
    build_lights()
    window_portals()
    build_world()
    if not arg('--no-city', flag=True):
        build_outside()
    cam = setup_render()
    print(f'[vpark] objects: {len(bpy.data.objects)}, materials: {len(bpy.data.materials)}')

    os.makedirs(os.path.dirname(BLEND), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND, compress=True)
    print('[vpark] saved', BLEND)

    nodes = PLAN['NODES']
    PATCHES = json.load(open(arg('--patches'), encoding='utf-8')) if arg('--patches') else {}
    if NODES_ARG == 'all':
        todo = nodes
    else:
        want = [n for n in NODES_ARG.split(',') if n]
        todo = [n for n in nodes if n['id'] in want]
    os.makedirs(OUT, exist_ok=True)
    import time
    for n in todo:
        cam.location = P(n['x'], n['z'], EYE)
        path = os.path.join(HERE, 'out', 'previews', n['id'] + '.jpg') if PREVIEW else os.path.join(OUT, n['id'] + '.jpg')
        os.makedirs(os.path.dirname(path), exist_ok=True)
        if arg('--skip-existing', flag=True) and os.path.exists(path):
            print(f'[vpark] skip {n["id"]} (already rendered)')
            continue
        SCENE.render.filepath = path
        vs = SCENE.view_settings
        vs.use_white_balance = True        # indoors, balance for the mix of daylight and warm lamps
        vs.white_balance_temperature = 6500 if n['id'] == 'balcony' else 6050
        vs.exposure = EXPOSURE + OPEN_UP.get(n['id'], 0.0)
        t0 = time.time()
        if PATCHES:                        # only vertical strips, each rendered at the image centre
            for i, (yaw, half) in enumerate(PATCHES.get(n['id'], [])):
                cam.rotation_euler.z = math.pi / 2 - math.radians(yaw)
                SCENE.render.use_border, SCENE.render.use_crop_to_border = True, False
                SCENE.render.border_min_x, SCENE.render.border_max_x = 0.5 - half / 360, 0.5 + half / 360
                SCENE.render.border_min_y, SCENE.render.border_max_y = 0.0, 1.0
                SCENE.render.image_settings.quality = 97
                SCENE.render.filepath = os.path.join(OUT, f'{n["id"]}-{i}.jpg')
                bpy.ops.render.render(write_still=True)
            print(f'[vpark] patched {n["id"]} in {time.time() - t0:.0f}s')
            continue
        bpy.ops.render.render(write_still=True)
        print(f'[vpark] rendered {n["id"]} -> {path} in {time.time() - t0:.0f}s')


main()
