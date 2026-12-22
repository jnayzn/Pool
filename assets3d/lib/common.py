"""Outils communs de l'atelier 3D AQUA (Blender en module Python `bpy`).

Repère AQUA : mètres, +Y vers le haut, +Z vers l'avant du visage, origine au centre du crâne.
Toute la géométrie est construite directement dans ce repère ; `stage()` la redresse pour le rendu Blender (+Z haut).
"""
import math
import os

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(HERE, "sources", "lee-perry-smith")
CACHE = os.path.join(HERE, ".cache")
os.makedirs(CACHE, exist_ok=True)

# Scan d'origine -> repère AQUA (écart pupillaire 63 mm, milieu des yeux en x = 0)
SCAN_SCALE = 0.0512
SCAN_ORIGIN = np.array([-0.065, 1.486, 0.10])
EYES = np.array([0.0, 0.012, 0.097])


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene


def load_scan(name="head"):
    """Scan importé dans le repère AQUA (sommets soudés, UV conservées)."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, "LeePerrySmith.glb"), merge_vertices=True)
    new = [o for o in bpy.data.objects if o not in before]
    o = next(x for x in new if x.type == "MESH")
    for x in new:
        if x is not o:
            bpy.data.objects.remove(x)
    o.parent = None
    o.matrix_world = Matrix.Identity(4)
    me = o.data
    co = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    # l'import glTF convertit en +Z haut : retour en +Y haut
    p = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1)
    p = (p - SCAN_ORIGIN) * SCAN_SCALE
    me.vertices.foreach_set("co", p.astype(np.float32).ravel())
    if me.has_custom_normals:
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.tris_convert_to_quads(uvs=True, seam=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    me.shade_smooth()
    me.update()
    o.name = me.name = name
    return o


def verts(o):
    a = np.empty(len(o.data.vertices) * 3, np.float32)
    o.data.vertices.foreach_get("co", a)
    return a.reshape(-1, 3).astype(np.float64)


def set_verts(o, p):
    o.data.vertices.foreach_set("co", np.asarray(p, np.float32).ravel())
    o.data.update()


def tris(o):
    o.data.calc_loop_triangles()
    a = np.empty(len(o.data.loop_triangles) * 3, np.int32)
    o.data.loop_triangles.foreach_get("vertices", a)
    return a.reshape(-1, 3)


def bvh(o):
    return BVHTree.FromPolygons([tuple(v) for v in verts(o)], [tuple(t) for t in tris(o)])


def apply_modifiers(o):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    o.modifiers.clear()
    o.data = me
    return o


def mesh(name, P, F, mat=None, uv=None, smooth=True):
    """P (n,3) ; F liste de faces ; uv (n,2) par sommet."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, p)) for p in P], [], [tuple(map(int, f)) for f in F])
    if uv is None:
        uv = np.zeros((len(P), 2))          # toutes les pièces portent des UV : nécessaire à la fusion
    if uv is not None:
        lay = me.uv_layers.new(name="UVMap")
        idx = np.empty(len(me.loops), np.int32)
        me.loops.foreach_get("vertex_index", idx)
        lay.data.foreach_set("uv", np.asarray(uv, np.float32)[idx].ravel())
    if smooth:
        me.shade_smooth()
    me.validate()
    me.update()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    if mat:
        me.materials.append(mat)
    return o


def grid_faces(nu, nv, wrap_u=False, wrap_v=False, flip=False):
    """Quadrillage nu × nv (indices i*nv + j)."""
    F = []
    for i in range(nu if wrap_u else nu - 1):
        for j in range(nv if wrap_v else nv - 1):
            a, b = i * nv + j, ((i + 1) % nu) * nv + j
            c, d = ((i + 1) % nu) * nv + (j + 1) % nv, i * nv + (j + 1) % nv
            F.append((a, d, c, b) if flip else (a, b, c, d))
    return F


def hex_lin(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1.0,)


def principled(name, color="#ffffff", rough=0.5, metal=0.0, **kw):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = hex_lin(color)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    for k, v in kw.items():
        b.inputs[k.replace("_", " ")].default_value = v
    return m


def bsdf(m):
    return next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def stage():
    """Parent qui redresse le repère AQUA (+Y haut) vers Blender (+Z haut)."""
    e = bpy.data.objects.get("stage") or bpy.data.objects.new("stage", None)
    if e.name not in bpy.context.scene.collection.objects:
        bpy.context.scene.collection.objects.link(e)
    e.rotation_euler = (math.pi / 2, 0, 0)
    return e


def B(p):
    """Point AQUA -> point Blender."""
    return Vector((p[0], -p[2], p[1]))


def look(obj, target):
    obj.rotation_euler = (B(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


def camera(pos, target, lens=85, fstop=None, focus=None):
    c = bpy.data.cameras.new("cam")
    c.lens = lens
    o = bpy.data.objects.new("cam", c)
    o.location = B(pos)
    look(o, target)
    if fstop:
        c.dof.use_dof = True
        c.dof.aperture_fstop = fstop
        c.dof.focus_distance = (B(focus if focus is not None else target) - o.location).length
    bpy.context.scene.collection.objects.link(o)
    bpy.context.scene.camera = o
    c.clip_start = 0.01
    return o


def area(pos, target, size, energy, color=(1, 1, 1), size_y=None):
    l = bpy.data.lights.new("area", "AREA")
    l.energy, l.color, l.size = energy, color, size
    if size_y:
        l.shape, l.size_y = "RECTANGLE", size_y
    o = bpy.data.objects.new("area", l)
    o.location = B(pos)
    look(o, target)
    bpy.context.scene.collection.objects.link(o)
    return o


def world(color=(1, 1, 1), strength=1.0):
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs[0].default_value = (*color, 1)
    bg.inputs[1].default_value = strength
    bpy.context.scene.world = w
    return w


def cycles(samples=64, w=800, h=800, transparent=False, look_="AgX - Medium High Contrast"):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.denoiser = "OPENIMAGEDENOISE"
    sc.cycles.use_adaptive_sampling = True
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.film_transparent = transparent
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    sc.view_settings.view_transform = "AgX"
    try:
        sc.view_settings.look = look_
    except TypeError:
        pass
    return sc


def render(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def export_glb(path, objects, **kw):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.hide_set(False)
        o.select_set(True)
    args = dict(filepath=path, export_format="GLB", use_selection=True, export_yup=False, export_apply=False,
                export_texcoords=True, export_normals=True, export_animations=False, export_cameras=False, export_lights=False)
    args.update(kw)
    bpy.ops.export_scene.gltf(**args)
