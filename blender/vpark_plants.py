"""
Fractal plants for the V Park renders.

A stem splits into smaller copies of itself (an L-system walked recursively) and the last twigs carry leaves.
Leaves are simple bent cards; their outline is cut by an alpha mask computed in the shader, so there are no
image files. Every species is one mesh: each plant in the scene is an instance of it.
"""

import math
import random

import bpy
from mathutils import Quaternion, Vector

UP = Vector((0, 0, 1))


class Mesh:
    """Collects verts/faces with UVs, a per-leaf random value and a material index (0 bark, 1 leaf)."""

    def __init__(self):
        self.v, self.f, self.uv, self.rnd, self.mi = [], [], [], [], []

    def add(self, verts, uvs, faces, rnd, mat):
        k = len(self.v)
        self.v += [tuple(p) for p in verts]
        self.uv += uvs
        self.rnd += [rnd] * len(verts)
        for f in faces:
            self.f.append(tuple(i + k for i in f))
            self.mi.append(mat)

    def build(self, name, bark, leaf):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        uv = me.uv_layers.new(name='UVMap')
        for loop in me.loops:
            uv.data[loop.index].uv = self.uv[loop.vertex_index]
        a = me.attributes.new('leaf_rnd', 'FLOAT', 'POINT')
        a.data.foreach_set('value', self.rnd)
        me.materials.append(bark)
        me.materials.append(leaf)
        me.polygons.foreach_set('material_index', self.mi)
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        me.update()
        return me


def frame(d):
    s = Vector((1, 0, 0)) if abs(d.x) < 0.9 else Vector((0, 1, 0))
    t = d.cross(s).normalized()
    return t.cross(d).normalized(), t


def limb(m, pts, radii, sides=7):
    """Tapered tube through a list of points."""
    verts, uvs, faces = [], [], []
    ln = 0
    for i, (p, r) in enumerate(zip(pts, radii)):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        s, t = frame(d)
        if i:
            ln += (p - pts[i - 1]).length
        for j in range(sides + 1):
            a = j / sides * math.tau
            verts.append(p + (s * math.cos(a) + t * math.sin(a)) * r)
            uvs.append((j / sides, ln * 6))
    w = sides + 1
    for i in range(len(pts) - 1):
        for j in range(sides):
            k = i * w + j
            faces.append((k, k + 1, k + w + 1, k + w))
    m.add(verts, uvs, faces, 0.5, 0)


def leaf(m, base, direction, normal, length, width, droop, rnd, seg=4, fold=0.12):
    """Bent card: midrib lower than the edges, tip drooping. UV v runs from stalk to tip."""
    d = direction.normalized()
    side = d.cross(normal).normalized()
    n = side.cross(d).normalized()
    verts, uvs, faces = [], [], []
    p = base.copy()
    for i in range(seg + 1):
        t = i / seg
        for u in (0.0, 0.5, 1.0):
            x = (u - 0.5) * width
            verts.append(p + side * x + n * (abs(u - 0.5) * 2 * fold * width))
            uvs.append((u, t))
        q = Quaternion(side, -droop / seg)
        d = q @ d
        n = q @ n
        p = p + d * (length / seg)
    for i in range(seg):
        for j in range(2):
            k = i * 3 + j
            faces.append((k, k + 1, k + 4, k + 3))
    m.add(verts, uvs, faces, rnd, 1)


def bend(d, tilt, spin):
    s, _ = frame(d)
    v = Quaternion(s, tilt) @ d
    return (Quaternion(d, spin) @ v).normalized()


def forking(m, rnd, at, d, length, radius, level, depth, split, spread, shrink, lift, on_twig):
    """One branch and, recursively, everything that grows from it."""
    wob = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.4, 0.6))) * length * 0.09
    mid = at + d * length * 0.5 + wob
    end = at + d * length
    limb(m, [at, mid, end], [radius, radius * 0.86, radius * 0.68], max(4, 8 - level))
    if level >= depth:
        on_twig(at, mid, end, d)
        return
    spin = rnd.uniform(0, math.tau)
    for i in range(split):
        nd = bend(d, spread * rnd.uniform(0.65, 1.3), spin + i / split * math.tau + rnd.uniform(-0.35, 0.35))
        nd.z += lift
        forking(m, rnd, end, nd.normalized(), length * shrink * rnd.uniform(0.85, 1.15), radius * 0.66,
                level + 1, depth, split, spread, shrink, lift, on_twig)


