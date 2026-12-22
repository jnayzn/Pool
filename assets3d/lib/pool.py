"""Bassin extérieur : eau réfractive, carrelage, caustiques, lignes d'eau, plage blanche, ciel physique."""
import math
import bpy
import numpy as np
from .common import B, hex_lin, principled, bsdf


def plane(name, x0, x1, z0, z1, y, mat, sub=0):
    me = bpy.data.meshes.new(name)
    me.from_pydata([B((x0, y, z0)), B((x1, y, z0)), B((x1, y, z1)), B((x0, y, z1))], [], [(3, 2, 1, 0)])
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); me.materials.append(mat); me.update()
    if me.polygons[0].normal.z < 0: me.flip_normals()
    return o


def box(name, c, s, mat, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=B(c)); o = bpy.context.object
    o.name = name; o.scale = (s[0], s[2], s[1]); bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        m = o.modifiers.new("b", "BEVEL"); m.width = bevel; m.segments = 4
    o.data.materials.append(mat)
    return o


def water_material(scale=1.0, height=0.035, tint=(0.80, 0.97, 0.99)):
    m = bpy.data.materials.new("water"); m.use_nodes = True; nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    gl = nt.nodes.new("ShaderNodeBsdfGlass"); gl.inputs["IOR"].default_value = 1.33; gl.inputs["Roughness"].default_value = 0.0; gl.inputs["Color"].default_value = (*tint, 1)
    tr = nt.nodes.new("ShaderNodeBsdfTransparent"); tr.inputs[0].default_value = (*tint, 1)
    lp = nt.nodes.new("ShaderNodeLightPath"); mx = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(lp.outputs["Is Shadow Ray"], mx.inputs[0]); nt.links.new(gl.outputs[0], mx.inputs[1]); nt.links.new(tr.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], out.inputs["Surface"])
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    prev = None
    for sc, d in ((2.1, 1.0), (5.5, 0.32), (14, 0.09)):
        no = nt.nodes.new("ShaderNodeTexNoise"); no.inputs["Scale"].default_value = sc * scale; no.inputs["Detail"].default_value = 2; no.inputs["Distortion"].default_value = 0.6
        nt.links.new(geo.outputs["Position"], no.inputs["Vector"])
        bu = nt.nodes.new("ShaderNodeBump"); bu.inputs["Strength"].default_value = 1; bu.inputs["Distance"].default_value = height * d / scale
        nt.links.new(no.outputs[0], bu.inputs["Height"])
        if prev: nt.links.new(prev, bu.inputs["Normal"])
        prev = bu.outputs[0]
    nt.links.new(prev, gl.inputs["Normal"])
    return m


def floor_material(color="#7fe3ea", tile=0.25, caustic=1.6, scale=1.0, grout=0.035):
    """Carrelage + réseau de caustiques (voronoï déformé), émission légère pour garder un bassin lumineux."""
    m = principled("floor", color, 0.4); nt = m.node_tree; b = bsdf(m)
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    br = nt.nodes.new("ShaderNodeTexBrick"); br.offset = 0; br.inputs["Scale"].default_value = 1
    br.inputs["Brick Width"].default_value = tile; br.inputs["Row Height"].default_value = tile; br.inputs["Mortar Size"].default_value = tile * grout
    br.inputs["Mortar Smooth"].default_value = 0.4
    c = hex_lin(color)
    br.inputs["Color1"].default_value = c; br.inputs["Color2"].default_value = tuple(x * 0.93 for x in c[:3]) + (1,)
    br.inputs["Mortar"].default_value = tuple(x * 0.62 for x in c[:3]) + (1,)
    nt.links.new(geo.outputs["Position"], br.inputs["Vector"])
    nt.links.new(br.outputs[0], b.inputs["Base Color"])
    tot = None
    for sc, w in ((1.7, 1.0), (3.3, 0.55)):
        no = nt.nodes.new("ShaderNodeTexNoise"); no.inputs["Scale"].default_value = 1.6 * scale; no.inputs["Detail"].default_value = 2
        nt.links.new(geo.outputs["Position"], no.inputs["Vector"])
        mixv = nt.nodes.new("ShaderNodeVectorMath"); mixv.operation = "MULTIPLY_ADD"; mixv.inputs[1].default_value = (0.75 / scale,) * 3
        nt.links.new(no.outputs["Color"] if "Color" in no.outputs else no.outputs[1], mixv.inputs[0]); nt.links.new(geo.outputs["Position"], mixv.inputs[2])
        v = nt.nodes.new("ShaderNodeTexVoronoi"); v.feature = "SMOOTH_F1"; v.inputs["Scale"].default_value = sc * scale; v.inputs["Smoothness"].default_value = 0.12
        nt.links.new(mixv.outputs[0], v.inputs["Vector"])
        p = nt.nodes.new("ShaderNodeMath"); p.operation = "POWER"; p.inputs[1].default_value = 4.5
        nt.links.new(v.outputs["Distance"], p.inputs[0])
        k = nt.nodes.new("ShaderNodeMath"); k.operation = "MULTIPLY"; k.inputs[1].default_value = w * caustic * 3
        nt.links.new(p.outputs[0], k.inputs[0])
        if tot is None: tot = k.outputs[0]
        else:
            a = nt.nodes.new("ShaderNodeMath"); a.operation = "ADD"; nt.links.new(tot, a.inputs[0]); nt.links.new(k.outputs[0], a.inputs[1]); tot = a.outputs[0]
    b.inputs["Emission Color"].default_value = (0.75, 1.0, 0.95, 1)
    a = nt.nodes.new("ShaderNodeMath"); a.operation = "ADD"; a.inputs[1].default_value = 0.0
    nt.links.new(tot, a.inputs[0]); nt.links.new(a.outputs[0], b.inputs["Emission Strength"])
    return m


