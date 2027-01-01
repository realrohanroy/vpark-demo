"""
The V Park neighbourhood outside the flat's windows, built from blender/city.json
(the same layout the web aerial view uses; see src/data/cityLayout.ts).

Site metres (x east, y up, z south) map to Blender as X = Cx - x, Y = Cy + z, Z = y - drop:
the flat stands on Tower B's south side with its balcony facing the pool and the main road.
Buildings are one mesh with windows drawn by the shader; trees and cars are instances.
"""

import json
import math
import os
import random

import bpy
import vpark_plants as plants

F = 0.3048


class Boxes:
    """Many axis-aligned boxes as one mesh: per-corner UVs in metres, tint colour and a few per-box numbers."""

    FACES = (((0, 3, 2, 1), None), ((4, 5, 6, 7), 'top'), ((0, 1, 5, 4), 'x'), ((1, 2, 6, 5), 'y'), ((2, 3, 7, 6), 'x'), ((3, 0, 4, 7), 'y'))

    def __init__(self):
        self.v, self.f, self.uv, self.col, self.info = [], [], [], [], []

    def add(self, c, size, rgb, info=(0, 0, 0), rot=0.0, pitch=0.0):
        (x, y, z), (sx, sy, sz) = c, size
        cr, sr, cp, sp = math.cos(rot), math.sin(rot), math.cos(pitch), math.sin(pitch)
        pts = []
        for px, py, pz in ((-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1), (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)):
            a, b, h = px * sx / 2, py * sy / 2, pz * sz / 2
            a, h = a * cp - h * sp, a * sp + h * cp
            pts.append((x + a * cr - b * sr, y + a * sr + b * cr, z + h))
        for side, (idx, kind) in enumerate(self.FACES):
            if kind is None:
                continue
            k = len(self.v)
            self.v += [pts[i] for i in idx]
            self.f.append((k, k + 1, k + 2, k + 3))
            w = sx if kind in ('x', 'top') else sy
            h = sz if kind != 'top' else sy
            self.uv += [(0, 0), (w, 0), (w, h), (0, h)]
            self.col += [(*rgb, 1.0 if kind != 'top' else 0.0)] * 4   # alpha: 1 = wall, 0 = roof
            self.info += [(info[0], info[1], info[2] if len(info) < 4 or side == info[3] else 0)] * 4

    def build(self, name, material):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        uv = me.uv_layers.new(name='UVMap')
        uv.data.foreach_set('uv', [c for p in self.uv for c in p])  # every vertex is used by exactly one corner
        a = me.color_attributes.new('tint', 'FLOAT_COLOR', 'POINT')
        a.data.foreach_set('color', [c for p in self.col for c in p])
        b = me.attributes.new('info', 'FLOAT_VECTOR', 'POINT')
        b.data.foreach_set('vector', [c for p in self.info for c in p])
        me.materials.append(material)
        me.update()
        return me


def car_mesh(name, kind, paint, glass, dark):
    """Side profile pulled across the width; the window band is a second, slightly wider slab."""
    P = {
        'car': (1.7, [(-2.0, .35), (-2.05, .8), (-1.75, .98), (-1.2, 1.0), (-.75, 1.46), (.55, 1.48), (1.15, 1.0), (1.9, .88), (2.05, .6), (2.0, .35)],
                [(-1.05, 1.02), (-.68, 1.4), (.5, 1.41), (.98, 1.02)], [(-1.25, .33), (1.28, .33)]),
        'auto': (1.3, [(-1.3, .35), (-1.35, 1.65), (.35, 1.75), (.85, 1.05), (1.25, .8), (1.3, .35)],
                 [(-.8, .95), (-.8, 1.5), (.25, 1.55), (.6, 1.05)], [(-.9, .25), (1.0, .25)]),
        'bus': (2.5, [(-5, .5), (-5, 3.0), (4.8, 3.0), (5, 2.0), (5, .5)], [(-4.7, 1.5), (-4.7, 2.5), (4.5, 2.5), (4.7, 1.5)], [(-3.2, .5), (3.2, .5)]),
        'bike': (.35, [(-.75, .5), (-.8, .85), (0, .82), (.3, 1.05), (.55, 1.0), (.7, .5)], None, [(-.65, .3), (.65, .3)]),
    }
    w, body, win, wheels = P[kind]
    v, f, mi = [], [], []

    def slab(poly, half, m):
        k, n = len(v), len(poly)
        for s in (-1, 1):
            v.extend((x, s * half, z) for x, z in poly)
        f.append(tuple(range(k, k + n)))
        f.append(tuple(reversed(range(k + n, k + 2 * n))))
        mi.extend((m, m))
        for i in range(n):
            j = (i + 1) % n
            f.append((k + i, k + i + n, k + j + n, k + j))
            mi.append(m)

    slab(body, w / 2, 0)
    if win:
        slab(win, w / 2 + .012, 1)
    for wx, r in wheels:
        for s in (-1, 1):
            k = len(v)
            slab([(wx + r * math.cos(a / 12 * math.tau), r + r * math.sin(a / 12 * math.tau)) for a in range(12)], .1, 2)
            for i in range(k, len(v)):
                v[i] = (v[i][0], v[i][1] + s * (w / 2 - .1), v[i][2])
    me = bpy.data.meshes.new(name)
    me.from_pydata(v, [], f)
    for m in (paint, glass, dark):
        me.materials.append(m)
    me.polygons.foreach_set('material_index', mi)
    me.update()
    return me