# ------------------------------------------------------------------ species (metres)

def rubber_plant(bark, leaf_mat, seed=3):
    """Indoor ficus: a few woody stems with large glossy leaves in a spiral."""
    m, rnd = Mesh(), random.Random(seed)

    def twig(a, mid, e, d):
        for i in range(8):
            t = 0.1 + i * 0.13
            p = a.lerp(e, min(t, 1.0))
            s, c = frame(d)
            ang = i * 2.399963 + rnd.uniform(-0.3, 0.3)
            out = (s * math.cos(ang) + c * math.sin(ang)) * 0.85 + d * rnd.uniform(0.35, 0.8)
            leaf(m, p, out, UP + out * 0.2, rnd.uniform(0.16, 0.24), rnd.uniform(0.085, 0.12), rnd.uniform(0.5, 1.1), rnd.random(), 5, 0.1)

    for k in range(4):
        a = k / 4 * math.tau + 0.5
        d = Vector((math.cos(a) * 0.3, math.sin(a) * 0.3, 1)).normalized()
        forking(m, rnd, Vector((math.cos(a) * 0.035, math.sin(a) * 0.035, 0)), d, rnd.uniform(0.26, 0.38), 0.011, 0, 2, 2, 0.42, 0.85, 0.42, twig)
    return m.build('SM_RubberPlant', bark, leaf_mat)


def areca_palm(bark, leaf_mat, seed=5, fronds=17):
    """Indoor palm: arching fronds, each with paired leaflets."""
    m, rnd = Mesh(), random.Random(seed)
    for k in range(fronds):
        a = k * 2.399963 + rnd.uniform(-0.2, 0.2)
        lean = 0.04 + 0.2 * (k / fronds) + rnd.uniform(-0.05, 0.05)
        out = Vector((math.cos(a), math.sin(a), 0))
        ln = rnd.uniform(0.95, 1.3)
        pts, d = [out * 0.04], (UP * math.cos(lean) + out * math.sin(lean)).normalized()
        side = UP.cross(out).normalized()
        n = 15
        for i in range(n):
            pts.append(pts[-1] + d * (ln / n))
            d = Quaternion(side, 0.05 * (0.2 + 1.6 * i / n)) @ d
        limb(m, pts, [0.007 * (1 - 0.75 * i / n) for i in range(n + 1)], 5)
        for i in range(4, n + 1):
            t = i / n
            d = (pts[i] - pts[i - 1]).normalized()
            size = math.sin(math.pi * (0.18 + 0.72 * (t - 0.25) / 0.75)) * 0.34
            for s in (-1, 1):
                for h in (0.0, 0.5):
                    p = pts[i - 1].lerp(pts[i], h)
                    dr = (side * s * 0.9 + d * 0.75 + UP * 0.12).normalized()
                    leaf(m, p, dr, UP, size * rnd.uniform(0.85, 1.1), 0.021, rnd.uniform(0.5, 1.0), rnd.random(), 3, 0.25)
    return m.build('SM_ArecaPalm', bark, leaf_mat)


def balcony_shrub(bark, leaf_mat, seed=11):
    """Dense little shrub for planters."""
    m, rnd = Mesh(), random.Random(seed)

    def twig(a, mid, e, d):
        for i in range(9):
            p = a.lerp(e, 0.15 + i * 0.1)
            out = (Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.2, 0.9))) + d * 0.5).normalized()
            leaf(m, p, out, UP, rnd.uniform(0.035, 0.06), rnd.uniform(0.018, 0.028), rnd.uniform(0.2, 0.9), rnd.random(), 2, 0.15)

    for k in range(6):
        a = k / 6 * math.tau
        d = Vector((math.cos(a) * 0.55, math.sin(a) * 0.55, 1)).normalized()
        forking(m, rnd, Vector((0, 0, 0)), d, rnd.uniform(0.09, 0.14), 0.005, 0, 2, 3, 0.62, 0.78, 0.16, twig)
    return m.build('SM_BalconyShrub', bark, leaf_mat)