def sky(elev=38, rot=-35, strength=0.22):
    w = bpy.data.worlds.new("sky"); w.use_nodes = True; nt = w.node_tree
    bg = next(n for n in nt.nodes if n.type == "BACKGROUND"); s = nt.nodes.new("ShaderNodeTexSky")
    for t in ("MULTIPLE_SCATTERING", "NISHITA", "SINGLE_SCATTERING"):
        try: s.sky_type = t; break
        except TypeError: continue
    s.sun_elevation = math.radians(elev); s.sun_rotation = math.radians(rot); s.sun_intensity = 0.25
    nt.links.new(s.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = strength
    bpy.context.scene.world = w
    return w


def lane(z, x0, x1, y, step=0.12, r=0.045, colors=("#ffffff", "#00B8C4", "#ffffff", "#071B41")):
    ms = [principled(f"l{i}", c, 0.35) for i, c in enumerate(colors)]
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=1); base = bpy.context.object
    base.scale = (step * 0.46, r, r); bpy.ops.object.transform_apply(scale=True); base.data.shade_smooth()
    meshes = []
    for m in ms:
        d = base.data.copy(); d.materials.clear(); d.materials.append(m); meshes.append(d)
    bpy.data.objects.remove(base)
    for i, x in enumerate(np.arange(x0, x1, step)):
        o = bpy.data.objects.new("bouee", meshes[(i // 8) % len(meshes)]); o.location = B((x, y + r * 0.25, z)); bpy.context.scene.collection.objects.link(o)


def bassin(YW=-0.195, eau=True, fond=("#12b4c9", 0.42)):
    """Décor complet du bassin extérieur, niveau d'eau YW."""
    white = principled("deck", "#f3f7f8", 0.6); wall = principled("wall", "#eaf3f6", 0.7); glass = principled("vitre", "#5fa9c4", 0.08, 0.6)
    green = principled("haie", "#3f7d62", 0.8); navy = principled("navy", "#0b2a5a", 0.5); turq = principled("turq", "#00B8C4", 0.5)
    fl = floor_material(fond[0], 0.3, fond[1], 1.7)
    plane("sol", -7, 7, -11, 9, YW - 1.6, fl)
    for c, s in (((0, YW - .8, -11.05), (14, 1.6, .1)), ((0, YW - .8, 9.05), (14, 1.6, .1)), ((-7.05, YW - .8, -1), (.1, 1.6, 20)), ((7.05, YW - .8, -1), (.1, 1.6, 20))):
        box("paroi", c, s, fl)
    if eau:
        plane("eau", -7, 7, -11, 9, YW, water_material(1.0, 0.05))
    for c, s in (((0, YW + .06, -14.1), (40, .3, 6)), ((0, YW + .06, 12.1), (40, .3, 6)), ((-13.1, YW + .06, -1), (12, .3, 26)), ((13.1, YW + .06, -1), (12, .3, 26))):
        box("plage", c, s, white, 0.04)
    for z in (-8.5, -6, -3.5, 3.2, 5.8): lane(z, -7, 7, YW)
    # bâtiment et gradins flous
    box("mur", (0, 1.6, -19), (44, 3.8, .6), wall); box("vitres", (0, 1.5, -18.6), (30, 2.0, .2), glass)
    for x in range(-15, 16, 3): box("montant", (x, 1.5, -18.5), (.18, 2.1, .3), wall)
    box("toit", (0, 3.7, -17.6), (46, .35, 4), white)
    box("bandeau", (0, 3.05, -18.4), (30, .45, .3), navy)
    for k in range(4): box("gradin", (20 + k * 1.1, .2 + k * .45, 0), (1.1, .5, 30), [white, turq, white, turq][k])
    for k in range(4): box("gradin", (-20 - k * 1.1, .2 + k * .45, 0), (1.1, .5, 30), [white, navy, white, navy][k])
    box("haie", (0, 1.0, 18), (50, 2.4, 1.5), green); box("haie2", (28, 1.8, 0), (1.5, 4.0, 50), green); box("haie3", (-28, 1.8, 0), (1.5, 4.0, 50), green)
    for i in range(5): box("plot", (-5.6 + i * 2.8, YW + .5, -11.8), (.6, .6, .6), white, .03)
    sky(42, 150, 0.16)
