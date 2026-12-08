"""
V Park 2 BHK: photoreal build + 360° panorama renders (Blender 5.x, Cycles).

Builds the flat from blender/plan.json (exported from src/data/interior2bhk.ts),
dresses it to match the builder's interior renders, and renders one equirectangular
panorama per tour spot into public/vpark/panos/2bhk/<spot>.jpg.

Run from vpark-demo/ (Blender needs no add-on for this):

  node blender/export_plan.mjs
  blender -b --factory-startup -P blender/build_2bhk.py -- --preview --nodes drawing
  blender -b --factory-startup -P blender/build_2bhk.py -- --nodes all

Options after "--":
  --nodes a,b|all   spots to render (default: none, just build + save .blend)
  --res N           panorama width in px (height = N/2), default 3072 (use 4096 once the GPU works)
  --samples N       Cycles samples, default 40 (denoised, with path guiding on the CPU)
  --preview         quick look: 1536 px, saved to blender/out/previews/ (not the site)
  --floor N         which floor the flat is on (sets the view out of the windows), default 8
  --skip-existing   don't re-render spots whose panorama file already exists (resume a stopped batch)
  --device D        CPU (default), CUDA or OPTIX (GPU needs NVIDIA driver 580+ on Blender 5.3)
  --exposure E      view exposure, default 0
  --blend PATH      where to save the .blend (default blender/out/vpark_2bhk.blend)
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
BLEND = arg('--blend', os.path.join(HERE, 'out', 'vpark_2bhk.blend'))
OUT = arg('--out', os.path.join(ROOT, 'public', 'vpark', 'panos', '2bhk'))
NODES_ARG = arg('--nodes', '')

with open(os.path.join(HERE, 'plan.json'), encoding='utf-8') as f:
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


def wood(name, light, dark, rough, scale=2.2, planks=False):
    nb = NB(mat(name))
    co = object_coords(nb)
    mp = nb.n('ShaderNodeMapping', inputs={'Scale': (1.0, 7.0, 7.0)})  # grain runs along local X
    nb.link(co, mp.inputs['Vector'])
    nz = nb.n('ShaderNodeTexNoise', inputs={'Scale': 3.0, 'Detail': 4.0})
    nb.link(mp.outputs[0], nz.inputs['Vector'])
    w = nb.n('ShaderNodeTexWave', wave_type='RINGS', rings_direction='X', inputs={
        'Scale': scale, 'Distortion': 6.0, 'Detail': 3.0, 'Detail Roughness': 0.6})
    nb.link(mp.outputs[0], w.inputs['Vector'])
    fac = nb.math('ADD', nb.math('MULTIPLY', w.outputs['Fac'], 0.7), nb.math('MULTIPLY', nz.outputs['Fac'], 0.3))
    col = nb.ramp(fac, [(0.2, lin(dark)), (0.75, lin(light))])
    sh = nb.principled(**{'Base Color': col, 'Roughness': rough, 'Coat Weight': 0.25, 'Coat Roughness': 0.25,
                          'Normal': bump(nb, w.outputs['Fac'], 0.05, 0.001)})
    nb.finish(sh.outputs[0])


def marble(name, base, vein, rough=0.08, scale=0.7):
    nb = NB(mat(name))
    co = object_coords(nb)
    nz = nb.n('ShaderNodeTexNoise', inputs={'Scale': scale * 2.5, 'Detail': 8.0, 'Roughness': 0.62})
    nb.link(co, nz.inputs['Vector'])
    wave = nb.n('ShaderNodeTexWave', wave_type='BANDS', bands_direction='DIAGONAL', inputs={
        'Scale': scale, 'Distortion': 14.0, 'Detail': 8.0, 'Detail Scale': 2.0, 'Detail Roughness': 0.7})
    nb.link(nz.outputs['Color'], wave.inputs['Vector'])
    v = nb.ramp(wave.outputs['Fac'], [(0.0, lin(vein)), (0.015, lin(vein)), (0.06, lin(base)), (1.0, lin(base))])
    sh = nb.principled(**{'Base Color': v, 'Roughness': rough, 'Coat Weight': 0.3, 'Coat Roughness': 0.03})
    nb.finish(sh.outputs[0])


def fabric(name, color, sheen=0.6, pattern=None):
    nb = NB(mat(name))
    co = object_coords(nb)
    weave = nb.n('ShaderNodeTexNoise', inputs={'Scale': 260.0, 'Detail': 2.0})
    nb.link(co, weave.inputs['Vector'])
    col = (*lin(color), 1)
    if pattern:
        c2, sc = pattern
        st = nb.n('ShaderNodeTexWave', wave_type='BANDS', bands_direction='X', inputs={'Scale': sc, 'Distortion': 0.6})
        nb.link(co, st.inputs['Vector'])
        m = nb.ramp(st.outputs['Fac'], [(0.45, (0, 0, 0)), (0.55, (1, 1, 1))])
        col = nb.mix(m, col, (*lin(c2), 1))
    sh = nb.principled(**{'Base Color': col, 'Roughness': 0.92, 'Sheen Weight': sheen, 'Sheen Roughness': 0.4,
                          'Normal': bump(nb, weave.outputs['Fac'], 0.25, 0.0008)})
    nb.finish(sh.outputs[0])


def glass(name, tint=(0.95, 0.97, 0.97), rough=0.0):
    """Clear architectural glass that lets sunlight through (shadow rays see it as transparent)."""
    nb = NB(mat(name))
    lp = nb.n('ShaderNodeLightPath')
    g = nb.principled(**{'Base Color': (*tint, 1), 'Roughness': rough, 'Transmission Weight': 1.0, 'IOR': 1.5})
    t = nb.n('ShaderNodeBsdfTransparent', inputs={'Color': (*tint, 1)})
    ms = nb.n('ShaderNodeMixShader')
    nb.link(lp.outputs['Is Shadow Ray'], ms.inputs[0])
    nb.link(g.outputs[0], ms.inputs[1])
    nb.link(t.outputs[0], ms.inputs[2])
    nb.finish(ms.outputs[0])
    MATS[name].use_backface_culling = False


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

    bath = nb.math('MAXIMUM', inside(3.8, 12.6, 8.6, 20.4, -1, 7.0), inside(3.8, 20.4, 8.6, 27.4, -1, 7.0))
    splash = inside(13.75, 8.75, 19.75, 18.5, 3.0, 5.2)

    # paint
    speck = nb.n('ShaderNodeTexNoise', inputs={'Scale': 900.0, 'Detail': 2.0})
    nb.link(pos, speck.inputs['Vector'])
    paint = nb.principled(**{'Base Color': (*lin('#d3d0cb'), 1), 'Roughness': 0.88,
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

    bath_t = tile_bsdf(2.0, '#e2ddd5', '#dcd6cd', '#bdb7ae', 0.18, 0.5, 0.0)       # 1x2 ft stacked, greige
    splash_t = tile_bsdf(0.25, '#f1efea', '#e8e5df', '#bcb7ae', 0.06, 2.0, 0.5)    # white subway
    m1 = nb.n('ShaderNodeMixShader')
    nb.link(bath, m1.inputs[0])
    nb.link(paint.outputs[0], m1.inputs[1])
    nb.link(bath_t.outputs[0], m1.inputs[2])
    m2 = nb.n('ShaderNodeMixShader')
    nb.link(splash, m2.inputs[0])
    nb.link(m1.outputs[0], m2.inputs[1])
    nb.link(splash_t.outputs[0], m2.inputs[2])
    nb.finish(m2.outputs[0])


def foliage():
    nb = NB(mat('plant'))
    co = object_coords(nb)
    vo = nb.n('ShaderNodeTexVoronoi', inputs={'Scale': 18.0})
    nb.link(co, vo.inputs['Vector'])
    col = nb.ramp(vo.outputs['Distance'], [(0.0, lin('#3e6b35')), (0.5, lin('#2c4f26')), (1.0, lin('#5f8a45'))])
    p = nb.principled(**{'Base Color': col, 'Roughness': 0.5, 'Normal': bump(nb, vo.outputs['Distance'], 0.6, 0.004)})
    tr = nb.n('ShaderNodeBsdfTranslucent', inputs={'Color': (*lin('#6f9a3c'), 1)})
    ms = nb.n('ShaderNodeMixShader', inputs={})
    ms.inputs[0].default_value = 0.3
    nb.link(p.outputs[0], ms.inputs[1])
    nb.link(tr.outputs[0], ms.inputs[2])
    nb.finish(ms.outputs[0])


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


def city_material():
    """Distant buildings, faded toward the sky with distance (cheap aerial perspective)."""
    nb = NB(mat('city'))
    oi = nb.n('ShaderNodeObjectInfo')
    d = nb.n('ShaderNodeVectorMath', operation='LENGTH')
    nb.link(oi.outputs['Location'], d.inputs[0])
    haze = nb.math('SUBTRACT', 1.0, nb.math('EXPONENT', nb.math('DIVIDE', d.outputs['Value'], -900.0)))
    base = nb.mix(oi.outputs['Random'], (*lin('#d8ccb8'), 1), (*lin('#e8e2d6'), 1))
    col = nb.mix(nb.math('MULTIPLY', haze, 0.85), base, (*lin('#cfdbe6'), 1))
    nb.finish(nb.principled(**{'Base Color': col, 'Roughness': 0.9}).outputs[0])


def ground_material():
    nb = NB(mat('ground'))
    pos = world_pos(nb)
    nz = nb.n('ShaderNodeTexNoise', inputs={'Scale': 0.02, 'Detail': 8.0})
    nb.link(pos, nz.inputs['Vector'])
    col = nb.ramp(nz.outputs['Fac'], [(0.35, lin('#a99b7c')), (0.5, lin('#c9b994')), (0.62, lin('#8a8a62'))])
    nb.finish(nb.principled(**{'Base Color': col, 'Roughness': 1.0}).outputs[0])


def facade_material():
    """Neighbouring towers: beige walls with a grid of dark windows, one row per floor."""
    nb = NB(mat('facade'))
    pos = world_pos(nb)
    sep = nb.n('ShaderNodeSeparateXYZ')
    nb.link(pos, sep.inputs[0])
    vec = nb.n('ShaderNodeCombineXYZ')
    nb.link(nb.math('ADD', sep.outputs[0], sep.outputs[1]), vec.inputs[0])
    nb.link(sep.outputs[2], vec.inputs[1])
    br = nb.n('ShaderNodeTexBrick', offset=0.0, offset_frequency=1, inputs={
        'Color1': (0.03, 0.04, 0.05, 1), 'Color2': (0.05, 0.06, 0.07, 1), 'Mortar': (*lin('#d8cdb9'), 1),
        'Scale': 1.0, 'Mortar Size': 0.6, 'Mortar Smooth': 0.0, 'Brick Width': 2.2, 'Row Height': PLAN['FLOOR_HEIGHT']})
    nb.link(vec.outputs[0], br.inputs['Vector'])
    r = nb.math('ADD', nb.math('MULTIPLY', br.outputs['Fac'], 0.75), 0.12)
    nb.finish(nb.principled(**{'Base Color': br.outputs['Color'], 'Roughness': r}).outputs[0])


def build_materials():
    facade_material()
    walls_material()
    simple('ceiling', '#f4f2ee', 0.92)
    simple('bulkhead', '#f4f2ee', 0.92)
    tiles('tile', 2.0, '#dcdbd8', '#d4d3d0', '#b4b3b0', 0.1, vein=True, gloss_coat=0.0)      # 2x2 ft polished vitrified
    tiles('bath', 1.0, '#aaa39a', '#a39c93', '#8a847c', 0.4)
    tiles('deck', 0.5, '#8a6a4c', '#7a5a3e', '#3a2d22', 0.6, offset=0.5, aspect=8.0)        # WPC decking planks
    simple('ledge', '#bdb7ad', 0.9)
    simple('slab', '#cfcac2', 0.75)
    marble('marble', '#efede9', '#7d7a76', 0.08)
    marble('tvMarble', '#eeedeb', '#5e5c5a', 0.1, scale=0.45)
    wood('wood', '#7d5a3f', '#5e412d', 0.45)
    wood('lightWood', '#c2a07a', '#a6845f', 0.5, scale=3.0)
    wood('doorWood', '#5f4130', '#4a3223', 0.4)
    simple('lacquer', '#6f737b', 0.32)
    fabric('fabric', '#a9a49c')
    fabric('beige', '#cdbfa8')
    fabric('blue', '#5d6f86')
    fabric('terracotta', '#b4674d')
    fabric('linen', '#f1eee8', 0.3)
    fabric('throw', '#3b3f46', 0.6, pattern=('#55595f', 9.0))
    fabric('rugA', '#cfc4b3', 0.2, pattern=('#c0b39e', 40.0))
    fabric('rugB', '#a9b2b6', 0.2, pattern=('#99a3a7', 40.0))
    simple('ceramic', '#fbfbf9', 0.06, **{'Coat Weight': 0.6})
    simple('chrome', '#d8dbe0', 0.07, 1.0)
    simple('mirror', '#f2f4f5', 0.0, 1.0)
    simple('black', '#1c1d20', 0.3)
    simple('screen', '#050506', 0.04, **{'Coat Weight': 1.0})
    marble('stone', '#2a2b2e', '#57585c', 0.08, scale=2.5)
    simple('kitchenBase', '#5b6871', 0.42)
    simple('kitchenUpper', '#ece7de', 0.3)
    simple('steel', '#c3c7cc', 0.28, 1.0, **{'Anisotropic': 0.5})
    glass('glass')
    glass('showerGlass', (0.93, 0.96, 0.96), 0.02)
    simple('frame', '#3b3d40', 0.45)
    simple('trim', '#2a2b2d', 0.35)
    foliage()
    simple('pot', '#c9baa4', 0.75)
    painting()
    lamp_shade()
    emissive('glow', (1.0, 0.93, 0.85), 12.0)
    emissive('led', (1.0, 0.9, 0.78), 6.0)
    simple('fan', '#f2f0ec', 0.35)
    ground_material()
    city_material()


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


def blob(x, y, z, r, m='plant', c='COL_Dressing', seed=0):
    """Leafy mass: displaced icosphere."""
    me = bpy.data.meshes.new(uname('SM_Foliage'))
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=4, radius=r * F)
    off = Vector((seed * 3.1, seed * 1.7, seed * 2.3))
    for v in bm.verts:
        d = noise.noise(v.co * 9.0 + off) * 0.35 + noise.noise(v.co * 30.0 + off) * 0.12
        v.co *= 1.0 + d
    for fc in bm.faces:
        fc.smooth = True
    bm.to_mesh(me)
    bm.free()
    o = link(bpy.data.objects.new(me.name, me), c)
    o.location = P(x, z, y)
    return finish_obj(o, m, 0)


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
    ext = w['t'] / 2 * 0.96  # stop just short of the crossing wall's face: coplanar faces render as black streaks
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


def build_walls():
    for w in PLAN['WALLS']:
        fr = wall_frame(w)
        ax, az, ux, uz, ln, H, ops, pieces = fr
        for s0, s1, y0, y1 in pieces:
            wall_box(fr, s0, s1, y0, y1, w['t'], 'wall', 'COL_Walls')
        if w.get('h') and w['h'] < CEILING:  # parapet coping
            wall_box(fr, pieces[0][0], pieces[-1][1], w['h'], w['h'] + 0.12, w['t'] + 0.2, 'slab', 'COL_Walls', name='SM_Coping', bevel=0.004)
        for op in ops:
            opening(fr, op, w['t'])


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
                               (o, o + w, head - frw, head), (o, o + w, sill, sill + frw)]:
            wall_box(fr, s0, s1, y0, y1, d, 'frame', c, name='SM_Frame', bevel=0.003)
        panes = max(1, round(w / 3))
        for i in range(1, panes):
            m = o + w * i / panes
            wall_box(fr, m - frw * 0.4, m + frw * 0.4, sill, head, d, 'frame', c, name='SM_Mullion', bevel=0.003)
        if op['kind'] == 'window' and h > 4:
            wall_box(fr, o, o + w, head - 1.4 - frw * 0.4, head - 1.4 + frw * 0.4, d, 'frame', c, name='SM_Transom', bevel=0.003)
        if sill > 0:  # stone sill
            wall_box(fr, o - 0.15, o + w + 0.15, sill - 0.06, sill, t + 0.25, 'marble', c, name='SM_Sill', bevel=0.004)
    else:
        d = t + 0.12
        wall_box(fr, o, o + 0.18, 0, head, d, 'lightWood', c, name='SM_Jamb', bevel=0.004)
        wall_box(fr, o + w - 0.18, o + w, 0, head, d, 'lightWood', c, name='SM_Jamb', bevel=0.004)
        wall_box(fr, o, o + w, head - 0.18, head, d, 'lightWood', c, name='SM_Head', bevel=0.004)
        if op['kind'] == 'mainDoor':
            wall_box(fr, o + 0.18, o + w - 0.18, 0, head - 0.18, 0.18, 'doorWood', c, name='SM_MainDoor', bevel=0.004)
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
    for (x1, z1, x2, z2) in [(11.9, 27.4, 23.25, 38.0), (8.6, 18.5, 23.25, 27.4)]:
        bw = 1.6
        for r in [(x1, z1, x2, z1 + bw), (x1, z2 - bw, x2, z2), (x1, z1 + bw, x1 + bw, z2 - bw), (x2 - bw, z1 + bw, x2, z2 - bw)]:
            bx(r, (y0, CEILING), 'bulkhead', c, 'SM_Bulkhead', bevel=0)
        ix1, iz1, ix2, iz2 = x1 + bw, z1 + bw, x2 - bw, z2 - bw
        led = (y0 + 0.05, y0 + 0.08)
        # per side: (ledge rect, upstand-lip rect, led rect), each sticking 0.35 ft into the room
        sides = [
            ((ix1, iz1, ix2, iz1 + 0.35), (ix1, iz1 + 0.3, ix2, iz1 + 0.35), (ix1, iz1 + 0.03, ix2, iz1 + 0.1)),
            ((ix1, iz2 - 0.35, ix2, iz2), (ix1, iz2 - 0.35, ix2, iz2 - 0.3), (ix1, iz2 - 0.1, ix2, iz2 - 0.03)),
            ((ix1, iz1, ix1 + 0.35, iz2), (ix1 + 0.3, iz1, ix1 + 0.35, iz2), (ix1 + 0.03, iz1, ix1 + 0.1, iz2)),
            ((ix2 - 0.35, iz1, ix2, iz2), (ix2 - 0.35, iz1, ix2 - 0.3, iz2), (ix2 - 0.1, iz1, ix2 - 0.03, iz2)),
        ]
        for ledge, lip, strip in sides:
            bx(ledge, (y0, y0 + 0.05), 'bulkhead', c, 'SM_CoveLedge', bevel=0)
            bx(lip, (y0, y0 + 0.25), 'bulkhead', c, 'SM_CoveLip', bevel=0)
            bx(strip, led, 'led', 'COL_Lights', 'SM_CoveLED', bevel=0)


# ------------------------------------------------------------------ furniture (same layout as src/tour/Interior.tsx)

def chair(x, z, rot, seat):
    g = (x, z, rot)
    local_box(g, 0, 1.55, 0, 1.45, 0.22, 1.4, seat)
    local_box(g, 0, 2.45, 0.63, 1.45, 1.6, 0.16, seat, tilt=-0.08)
    for lx, lz in [(-0.6, -0.58), (0.6, -0.58), (-0.6, 0.58), (0.6, 0.58)]:
        local_box(g, lx, 0.72, lz, 0.09, 1.44, 0.09, 'black')


def armchair(x, z, rot):
    g = (x, z, rot)
    local_box(g, 0, 0.75, 0, 2.3, 1.1, 2.2, 'beige')
    local_box(g, 0, 1.4, 0.1, 1.7, 0.25, 1.8, 'linen')
    local_box(g, 0, 2.1, 0.95, 2.3, 1.6, 0.35, 'beige')
    for ax in (-1.0, 1.0):
        local_box(g, ax, 1.55, 0.05, 0.32, 0.55, 2.1, 'beige')
    for lx in (-0.95, 0.95):
        for lz in (-0.9, 0.9):
            local_box(g, lx, 0.1, lz, 0.12, 0.2, 0.12, 'wood')


def plant(x, z, r=0.45, h=1.4, seed=1):
    cy(x, z, r, (0, h), 'pot', 'COL_Dressing')
    blob(x, h + 0.9, z, 0.85, seed=seed)
    blob(x + 0.35, h + 1.7, z - 0.2, 0.6, seed=seed + 1)
    blob(x - 0.3, h + 1.5, z + 0.25, 0.55, seed=seed + 2)


def lamp(x, z, y0):
    cy(x, z, 0.08, (y0, y0 + 0.8), 'chrome', 'COL_Dressing', seg=12)
    cy(x, z, 0.38, (y0 + 0.8, y0 + 1.45), 'lampShade', 'COL_Dressing', bevel=0)
    point_light(x, z, y0 + 1.1, 6.0, 2700, 0.05, 'LGT_Lamp')


def curtain(x, z1, z2, along='z', amp=0.12, waves=None):
    """Pleated drape hanging from just under the ceiling."""
    n = 60
    ln = abs(z2 - z1)
    waves = waves or max(2, round(ln / 0.35))
    verts, faces = [], []
    for i in range(n + 1):
        t = i / n
        off = math.sin(t * waves * 2 * math.pi) * amp
        for y in (0.15, CEILING - 0.35):
            if along == 'z':
                verts.append(tuple(P(x + off, z1 + (z2 - z1) * t, y)))
            else:
                verts.append(tuple(P(z1 + (z2 - z1) * t, x + off, y)))
    for i in range(n):
        a = i * 2
        faces.append((a, a + 2, a + 3, a + 1))
    me = bpy.data.meshes.new(uname('SM_Curtain'))
    me.from_pydata(verts, [], faces)
    for p in me.polygons:
        p.use_smooth = True
    me.update()
    o = link(bpy.data.objects.new(me.name, me), 'COL_Dressing')
    o.data.materials.append(MATS['linen'])
    return o


def fan(x, z):
    c = 'COL_Dressing'
    cy(x, z, 0.04, (CEILING - 1.0, CEILING), 'fan', c, seg=10)
    cy(x, z, 0.32, (CEILING - 1.25, CEILING - 0.95), 'fan', c, seg=24, bevel=(0.01, 2))
    for i in range(3):
        a = i * 2 * math.pi / 3 + 0.4
        local_box((x, z, a), 1.15, CEILING - 1.08, 0, 1.7, 0.03, 0.34, 'fan', tilt=0.0, c=c, name='SM_FanBlade')


def wc_bowl(x0, z):
    """Wall-hung style WC: rounded ceramic bowl in front of the cistern box (x0 = cistern face)."""
    me = bpy.data.meshes.new(uname('SM_WC'))
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=40, radius1=0.5 * F, radius2=0.62 * F, depth=1.05 * F)
    for v in bm.verts:
        v.co.x *= 1.35
        v.co.x = max(v.co.x, -0.55 * F)  # flat back against the cistern
    for fc in bm.faces:
        fc.smooth = True
    bm.to_mesh(me)
    bm.free()
    o = link(bpy.data.objects.new(me.name, me), 'COL_Furniture')
    o.location = P(x0 + 0.8, z, 0.3 + 1.05 / 2)
    finish_obj(o, 'ceramic', (0.012, 3))
    cy(x0 + 0.8, z, 0.62, (1.35, 1.42), 'ceramic', seg=40, bevel=(0.01, 2)).scale.x = 1.35
    cy(x0 + 0.8, z, 0.28, (0, 0.3), 'ceramic', seg=24)


def furniture():
    # ----- Bedroom 2 -----
    bx((4.175, 3.3, 4.6, 9.5), (0, 3.9), 'beige')
    bx((4.6, 3.6, 10.8, 9.2), (0, 1.25), 'wood')
    bx((4.65, 3.65, 10.75, 9.15), (1.25, 1.95), 'linen')
    bx((8.4, 3.55, 10.85, 9.25), (1.95, 2.03), 'throw')
    bx((4.8, 4.0, 6.0, 6.2), (1.95, 2.45), 'linen')
    bx((4.8, 6.6, 6.0, 8.8), (1.95, 2.45), 'linen')
    bx((4.3, 1.9, 5.8, 3.15), (0, 1.9), 'wood')
    lamp(5.05, 2.5, 1.9)
    bx((4.175, 9.7, 6.3, 12.4), (0, 7.6), 'lightWood')
    bx((12.2, 4.2, 13.5, 8.2), (0, 2.8), 'wood')
    bx((13.44, 4.8, 13.5, 7.6), (3.6, 6.4), 'mirror', bevel=0)
    bx((6.0, 2.2, 11.9, 10.6), (0.0, 0.03), 'rugB', bevel=0)
    curtain(0.55, 4.4, 5.2, along='x')
    curtain(0.55, 12.5, 13.3, along='x')
    fan(8.8, 6.3)

    # ----- Passage storage -----
    bx((12.2, 12.85, 13.5, 18.25), (0, 7.5), 'kitchenUpper')

    # ----- Toilets -----
    bx((4.175, 13.1, 5.9, 15.0), (0, 2.7), 'wood')
    bx((4.175, 13.05, 5.95, 15.05), (2.7, 2.82), 'marble')
    bx((4.5, 13.5, 5.6, 14.6), (2.82, 3.1), 'ceramic')
    bx((4.18, 13.3, 4.22, 14.8), (3.6, 6.2), 'mirror', bevel=0)
    bx((4.18, 13.3, 4.30, 14.8), (6.25, 6.32), 'led', bevel=0)
    bx((4.175, 15.55, 4.85, 17.05), (0, 2.6), 'ceramic')
    wc_bowl(4.85, 16.3)
    bx((4.175, 18.15, 6.8, 18.21), (0, 6.8), 'showerGlass', bevel=0)
    cy(4.55, 19.3, 0.3, (6.3, 6.4), 'chrome')
    cy(5.05, 14.05, 0.04, (3.1, 3.6), 'chrome', seg=12)

    bx((4.05, 20.8, 5.8, 22.6), (0, 2.7), 'wood')
    bx((4.05, 20.75, 5.85, 22.65), (2.7, 2.82), 'marble')
    bx((4.4, 21.15, 5.5, 22.25), (2.82, 3.1), 'ceramic')
    bx((4.06, 21.0, 4.1, 22.4), (3.6, 6.2), 'mirror', bevel=0)
    bx((4.06, 21.0, 4.18, 22.4), (6.25, 6.32), 'led', bevel=0)
    bx((4.05, 23.1, 4.75, 24.6), (0, 2.6), 'ceramic')
    wc_bowl(4.75, 23.85)
    bx((4.05, 25.15, 6.4, 25.21), (0, 6.8), 'showerGlass', bevel=0)
    cy(4.4, 26.5, 0.3, (6.3, 6.4), 'chrome')
    cy(4.95, 21.7, 0.04, (3.1, 3.6), 'chrome', seg=12)

    # ----- Kitchen -----
    bx((14.0, 9.0, 16.0, 16.5), (0.3, 2.85), 'kitchenBase')
    bx((14.0, 8.95, 16.1, 16.5), (2.85, 3.0), 'stone')
    bx((16.0, 8.95, 19.55, 10.95), (0.3, 2.85), 'kitchenBase')
    bx((16.0, 8.95, 19.55, 11.05), (2.85, 3.0), 'stone')
    bx((14.0, 9.0, 16.0, 16.5), (0, 0.3), 'black')
    bx((16.0, 8.95, 19.55, 10.85), (0, 0.3), 'black')
    bx((14.3, 14.0, 15.6, 15.6), (2.95, 3.02), 'steel')
    cy(14.2, 14.8, 0.06, (3.0, 4.1), 'chrome', seg=12)
    bx((17.3, 9.3, 19.1, 10.6), (3.0, 3.06), 'screen', bevel=(0.003, 1))
    bx((17.3, 8.95, 19.1, 10.4), (6.0, 6.9), 'steel')
    bx((17.85, 8.95, 18.55, 9.6), (6.9, CEILING), 'steel')
    bx((14.0, 11.3, 15.25, 16.4), (5.2, 7.9), 'kitchenUpper')
    bx((14.0, 16.6, 16.4, 18.28), (0, 6.3), 'steel')
    # cabinet shadow gaps (handle-less look)
    for zz in (12.55, 13.8, 15.15):
        bx((15.99, zz - 0.02, 16.02, zz + 0.02), (0.4, 2.75), 'trim', bevel=0)
        bx((15.24, zz - 0.02, 15.27, zz + 0.02), (5.3, 7.8), 'trim', bevel=0)

    # ----- Balcony -----
    bx((14.3, 3.2, 19.8, 4.0), (0, 1.4), 'pot')
    for i, x in enumerate((15.0, 16.4, 17.8, 19.2)):
        blob(x, 1.9, 3.6, 0.7, seed=10 + i)
    cy(18.2, 6.0, 0.08, (0, 2.3), 'black', seg=12)
    cy(18.2, 6.0, 0.95, (2.3, 2.4), 'lightWood')
    chair(16.9, 6.1, -math.pi / 2, 'lightWood')
    chair(19.5, 6.1, math.pi / 2, 'lightWood')
    plant(22.4, 13.5, seed=20)

    # ----- Dining -----
    dx, dz = 14.3, 22.6
    cy(dx, dz, 1.8, (2.45, 2.55), 'marble', seg=64)
    cy(dx, dz, 0.22, (0.08, 2.45), 'black')
    cy(dx, dz, 0.9, (0, 0.08), 'black', seg=48)
    for i in range(5):
        a = i / 5 * math.pi * 2 + 0.3
        chair(dx + math.sin(a) * 2.35, dz + math.cos(a) * 2.35, a, 'fabric')
    cy(dx, dz, 0.03, (7.3, CEILING), 'black', seg=6)
    cy(dx, dz, 0.85, (6.7, 7.3), 'black', bevel=(0.005, 2))
    cy(dx, dz, 0.78, (6.68, 6.71), 'glow', bevel=0)
    point_light(dx, dz, 6.55, 12.0, 3000, 0.15, 'LGT_Pendant')
    bx((21.4, 19.6, 22.875, 24.6), (0.3, 2.7), 'wood')
    bx((21.35, 19.55, 22.875, 24.65), (2.7, 2.8), 'marble')
    bx((22.80, 20.3, 22.84, 23.9), (4.0, 6.6), 'painting', bevel=0)
    bx((22.84, 20.2, 22.875, 24.0), (3.9, 6.7), 'black', bevel=0)

    # ----- Drawing room -----
    bx((12.15, 29.4, 12.4, 35.8), (0, CEILING), 'tvMarble')
    bx((12.4, 30.2, 13.7, 35.0), (1.0, 1.85), 'lacquer')
    bx((12.4, 31.0, 12.5, 34.2), (3.3, 5.15), 'screen', bevel=(0.004, 1))
    bx((12.15, 36.0, 13.4, 37.625), (0.2, 3.2), 'wood')
    bx((20.7, 29.4, 22.875, 36.6), (0.2, 1.45), 'fabric')
    bx((22.15, 29.4, 22.875, 36.6), (1.45, 2.5), 'fabric')
    bx((20.7, 29.4, 22.875, 29.95), (1.45, 2.05), 'fabric')
    bx((20.7, 36.05, 22.875, 36.6), (1.45, 2.05), 'fabric')
    bx((20.8, 29.95, 22.15, 32.95), (1.45, 1.75), 'linen')
    bx((20.8, 33.05, 22.15, 36.05), (1.45, 1.75), 'linen')
    bx((21.6, 30.3, 22.1, 31.5), (1.75, 2.8), 'terracotta')
    bx((21.6, 34.6, 22.1, 35.8), (1.75, 2.8), 'blue')
    for x0, x1 in ((20.75, 20.85), (22.75, 22.85)):
        for z0 in (29.5, 36.4):
            bx((x0, z0, x1, z0 + 0.1), (0, 0.2), 'black', bevel=0)
    armchair(19.0, 29.0, 2.2)
    cy(17.4, 33.0, 1.0, (0, 1.15), 'wood')
    cy(17.4, 33.0, 1.3, (1.15, 1.3), 'marble', seg=64)
    bx((14.6, 30.0, 20.5, 36.2), (0.0, 0.03), 'rugA', bevel=0)
    curtain(22.55, 28.6, 29.4)
    curtain(22.55, 36.7, 37.5)
    plant(22.2, 25.7, seed=30)
    fan(17.6, 32.7)
    # coffee-table props
    cy(17.0, 32.6, 0.25, (1.3, 1.65), 'ceramic', seg=24)
    bx((17.6, 33.2, 18.5, 33.8), (1.3, 1.42), 'throw', bevel=(0.004, 1))

    # ----- Bedroom 1 -----
    bx((2.6, 37.2, 8.9, 37.625), (0, 3.9), 'beige')
    bx((2.8, 31.0, 8.7, 37.2), (0, 1.25), 'wood')
    bx((2.85, 31.05, 8.65, 37.15), (1.25, 1.95), 'linen')
    bx((2.75, 30.95, 8.75, 33.2), (1.95, 2.03), 'terracotta')
    bx((3.3, 35.7, 5.5, 36.9), (1.95, 2.45), 'linen')
    bx((6.0, 35.7, 8.2, 36.9), (1.95, 2.45), 'linen')
    bx((1.3, 36.2, 2.5, 37.5), (0, 1.9), 'wood')
    bx((8.95, 36.2, 9.95, 37.5), (0, 1.9), 'wood')
    lamp(1.9, 36.85, 1.9)
    lamp(9.45, 36.85, 1.9)
    bx((10.1, 32.4, 11.65, 37.625), (0, 7.6), 'lightWood')
    for zz in (33.7, 35.0, 36.3):
        bx((10.08, zz - 0.02, 10.11, zz + 0.02), (0.1, 7.5), 'trim', bevel=0)
    bx((2.0, 28.4, 9.6, 33.4), (0.0, 0.03), 'rugA', bevel=0)
    curtain(0.5, 28.6, 29.5)
    curtain(0.5, 35.8, 36.7)
    fan(6.0, 32.5)

    # ----- Utility balcony -----
    bx((0.4, 25.0, 2.4, 27.0), (0, 2.8), 'ceramic')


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
    return tuple(0.66 + 0.34 * v for v in c)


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
    o = light_obj('LGT_Downlight', 'SPOT', energy, k, P(x, z, CEILING - 0.05), 0.03)
    o.data.spot_size = math.radians(angle)
    o.data.spot_blend = 0.9
    # visible trim + lens
    cy(x, z, 0.28, (CEILING - 0.02, CEILING), 'fan', 'COL_Lights', seg=24, bevel=0)
    cy(x, z, 0.2, (CEILING - 0.03, CEILING - 0.02), 'glow', 'COL_Lights', seg=24, bevel=0)
    return o


def build_lights():
    rooms = {
        'room2': [(6.5, 3.0), (11.2, 3.0), (6.5, 9.8), (11.2, 9.8)],
        'room1': [(3.0, 30.0), (9.0, 30.0), (3.0, 35.4), (9.0, 35.4)],
        'drawing': [(14.6, 30.6), (20.4, 30.6), (14.6, 35.2), (20.4, 35.2)],
        'dining': [(10.6, 20.4), (10.6, 25.6), (18.2, 20.4), (18.2, 25.6), (21.5, 16.4)],
        'kitchen': [(15.2, 11.6), (15.2, 15.4), (17.9, 13.8)],
        'passage': [(10.8, 14.2), (10.8, 17.4)],
        'toilet1': [(6.4, 14.6), (6.0, 19.4)],
        'toilet2': [(6.4, 22.4), (6.0, 26.4)],
        'utility': [(1.9, 24.8)],
        'balcony': [(16.5, 5.6), (21.4, 6.0), (21.5, 11.6)],
    }
    for rid, pts in rooms.items():
        for x, z in pts:
            e = 30.0 if rid in ('toilet1', 'toilet2') else 12.0 if rid in ('utility', 'balcony', 'passage') else 18.0
            downlight(x, z, e)
    # TV wall washers (grazing light like the builder's hall render)
    for z in (30.2, 32.6, 35.0):
        o = downlight(12.95, z, 14.0, angle=55)
        o.rotation_euler = (0, math.radians(12), 0)  # tilt the beam toward the TV wall (-x)
    # cove: a few soft area lights pointing up from the bulkhead strips, backing up the emissive strip
    for (cx, cz, sx, sz) in [(17.575, 32.7, 8.15, 7.4), (15.925, 22.95, 11.45, 5.7)]:
        a = light_obj('LGT_Cove', 'AREA', 35.0, 3800, P(cx, cz, CEILING - 0.75), 0.1)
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

SUN_DIR = Vector((0.62, 0.6, 0.5)).normalized()  # three.js SUN_DIR (0.62, 0.5, -0.6) in Blender axes


def build_world():
    w = bpy.data.worlds.new('WRL_Jaipur')
    SCENE.world = w
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    sky = nt.nodes.new('ShaderNodeTexSky')
    sky.sky_type = 'MULTIPLE_SCATTERING'
    elev = math.asin(SUN_DIR.z)
    az = math.atan2(SUN_DIR.y, SUN_DIR.x)
    sky.sun_elevation = elev
    sky.sun_disc = False  # direct sun comes from the sun lamp
    sky.altitude = DROP_M + 300
    for k, v in (('air_density', 1.0), ('aerosol_density', 2.2), ('ozone_density', 1.0)):
        if hasattr(sky, k):
            setattr(sky, k, v)
    # find the rotation that puts the sky's sun where the lamp is
    best = (9, 0)
    for i in range(72):
        r = i * math.pi / 36
        sky.sun_rotation = r
        d = Vector(sky.sun_direction)
        if d.length > 0:
            err = (Vector((d.x, d.y, 0)).normalized() - Vector((SUN_DIR.x, SUN_DIR.y, 0)).normalized()).length
            best = min(best, (err, r))
    sky.sun_rotation = best[1]
    bg.inputs['Strength'].default_value = 0.35
    nt.links.new(sky.outputs[0], bg.inputs[0])
    nt.links.new(bg.outputs[0], out.inputs[0])

    sun = bpy.data.lights.new('LGT_Sun', 'SUN')
    sun.energy = 3.2
    sun.angle = math.radians(0.55)
    sun.color = kelvin(5600)
    so = link(bpy.data.objects.new('LGT_Key_Sun', sun), 'COL_Lights')
    so.rotation_euler = SUN_DIR.to_track_quat('Z', 'Y').to_euler()
    return az


def build_outside():
    c = 'COL_Outside'
    ground = box('SM_Ground', Vector((11 * F, -19 * F, -DROP_M - 0.5)), (6000, 6000, 1.0), 'ground', c, bevel=0)
    ground.visible_shadow = False
    rnd = random.Random(99)
    cx, cy_ = 11 * F, -19 * F
    for i in range(180):
        a = rnd.random() * math.pi * 2
        d = 90 + rnd.random() * 1500
        wdt = 15 + rnd.random() * 30
        h = 8 + rnd.random() * (55 if rnd.random() > 0.85 else 22)
        dep = 12 + rnd.random() * 25
        o = box(f'SM_City_{i:03d}', Vector((cx + math.cos(a) * d, cy_ + math.sin(a) * d, -DROP_M + h / 2)),
                (wdt, dep, h), 'city', c, rot=(0, 0, rnd.random() * math.pi), bevel=0)
        o.visible_shadow = False
    # the other two V Park towers, roughly where the site plan puts them
    for (ox, oy, rot) in [(-34.0, 6.0, 0.0), (40.0, -30.0, 0.3)]:
        tw = box(uname('SM_Tower'), Vector((ox, oy, -DROP_M + 32)), (26, 18, 64), 'facade', c, rot=(0, 0, rot), bevel=0)
        tw.visible_shadow = False


# ------------------------------------------------------------------ render setup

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
    cy_.transparent_max_bounces = 16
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
    furniture()
    build_lights()
    window_portals()
    build_world()
    build_outside()
    cam = setup_render()
    print(f'[vpark] objects: {len(bpy.data.objects)}, materials: {len(bpy.data.materials)}')

    os.makedirs(os.path.dirname(BLEND), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND, compress=True)
    print('[vpark] saved', BLEND)

    nodes = PLAN['NODES']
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
        t0 = time.time()
        bpy.ops.render.render(write_still=True)
        print(f'[vpark] rendered {n["id"]} -> {path} in {time.time() - t0:.0f}s')


main()