def street_tree(bark, leaf_mat, seed, kind='neem'):
    """Outdoor tree about 5.5 m tall at scale 1: same fork rule, each card holds a whole spray of leaves."""
    m, rnd = Mesh(), random.Random(seed)
    if kind == 'ashoka':
        limb(m, [Vector((0, 0, 0)), Vector((0, 0, 6.2))], [0.12, 0.02], 6)
        for i in range(190):
            t = i / 190
            a = i * 2.399963
            r = 0.66 * (1 - t) ** 0.55 + 0.05
            out = Vector((math.cos(a), math.sin(a), 0))
            leaf(m, out * r * 0.5 + UP * (1.1 + t * 5.7), out * 0.55 - UP * 0.75, out, 0.85 - 0.3 * t, 0.6, 0.3, rnd.random(), 2)
        return m.build('SM_Ashoka', bark, leaf_mat)
    if kind == 'palm':
        pts = [Vector((math.sin(i * 0.3) * 0.35, 0, 6 * i / 5)) for i in range(6)]
        limb(m, pts, [0.2, 0.16, 0.15, 0.14, 0.13, 0.12], 8)
        for k in range(20):
            a = k * 2.399963
            out = Vector((math.cos(a), math.sin(a), 0))
            pitch = 0.95 - k / 20 * 1.2
            d = (out * math.cos(pitch) + UP * math.sin(pitch)).normalized()
            side = UP.cross(out).normalized()
            p = pts[-1].copy()
            for i in range(14):
                q = p + d * 0.2
                size = math.sin(math.pi * (0.15 + 0.75 * i / 14)) * 0.75
                for s in (-1, 1):
                    leaf(m, p, side * s + d * 0.7 - UP * 0.25, UP, size, 0.11, 0.7, rnd.random(), 2)
                p, d = q, Quaternion(side, 0.11) @ d
        return m.build('SM_StreetPalm', bark, leaf_mat)

    def twig(a, mid, e, d):
        for _ in range(15):
            p = e + Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0.1, 0.8))) * 0.38
            out = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.5, 0.7)))
            leaf(m, p, out, Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), 1)), rnd.uniform(0.5, 0.85), rnd.uniform(0.45, 0.7), 0.5, rnd.random(), 2)

    if kind == 'shrub':
        for k in range(5):
            a = k / 5 * math.tau
            forking(m, rnd, Vector((0, 0, 0)), Vector((math.cos(a) * 0.5, math.sin(a) * 0.5, 1)).normalized(), 0.5, 0.05, 0, 1, 2, 0.7, 0.8, 0.1, twig)
        return m.build('SM_Shrub', bark, leaf_mat)
    limb(m, [Vector((0, 0, -0.2)), Vector((0.05, 0.03, 0.9)), Vector((0, 0, 1.8))], [0.24, 0.18, 0.16], 9)
    for k in range(4):
        a = k / 4 * math.tau + rnd.uniform(-0.3, 0.3)
        d = Vector((math.cos(a) * 0.8, math.sin(a) * 0.8, 1)).normalized()
        forking(m, rnd, Vector((0, 0, 1.75)), d, rnd.uniform(1.2, 1.55), 0.11, 1, 3, 2, 0.62, 0.74, 0.18, twig)
    return m.build('SM_Neem', bark, leaf_mat)


# ------------------------------------------------------------------ materials