class City:
    def __init__(self, NB, lin, link, drop, sky_node, strength, flat=None):
        self.NB, self.lin, self.link_fn, self.drop = NB, lin, link, drop
        self.sky_node, self.strength = sky_node, strength
        here = os.path.dirname(os.path.abspath(__file__))
        with open(os.path.join(here, 'city.json'), encoding='utf-8') as f:
            self.D = json.load(f)
        fl = flat or self.D['FLAT']     # where this flat sits in Tower B
        self.cx = fl['planX'] * F + fl['x']
        self.cy = -fl['planZ'] * F - fl['z']
        self.mats = {}

    def P(self, x, y, z):
        return (self.cx - x, self.cy + z, y - self.drop)

    def obj(self, name, me):
        return self.link_fn(bpy.data.objects.new(name, me), 'COL_Outside')

    # ---------------------------------------------------------------- materials

    def haze(self, nb, shader):
        """Aerial perspective: far things melt into exactly the sky colour behind them."""
        pos = nb.n('ShaderNodeNewGeometry').outputs['Position']
        ln = nb.n('ShaderNodeVectorMath', operation='LENGTH')
        nb.link(pos, ln.inputs[0])
        fac = nb.math('SUBTRACT', 1.0, nb.math('EXPONENT', nb.math('DIVIDE', ln.outputs['Value'], -8500.0)))
        flat = nb.n('ShaderNodeVectorMath', operation='MULTIPLY')
        nb.link(pos, flat.inputs[0])
        flat.inputs[1].default_value = (1, 1, 0)
        nrm = nb.n('ShaderNodeVectorMath', operation='NORMALIZE')
        nb.link(flat.outputs[0], nrm.inputs[0])
        up = nb.n('ShaderNodeVectorMath', operation='ADD')
        nb.link(nrm.outputs[0], up.inputs[0])
        up.inputs[1].default_value = (0, 0, 0.03)
        sky = self.sky_node(nb.nt)
        nb.link(up.outputs[0], sky.inputs['Vector'])
        em = nb.n('ShaderNodeEmission')
        em.inputs['Strength'].default_value = self.strength
        nb.link(sky.outputs[0], em.inputs['Color'])
        ms = nb.n('ShaderNodeMixShader')
        nb.link(fac, ms.inputs[0])
        nb.link(shader, ms.inputs[1])
        nb.link(em.outputs[0], ms.inputs[2])
        return ms.outputs[0]

    def material(self, name):
        m = bpy.data.materials.new('MAT_City_' + name)
        try:
            m.cycles.emission_sampling = 'NONE'  # haze is not a lamp
        except Exception:
            pass
        self.mats[name] = m
        return self.NB(m), m

    def plain(self, name, color=None, rough=0.9, grain=0.0, scale=1.0, metal=0.0):
        """Flat colour (or the mesh's tint) with soft grime."""
        nb, m = self.material(name)
        col = (*self.lin(color), 1) if color else nb.n('ShaderNodeAttribute', attribute_name='tint').outputs['Color']
        if grain:
            nz = nb.n('ShaderNodeTexNoise', inputs={'Scale': scale, 'Detail': 6.0, 'Roughness': 0.65})
            nb.link(nb.n('ShaderNodeNewGeometry').outputs['Position'], nz.inputs['Vector'])
            k = nb.math('ADD', nb.math('MULTIPLY', nz.outputs[0], grain * 2), 1.0 - grain)
            col = self.tone(nb, col, k)
        nb.finish(self.haze(nb, nb.principled(**{'Base Color': col, 'Roughness': rough, 'Metallic': metal}).outputs[0]))
        return m

    def tone(self, nb, col, k):
        v = nb.n('ShaderNodeVectorMath', operation='SCALE')
        if hasattr(col, 'is_output'):
            nb.link(col, v.inputs[0])
        else:
            v.inputs[0].default_value = col[:3]
        nb.link(k, v.inputs['Scale'])
        return v.outputs[0]

    def walls(self):
        """Painted plaster with real-size windows, rain streaks and a grimy concrete roof."""
        nb, m = self.material('walls')
        at = nb.n('ShaderNodeAttribute', attribute_name='tint')
        info = nb.n('ShaderNodeSeparateXYZ')
        nb.link(nb.n('ShaderNodeAttribute', attribute_name='info').outputs['Vector'], info.inputs[0])
        uv = nb.n('ShaderNodeSeparateXYZ')
        nb.link(nb.n('ShaderNodeUVMap', uv_map='UVMap').outputs[0], uv.inputs[0])
        M = nb.math
        u, v = uv.outputs[0], uv.outputs[1]
        floor_h, rnd, shop = info.outputs[0], info.outputs[1], info.outputs[2]
        cu, cv = M('DIVIDE', u, 3.1), M('DIVIDE', v, floor_h)
        fu, fv = M('FRACT', cu), M('FRACT', cv)
        cell = nb.n('ShaderNodeCombineXYZ')
        nb.link(M('FLOOR', cu), cell.inputs[0])
        nb.link(M('FLOOR', cv), cell.inputs[1])
        nb.link(M('MULTIPLY', rnd, 97.0), cell.inputs[2])
        wn = nb.n('ShaderNodeTexWhiteNoise', noise_dimensions='3D')
        nb.link(cell.outputs[0], wn.inputs['Vector'])
        r = wn.outputs['Value']
        half = M('ADD', 0.13, M('MULTIPLY', r, 0.13))
        du = M('ABSOLUTE', M('SUBTRACT', fu, 0.5))
        on = M('MULTIPLY', M('GREATER_THAN', r, 0.16), at.outputs['Alpha'])

        def rect(dw, lo, hi):
            a = M('MULTIPLY', M('LESS_THAN', du, M('ADD', half, dw)), M('GREATER_THAN', fv, lo))
            return M('MULTIPLY', M('MULTIPLY', a, M('LESS_THAN', fv, hi)), on)

        frame, pane = rect(0.025, 0.3, 0.735), rect(0.0, 0.325, 0.715)
        mull = M('LESS_THAN', M('ABSOLUTE', M('SUBTRACT', M('FRACT', M('MULTIPLY', fu, 6.2)), 0.5)), 0.06)
        pane = M('MULTIPLY', pane, M('SUBTRACT', 1.0, mull))
        shade = rect(0.05, 0.735, 0.775)   # chajja over each window
        # rain streaks: noise stretched downward
        st = nb.n('ShaderNodeCombineXYZ')
        nb.link(M('ADD', u, M('MULTIPLY', rnd, 50.0)), st.inputs[0])
        nb.link(M('MULTIPLY', v, 0.16), st.inputs[1])
        nz = nb.n('ShaderNodeTexNoise', inputs={'Scale': 1.3, 'Detail': 6.0, 'Roughness': 0.7})
        nb.link(st.outputs[0], nz.inputs['Vector'])
        k = M('ADD', 0.56, M('MULTIPLY', nz.outputs[0], 0.5))
        hs = nb.n('ShaderNodeHueSaturation', inputs={'Saturation': 1.35})
        nb.link(at.outputs['Color'], hs.inputs['Color'])
        col = self.tone(nb, hs.outputs[0], k)
        gz = nb.n('ShaderNodeTexNoise', inputs={'Scale': 0.5, 'Detail': 7.0, 'Roughness': 0.7})
        nb.link(nb.n('ShaderNodeNewGeometry').outputs['Position'], gz.inputs['Vector'])
        roof = nb.ramp(gz.outputs[0], [(0.3, self.lin('#8d857a')), (0.55, self.lin('#b9b0a1')), (0.75, self.lin('#cbbfa9'))])
        col = nb.mix(at.outputs['Alpha'], roof, col)
        col = nb.mix(M('MULTIPLY', shade, 0.5), col, (0.85, 0.82, 0.76, 1))
        col = nb.mix(frame, col, (*self.lin('#6d5a48'), 1))
        col = nb.mix(pane, col, (0.018, 0.024, 0.03, 1))
        # shops: a dark open front or a rolled shutter on the ground floor
        sh = M('MULTIPLY', M('MULTIPLY', shop, M('LESS_THAN', cv, 0.8)), at.outputs['Alpha'])
        sh = M('MULTIPLY', sh, M('LESS_THAN', du, 0.46))
        stripes = M('ADD', 0.7, M('MULTIPLY', M('FRACT', M('MULTIPLY', v, 7.0)), 0.3))
        shutter = self.tone(nb, self.lin('#7f8a90') + (1,), stripes)
        front = nb.mix(M('GREATER_THAN', r, 0.55), (0.03, 0.026, 0.022, 1), shutter)
        col = nb.mix(sh, col, front)
        rough = M('SUBTRACT', 0.9, M('MULTIPLY', pane, 0.8))
        nb.finish(self.haze(nb, nb.principled(**{'Base Color': col, 'Roughness': rough}).outputs[0]))
        return m

    def towers_mat(self):
        """Towers A and C: full-width glazing between white piers, as on the aerial model."""
        nb, m = self.material('tower')
        at = nb.n('ShaderNodeAttribute', attribute_name='tint')
        uv = nb.n('ShaderNodeSeparateXYZ')
        nb.link(nb.n('ShaderNodeUVMap', uv_map='UVMap').outputs[0], uv.inputs[0])
        M = nb.math
        u, v = uv.outputs[0], uv.outputs[1]
        fu = M('FRACT', M('DIVIDE', u, 3.6))
        glass = M('MULTIPLY', M('LESS_THAN', M('ABSOLUTE', M('SUBTRACT', fu, 0.5)), 0.38), M('LESS_THAN', v, 2.35))
        bars = M('GREATER_THAN', M('FRACT', M('DIVIDE', u, 0.9)), 0.07)
        rail = M('LESS_THAN', M('ABSOLUTE', M('SUBTRACT', v, 1.0)), 0.035)
        glass = M('MULTIPLY', glass, M('MULTIPLY', bars, M('SUBTRACT', 1.0, rail)))
        cell = nb.n('ShaderNodeCombineXYZ')
        nb.link(M('FLOOR', M('DIVIDE', u, 1.8)), cell.inputs[0])
        nb.link(nb.n('ShaderNodeAttribute', attribute_name='info').outputs['Fac'], cell.inputs[1])
        wn = nb.n('ShaderNodeTexWhiteNoise', noise_dimensions='2D')
        nb.link(cell.outputs[0], wn.inputs['Vector'])
        inside = nb.ramp(wn.outputs['Value'], [(0.0, (0.02, 0.03, 0.04)), (0.6, (0.035, 0.045, 0.055)), (0.75, (0.3, 0.27, 0.22)), (1.0, (0.45, 0.42, 0.37))])
        col = nb.mix(glass, at.outputs['Color'], inside)
        rough = M('SUBTRACT', 0.8, M('MULTIPLY', glass, 0.72))
        nb.finish(self.haze(nb, nb.principled(**{'Base Color': col, 'Roughness': rough}).outputs[0]))
        return m

    def paint(self):
        """Cars: the object's own colour under clear coat."""
        nb, m = self.material('paint')
        c = nb.n('ShaderNodeObjectInfo').outputs['Color']
        nb.finish(self.haze(nb, nb.principled(**{'Base Color': c, 'Roughness': 0.35, 'Coat Weight': 1.0, 'Coat Roughness': 0.05}).outputs[0]))
        return m

    def water(self):
        nb, m = self.material('water')
        nz = nb.n('ShaderNodeTexNoise', inputs={'Scale': 1.6, 'Detail': 3.0, 'Distortion': 1.2})
        nb.link(nb.n('ShaderNodeNewGeometry').outputs['Position'], nz.inputs['Vector'])
        b = nb.n('ShaderNodeBump', inputs={'Strength': 0.35, 'Distance': 0.08})
        nb.link(nz.outputs[0], b.inputs['Height'])
        col = nb.ramp(nz.outputs[0], [(0.35, self.lin('#1f86ad')), (0.65, self.lin('#63c3d8'))])
        nb.finish(nb.principled(**{'Base Color': col, 'Roughness': 0.04, 'Normal': b.outputs['Normal']}).outputs[0])
        return m

    def land(self):
        """Ground patches: tint from the mesh; info = (crop rows?, grassiness, random)."""
        nb, m = self.material('land')
        at = nb.n('ShaderNodeAttribute', attribute_name='tint').outputs['Color']
        info = nb.n('ShaderNodeSeparateXYZ')
        nb.link(nb.n('ShaderNodeAttribute', attribute_name='info').outputs['Vector'], info.inputs[0])
        pos = nb.n('ShaderNodeNewGeometry').outputs['Position']
        M = nb.math
        a = nb.n('ShaderNodeTexNoise', inputs={'Scale': 0.09, 'Detail': 8.0, 'Roughness': 0.7})
        b = nb.n('ShaderNodeTexNoise', inputs={'Scale': 2.2, 'Detail': 4.0, 'Roughness': 0.7})
        nb.link(pos, a.inputs['Vector'])
        nb.link(pos, b.inputs['Vector'])
        k = M('ADD', 0.45, M('ADD', M('MULTIPLY', a.outputs[0], 0.7), M('MULTIPLY', b.outputs[0], 0.4)))
        sep = nb.n('ShaderNodeSeparateXYZ')
        nb.link(pos, sep.inputs[0])
        row = M('SINE', M('MULTIPLY', sep.outputs[0], 5.2))
        k = M('ADD', k, M('MULTIPLY', M('MULTIPLY', row, info.outputs[0]), 0.16))
        col = self.tone(nb, at, k)
        weeds = M('MULTIPLY', info.outputs[1], nb.ramp(a.outputs[0], [(0.48, (0, 0, 0)), (0.62, (1, 1, 1))]))
        col = nb.mix(weeds, col, (*self.lin('#77834c'), 1))
        # bounced light sees a greyer lawn, so balcony ceilings do not turn green
        seen = nb.n('ShaderNodeLightPath').outputs['Is Diffuse Ray']
        col = nb.mix(M('MULTIPLY', seen, 0.7), col, (0.2, 0.19, 0.17, 1))
        nb.finish(self.haze(nb, nb.principled(**{'Base Color': col, 'Roughness': 1.0}).outputs[0]))
        return m

    # ---------------------------------------------------------------- build

    def box(self, B, x, y, z, w, h, d, c, info=(0, 0, 0), rot=0.0, pitch=0.0):
        B.add(self.P(x, y, z), (w, d, h), self.lin(c) if isinstance(c, str) else c, info, rot, pitch)

    def build(self):
        D, lin = self.D, self.lin
        rnd = random.Random(8)
        part = self.plain('part', None, 0.85, 0.12, 0.8)
        self.ground()

        # ---- buildings
        B = Boxes()
        for b in D['buildings']:
            H = b['h'] / max(1, b['floors'])
            front = 4 if b['front'] > 0 else 2  # which box side carries the shopfront
            self.box(B, b['x'], b['h'] / 2, b['z'], b['w'], b['h'], b['d'], b['tint'], (H, b['rnd'], 1 if b['kind'] == 'shop' else 0, front))
        self.obj('SM_Buildings', B.build('SM_Buildings', self.walls()))

        # ---- trim, parapets, street furniture, the project's own wall and gate
        B = Boxes()
        for p in D['parts']:
            self.box(B, p['x'], p['y'], p['z'], p['w'], p['h'], p['d'], p['c'])
        for b in D['buildings']:
            if b['near'] and b['kind'] != 'shed':
                x, z, w, d, y = b['x'], b['z'], b['w'], b['d'], b['h'] + 0.42
                for s in (-1, 1):
                    self.box(B, x + s * (w / 2 - 0.07), y, z, 0.14, 0.9, d, b['tint'])
                    self.box(B, x, y, z + s * (d / 2 - 0.07), w, 0.9, 0.14, b['tint'])
        self.street(B)
        self.grounds(B)
        self.obj('SM_Details', B.build('SM_Details', part))

        # ---- water tanks
        me = bpy.data.meshes.new('SM_Tank')
        n = 12
        v = [(math.cos(i / n * math.tau) * r, math.sin(i / n * math.tau) * r, z) for z, r in ((0, 1), (.82, 1), (1, .55)) for i in range(n)]
        f = [(i + k * n, (i + 1) % n + k * n, (i + 1) % n + k * n + n, i + k * n + n) for k in range(2) for i in range(n)] + [tuple(range(2 * n, 3 * n))]
        me.from_pydata(v, [], f)
        me.materials.append(self.paint())
        for t in D['tanks']:
            o = self.obj('SM_Tank', me)
            o.location = self.P(t['x'], t['y'], t['z'])
            o.scale = (t['r'], t['r'], t['h'])
            o.color = (*lin(t['c']), 1)

        # ---- towers A and C
        B = Boxes()
        S = Boxes()
        for t in D['towers']:
            r = t['rotation'] + math.pi
            for i, (x, y, z, w, h, d) in enumerate(t['units']):
                self.box(B, x, y, z, w, h, d, '#eee6d8', (rnd.random() * 300, 0, 0), rot=r)
            cx, cz = t['center']['x'], t['center']['z']
            for y in t['slabs']:
                self.box(S, cx, y + 0.13, cz, t['w'] + 1.2, 0.25, t['d'] + 1.6, '#f6f3ee', rot=r)
            self.box(S, cx, t['podium'] / 2, cz, t['w'] + 5, t['podium'], t['d'] + 4, '#d9d0c1', rot=r)
            top = t['slabs'][-1]
            self.box(S, cx, top + 2, cz, 8, 3.6, 6, '#e4ddd0', rot=r)
            self.box(S, cx, top / 2, cz, t['w'] * 0.3, top, t['d'] * 0.9, '#cdc5b8', rot=r)
        self.obj('SM_TowerFlats', B.build('SM_TowerFlats', self.towers_mat()))
        self.obj('SM_TowerSlabs', S.build('SM_TowerSlabs', part))

        # ---- cars
        glass = self.plain('carGlass', '#0c0f12', 0.05)
        dark = self.plain('tyre', '#17181a', 0.8)
        cars = {k: car_mesh('SM_' + k, k, self.mats['paint'], glass, dark) for k in ('car', 'auto', 'bus', 'bike')}
        lot = [dict(x=-98 + i * 3.0, z=54.5 - 3.6, r=math.pi / 2, kind='car', c=c) for i, c in
               enumerate(['#f4f4f2', '#c9ccd0', '#3a3f47', '#7b1f24', '#eceae6', '#22406b', '#b9a98c', '#f4f4f2', '#8a8f96', '#f4f4f2'])]
        for c in D['parked'] + D['traffic'] + lot:
            o = self.obj('SM_Car', cars[c['kind']])
            o.location = self.P(c['x'], 0.1, c['z'])
            o.rotation_euler = (0, 0, c['r'] + math.pi)
            o.color = (*lin('#e0a021' if c['kind'] == 'auto' else '#b3312a' if c['kind'] == 'bus' else c['c']), 1)

        self.trees()
        self.temple(part)
        self.hills()
        for o in bpy.data.collections['COL_Outside'].objects:
            o.visible_volume_scatter = False

    def ground(self):
        D = self.D
        land = self.land()
        G = Boxes()

        def patch(x, z, w, d, y, c, info=(0, 0, 0)):
            self.box(G, x, y - 0.5, z, w, 1.0, d, c, info)

        patch(0, 0, 9000, 9000, -0.06, '#b9a883', (0, 0.6, 0))
        shade = {'field': ['#7d9a45', '#94a552', '#a89a55', '#6c8a3e', '#b59c62'], 'scrub': ['#bda67e', '#c6b188', '#b39d74'],
                 'yard': ['#c0b39c', '#b5a88f', '#cbbfa8'], 'park': ['#7f9a4c'], 'maidan': ['#c7ab7c'], 'paved': ['#b0a797', '#a39b8d']}
        for p in D['patches']:
            c = shade[p['kind']]
            patch(p['x'], p['z'], p['w'], p['d'], 0.0, c[int(p['rnd'] * 0.999 * len(c))],
                  (1 if p['kind'] == 'field' else 0, {'scrub': 1, 'maidan': 0.5, 'park': 0.3, 'yard': 0.25}.get(p['kind'], 0), p['rnd']))
        for i, l in enumerate(D['lanes']):
            patch(l['x'], l['z'], l['w'] - 1.2, l['d'], 0.03 + 0.002 * (i % 9), '#8b867e')
        R = D['ROAD']
        patch(0, R['z'], R['length'], R['half'] * 2 + 7, 0.055, '#b8ae9d')          # footpaths
        patch(0, R['z'], R['length'], R['half'] * 2, 0.08, '#55534f')               # asphalt
        P = D['PLOT']
        px, pz = (P['minX'] + P['maxX']) / 2, (P['minZ'] + P['maxZ']) / 2
        pw, pd = P['maxX'] - P['minX'], P['maxZ'] - P['minZ']
        patch(px, pz, pw, pd, 0.12, '#7f8f55', (0, 0.25, 0))                          # lawn
        drive = '#b3a894'
        patch(px, P['maxZ'] - 7, pw - 12, 6, 0.17, drive)
        patch(px, P['minZ'] + 6.5, pw - 12, 5, 0.17, drive)
        patch(P['minX'] + 6.5, pz, 5, pd - 10, 0.18, drive)
        patch(P['maxX'] - 6.5, pz, 5, pd - 10, 0.18, drive)
        patch(D['GATE_X'], (P['maxZ'] - 7 + R['z'] - R['half']) / 2, 10, R['z'] - R['half'] - P['maxZ'] + 7, 0.19, drive)
        for i in range(64):                                                            # winding garden walk
            x = -97 + i * 2
            a = math.atan(2.2 * 0.11 * math.cos(x * 0.11))
            self.box(G, x, -0.33, 21.5 + 2.2 * math.sin(x * 0.11), 2.2, 1.0, 1.8, '#d4c5aa', rot=math.pi - a)
        patch(-2, 36, 31, 16, 0.2, '#dccfb8')
        patch(-78, 30, 17, 12, 0.18, '#c97f4c')
        self.obj('SM_Ground', G.build('SM_Ground', land))
        W = Boxes()
        self.box(W, -2, -0.22, 36.6, 24, 1.0, 9, '#ffffff')
        self.obj('SM_Pool', W.build('SM_Pool', self.water()))

    def street(self, B):
        D = self.D
        R = D['ROAD']
        z0 = R['z']
        gate = D['GATE_X']
        for s in (-1, 1):                                      # kerbs, edge lines and lane dashes
            self.box(B, 0, 0.1, z0 + s * (R['half'] + 0.1), R['length'], 0.2, 0.25, '#d9d3c6')
            self.box(B, 0, 0.05, z0 + s * (R['half'] - 0.5), R['length'], 0.07, 0.14, '#e9e5da')
            for i in range(-90, 91):
                self.box(B, i * 7, 0.05, z0 + s * 4.7, 2.8, 0.07, 0.14, '#e9e5da')
        for a, b in ((-700, gate - 8), (gate + 8, 700)):       # planted median, black and yellow
            self.box(B, (a + b) / 2, 0.15, z0, b - a, 0.3, 1.3, '#8d7a58')
            n = int((b - a) / 2)
            for i in range(n):
                for s in (-1, 1):
                    self.box(B, a + 1 + i * 2, 0.17, z0 + s * 0.68, 2, 0.34, 0.12, '#1d1d1c' if i % 2 else '#d9a92b')
        for i in range(8):
            self.box(B, gate + 9.5, 0.05, z0 - 8 + i * 2.2, 3, 0.07, 1.0, '#e9e5da')
        for p in D['lamps']:
            self.box(B, p['x'], 4.3, p['z'], 0.16, 8.6, 0.16, '#5d6266')
            self.box(B, p['x'], 8.6, p['z'], 0.1, 0.1, 5.0, '#5d6266')
            for s in (-1, 1):
                self.box(B, p['x'], 8.55, p['z'] + s * 2.5, 0.3, 0.12, 0.8, '#d8dad8')
        for line in D['poles']:
            for p in line:
                self.box(B, p['x'], 4.5, p['z'], 0.24, 9, 0.24, '#8e887c')
                self.box(B, p['x'], 8.4, p['z'], 0.12, 0.12, 2.0, '#6d675c')
            for a, b in zip(line, line[1:]):                   # sagging wires
                for off in (-0.85, 0, 0.85):
                    for i in range(8):
                        t0, t1 = i / 8, (i + 1) / 8
                        y0, y1 = (8.5 - 3.2 * t * (1 - t) for t in (t0, t1))
                        ln = b['x'] - a['x']
                        self.box(B, a['x'] + ln * (t0 + t1) / 2, (y0 + y1) / 2, a['z'] + off, ln / 8, 0.035, 0.035, '#1b1b1b', pitch=-math.atan2(y1 - y0, ln / 8))

    def grounds(self, B):
        P, gate = self.D['PLOT'], self.D['GATE_X']
        wall, pier, cap = '#e4d6bd', '#c79f7c', '#f6f1e6'

        def run(x1, z1, x2, z2):
            ln = math.hypot(x2 - x1, z2 - z1)
            ax = abs(x2 - x1) > abs(z2 - z1)
            cx, cz = (x1 + x2) / 2, (z1 + z2) / 2
            self.box(B, cx, 1, cz, ln if ax else 0.25, 2, 0.25 if ax else ln, wall)
            self.box(B, cx, 2.05, cz, ln if ax else 0.4, 0.12, 0.4 if ax else ln, cap)
            n = round(ln / 6)
            for i in range(n + 1):
                x, z = x1 + (x2 - x1) * i / n, z1 + (z2 - z1) * i / n
                self.box(B, x, 1.2, z, 0.5, 2.4, 0.5, pier)
                self.box(B, x, 2.46, z, 0.62, 0.12, 0.62, cap)

        run(P['minX'], P['minZ'], P['maxX'], P['minZ'])
        run(P['minX'], P['minZ'], P['minX'], P['maxZ'])
        run(P['maxX'], P['minZ'], P['maxX'], P['maxZ'])
        run(P['minX'], P['maxZ'], gate - 7, P['maxZ'])
        run(gate + 7, P['maxZ'], P['maxX'], P['maxZ'])
        z = P['maxZ']
        for s in (-1, 1):
            self.box(B, gate + s * 7.6, 2.9, z, 1.6, 5.8, 1.6, pier)
        self.box(B, gate, 5.9, z, 18, 0.7, 2.6, cap)
        self.box(B, gate, 1.3, z - 1.5, 1.7, 2.6, 2.2, wall)
        self.box(B, gate, 2.7, z - 1.5, 2.3, 0.14, 2.8, cap)
        # pool: coping, loungers, umbrellas
        for s in (-1, 1):
            self.box(B, -2, 0.27, 36.6 + s * 4.7, 24.8, 0.14, 0.4, '#f2eee5')
            self.box(B, -2 + s * 12.2, 0.27, 36.6, 0.4, 0.14, 9.0, '#f2eee5')
        for i in range(8):
            x = -13 + i * 3.1
            self.box(B, x, 0.5, 29.9, 0.7, 0.12, 1.9, '#f6f3ec')
            self.box(B, x, 0.72, 29.15, 0.7, 0.5, 0.1, '#f6f3ec')
            if i % 2:
                c = '#e9e2d2' if i % 4 == 1 else '#c96f4a'
                self.box(B, x - 1.55, 1.35, 29.8, 0.07, 2.5, 0.07, '#8a8f94')
                self.box(B, x - 1.55, 2.55, 29.8, 2.5, 0.08, 2.5, c)
                self.box(B, x - 1.55, 2.68, 29.8, 1.5, 0.2, 1.5, c)
        # play area
        px, pz = -78, 30
        for a in (-1, 1):
            for b in (-1, 1):
                self.box(B, px - 4 + a * 0.8, 1.5, pz + b * 0.8, 0.14, 3, 0.14, '#3a6ea5')
                self.box(B, px + 3.5 + a * 2.1, 1.2, pz - 2 + b * 0.7, 0.1, 2.5, 0.1, '#d0473a')
            self.box(B, px + 3.5 + a, 0.6, pz - 2, 0.6, 0.06, 0.3, '#2b2b2b')
        self.box(B, px - 4, 1.6, pz, 1.8, 0.12, 1.8, '#e6b32e')
        self.box(B, px - 4, 3.1, pz, 2.2, 0.14, 2.2, '#d0473a')
        self.box(B, px - 1.9, 0.95, pz, 3, 0.1, 0.9, '#3f9c5b', pitch=0.5)
        self.box(B, px + 3.5, 2.4, pz - 2, 4.4, 0.12, 0.12, '#d0473a')
        self.box(B, px + 3.5, 0.6, pz + 2.6, 3.2, 0.1, 0.35, '#e6b32e', pitch=0.16)

    def trees(self):
        lin = self.lin
        nb, bark = self.material('bark')
        plants.bark_material(nb, lin, '#4d3d2c', '#7d6a52')
        leaf = {}
        for k, dark, light in (('neem', '#3c5a26', '#7f9a45'), ('ashoka', '#23451f', '#5b7d37'), ('palm', '#47662c', '#8ba24f'), ('shrub', '#456328', '#8fa64c')):
            nb, leaf[k] = self.material('leaf_' + k)
            plants.leaf_material(nb, lin, 'blade' if k == 'palm' else 'spray', dark, light, 0.55, hazed=self.haze)
        mesh = {
            'neem': [plants.street_tree(bark, leaf['neem'], s) for s in (2, 9, 23)],
            'ashoka': [plants.street_tree(bark, leaf['ashoka'], 4, 'ashoka')],
            'palm': [plants.street_tree(bark, leaf['palm'], 5, 'palm')],
            'shrub': [plants.street_tree(bark, leaf['shrub'], 6, 'shrub')],
        }
        for t in self.D['trees']:
            m = mesh[t['kind']]
            o = self.obj('SM_Tree', m[int(t['rnd'] * 7) % len(m)])
            o.location = self.P(t['x'], 0.05, t['z'])
            o.rotation_euler = (0, 0, t['rnd'] * 37)
            k = t['s'] * (0.94 + 0.12 * ((t['rnd'] * 13) % 1))
            o.scale = (k, k, t['s'])

    def temple(self, part):
        T, W = self.D['TEMPLE'], self.D['WATER_TOWER']
        B = Boxes()
        c = '#f3ead8'
        for (x, y, z), (w, h, d) in [((0, .6, 0), (16, 1.2, 24)), ((0, 1.5, 0), (14, .6, 22)), ((0, 4, -5), (7.4, 4.6, 7.4)), ((0, 6.4, 4), (9.4, .5, 9.4)), ((0, .3, 13.5), (6, .6, 3))]:
            self.box(B, T['x'] + x, y, T['z'] + z, w, h, d, c)
        for x in (-4, 0, 4):
            for z in (0, 4, 8):
                if x or z != 4:
                    self.box(B, T['x'] + x, 4, T['z'] + z, .55, 4.6, .55, c)
        for i in range(22):  # curved spire, built up in courses
            t = i / 22
            r = 3.1 * (1 - t) ** 0.62 + 0.35 + (i % 2) * 0.12
            self.box(B, T['x'], 6.3 + t * 11, T['z'] - 5, r * 1.8, 0.52, r * 1.8, c)
            self.box(B, T['x'], 6.3 + t * 11, T['z'] - 5, r * 1.8, 0.52, r * 1.8, c, rot=math.pi / 4)
        self.box(B, T['x'], 19, T['z'] - 5, .08, 3.4, .08, '#6d675c')
        self.box(B, T['x'] + .95, 20, T['z'] - 5, 1.8, 1.1, .03, '#e0701f')
        for i in range(8):
            a = i / 8 * math.tau
            self.box(B, W['x'] + math.cos(a) * 4, 9, W['z'] + math.sin(a) * 4, .55, 18, .55, '#d8d0c0')
            for y in (6, 12):
                self.box(B, W['x'] + math.cos(a + .39) * 3.8, y, W['z'] + math.sin(a + .39) * 3.8, 3.1, .4, .4, '#d8d0c0', rot=math.pi - (a + .39) + math.pi / 2)
        for i in range(6):  # round bowl from turned slabs
            for y, r in ((18.5, 5.0), (19.8, 5.6), (21.2, 6.1), (22.6, 6.3), (23.3, 4.2)):
                self.box(B, W['x'], y, W['z'], r * 2, 1.4, r * 0.54, '#e6dfd0', rot=i * math.pi / 6)
        self.obj('SM_Landmarks', B.build('SM_Landmarks', part))

    def hills(self):
        v, f = [], []
        n = 360
        rings = (1150, 1330, 1500, 1700, 2000)
        for i in range(n):
            a = i / n * math.tau
            ridge = max(0, .35 + .5 * math.sin(a * 3 + 1.1) + .28 * math.sin(a * 7.3) + .16 * math.sin(a * 17.1) + .08 * math.sin(a * 41))
            side = .45 + .55 * max(0, math.cos(a + .9))
            for j, R in enumerate(rings):
                wob = 1 + .1 * math.sin(a * 29 + j * 2.1) + .06 * math.sin(a * 61 + j)
                v.append(self.P(math.cos(a) * R, (0, .55, 1, .8, 0)[j] * ridge * side * 120 * wob - 1, math.sin(a) * R))
        m = len(rings)
        for i in range(n):
            for j in range(m - 1):
                k, q = i * m + j, ((i + 1) % n) * m + j
                f.append((k, k + 1, q + 1, q))
        me = bpy.data.meshes.new('SM_Hills')
        me.from_pydata(v, [], f)
        me.materials.append(self.plain('hill', '#9a8c6c', 1.0, 0.3, 0.02))
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        self.obj('SM_Hills', me)