def leaf_material(nb, lin, outline, dark, light, gloss=0.35, hazed=None):
    """
    outline 'blade': one leaf per card (ellipse with a pointed tip); 'spray': many small leaves per card.
    The mask drives a mix with a transparent shader: this is the alpha cut-out.
    """
    uvn = nb.n('ShaderNodeUVMap', uv_map='UVMap')
    sep = nb.n('ShaderNodeSeparateXYZ')
    nb.link(uvn.outputs[0], sep.inputs[0])
    u, v = sep.outputs[0], sep.outputs[1]
    rnd = nb.n('ShaderNodeAttribute', attribute_name='leaf_rnd').outputs['Fac']
    off = nb.math('ABSOLUTE', nb.math('SUBTRACT', u, 0.5))
    if outline == 'blade':
        # half-width along the leaf: widest at 40 %, pointed tip
        prof = nb.math('MULTIPLY', nb.math('POWER', nb.math('SINE', nb.math('MULTIPLY', nb.math('POWER', v, 0.78), math.pi)), 0.72), 0.49)
        mask = nb.math('LESS_THAN', off, prof)
        rib = nb.math('LESS_THAN', off, 0.018)
        ang = nb.math('SUBTRACT', nb.math('MULTIPLY', v, 11.0), nb.math('MULTIPLY', off, 6.0))
        veins = nb.math('POWER', nb.math('ABSOLUTE', nb.math('SINE', nb.math('MULTIPLY', ang, math.pi))), 0.35)
        relief = nb.math('SUBTRACT', veins, nb.math('MULTIPLY', rib, 0.9))
        shade = nb.math('ADD', nb.math('MULTIPLY', veins, 0.25), nb.math('MULTIPLY', rnd, 0.6))
    else:
        comb = nb.n('ShaderNodeCombineXYZ')
        nb.link(nb.math('ADD', u, nb.math('MULTIPLY', rnd, 40.0)), comb.inputs[0])
        nb.link(v, comb.inputs[1])
        vo = nb.n('ShaderNodeTexVoronoi', voronoi_dimensions='2D', inputs={'Scale': 7.0, 'Randomness': 1.0})
        nb.link(comb.outputs[0], vo.inputs['Vector'])
        rad = nb.math('ADD', nb.math('POWER', nb.math('MULTIPLY', off, 2.0), 2.0),
                      nb.math('POWER', nb.math('MULTIPLY', nb.math('SUBTRACT', v, 0.5), 2.0), 2.0))
        mask = nb.math('LESS_THAN', vo.outputs['Distance'], nb.math('SUBTRACT', 0.56, nb.math('MULTIPLY', rad, 0.3)))
        relief = vo.outputs['Distance']
        shade = nb.math('ADD', nb.math('MULTIPLY', vo.outputs['Distance'], 0.5), nb.math('MULTIPLY', rnd, 0.6))
    col = nb.ramp(shade, [(0.1, lin(dark)), (0.8, lin(light))])
    b = nb.n('ShaderNodeBump', inputs={'Strength': 0.35, 'Distance': 0.002})
    nb.link(relief, b.inputs['Height'])
    p = nb.principled(**{'Base Color': col, 'Roughness': gloss, 'Normal': b.outputs['Normal']})
    tr = nb.n('ShaderNodeBsdfTranslucent')
    nb.link(nb.mix(0.45, col, (*lin('#9dbb4a'), 1)), tr.inputs['Color'])
    body = nb.n('ShaderNodeMixShader')
    body.inputs[0].default_value = 0.32
    nb.link(p.outputs[0], body.inputs[1])
    nb.link(tr.outputs[0], body.inputs[2])
    sh = hazed(nb, body.outputs[0]) if hazed else body.outputs[0]
    cut = nb.n('ShaderNodeMixShader')
    nb.link(mask, cut.inputs[0])
    nb.link(nb.n('ShaderNodeBsdfTransparent').outputs[0], cut.inputs[1])
    nb.link(sh, cut.inputs[2])
    nb.finish(cut.outputs[0])


def bark_material(nb, lin, a, b):
    uvn = nb.n('ShaderNodeUVMap', uv_map='UVMap')
    nz = nb.n('ShaderNodeTexNoise', inputs={'Scale': 7.0, 'Detail': 5.0})
    nb.link(uvn.outputs[0], nz.inputs['Vector'])
    bp = nb.n('ShaderNodeBump', inputs={'Strength': 0.6, 'Distance': 0.004})
    nb.link(nz.outputs[0], bp.inputs['Height'])
    col = nb.ramp(nz.outputs[0], [(0.3, lin(a)), (0.7, lin(b))])
    nb.finish(nb.principled(**{'Base Color': col, 'Roughness': 0.85, 'Normal': bp.outputs['Normal']}).outputs[0])
