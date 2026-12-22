"""Cuit les matières Cycles (pores + gouttes, rugosité) en textures et exporte les GLB finaux (avant optimisation)."""
import os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
from PIL import Image as PImage
from lib.common import *
from lib.materials import cap_set
from lib.skin import skin_material

t0 = time.time()
RAW = os.path.join(CACHE, "raw")
bpy.ops.wm.open_mainfile(filepath=os.path.join(CACHE, "equipment.blend"))
sc = bpy.context.scene
sc.render.engine = "CYCLES"; sc.cycles.samples = 4; sc.cycles.use_denoising = False


def bake(o, m, kind, size, name):
    p = os.path.join(CACHE, name + ".png")
    if os.environ.get("SANS_CUISSON") and os.path.exists(p):
        return p
    nt = m.node_tree
    im = bpy.data.images.new(name, size, size); im.colorspace_settings.name = "Non-Color"
    n = nt.nodes.new("ShaderNodeTexImage"); n.image = im; nt.nodes.active = n
    bpy.ops.object.select_all(action="DESELECT"); o.hide_set(False); o.hide_render = False; o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.bake(type=kind, margin=8)
    im.filepath_raw = p; im.file_format = "PNG"; im.save()
    nt.nodes.remove(n)
    return p


def web_material(name, normal=None, rough=None, albedo=None, ao=None):
    m = principled(name, "#ffffff", 0.4)
    nt = m.node_tree; b = bsdf(m)
    def img(path, data):
        n = nt.nodes.new("ShaderNodeTexImage"); n.image = bpy.data.images.load(path)
        if data: n.image.colorspace_settings.name = "Non-Color"
        return n
    if albedo: nt.links.new(img(albedo, False).outputs[0], b.inputs["Base Color"])
    if normal:
        nm = nt.nodes.new("ShaderNodeNormalMap"); nt.links.new(img(normal, True).outputs[0], nm.inputs["Color"]); nt.links.new(nm.outputs[0], b.inputs["Normal"])
    if rough:
        s = nt.nodes.new("ShaderNodeSeparateColor"); nt.links.new(img(rough, True).outputs[0], s.inputs[0]); nt.links.new(s.outputs[1], b.inputs["Roughness"])
    return m


# --- nageur
sw = bpy.data.objects["nageur"]
if "nageur" in sys.argv or len(sys.argv) < 2:
    sk = skin_material(); sw.data.materials.clear(); sw.data.materials.append(sk)
    n = bake(sw, sk, "NORMAL", 2048, "web-skin-normal"); r = bake(sw, sk, "ROUGHNESS", 1024, "web-skin-rough")
    # rugosité (G) + occlusion (R) dans une seule image
    R = np.asarray(PImage.open(r).convert("L").resize((1024, 1024))); A = np.asarray(PImage.open(os.path.join(CACHE, "skin-ao.png")).convert("L").resize((1024, 1024)))
    PImage.fromarray(np.stack([A, R, np.zeros_like(R)], 2)).save(r)
    m = web_material("skin", n, r, os.path.join(CACHE, "skin-albedo.png"))
    sw.data.materials.clear(); sw.data.materials.append(m)
    sw.data.shape_keys.key_blocks["sous-bonnet"].value = 0
    export_glb(os.path.join(RAW, "swimmer.glb"), [sw], export_image_format="AUTO", export_morph=True, export_morph_normal=True)
    print("nageur", round(time.time() - t0, 1))

# --- bonnets
if "bonnets" in sys.argv or len(sys.argv) < 2:
    for k in ("hydro", "dome", "lycra"):
        o = bpy.data.objects[f"cap-{k}"]
        ms = cap_set(k, "#ffffff")
        tmp = o.copy(); tmp.data = o.data.copy(); sc.collection.objects.link(tmp)
        li = [i for i, s in enumerate(tmp.material_slots) if s.material.name.startswith("logo")][0]
        bm = bmesh.new(); bm.from_mesh(tmp.data); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index == li], context="FACES"); bm.to_mesh(tmp.data); bm.free()
        si = 1 - li
        tmp.material_slots[si].material = ms["shell"]; tmp.material_slots[li].material = ms["shell"]
        n = bake(tmp, ms["shell"], "NORMAL", 2048, f"web-{k}-normal")
        r = bake(tmp, ms["shell"], "ROUGHNESS", 1024, f"web-{k}-rough") if k != "lycra" else None
        bpy.data.objects.remove(tmp)
        w = web_material("shell", n, r)
        for s in o.material_slots:
            if s.material.name.startswith(("shell", "old")):
                s.material.name = "old"; w.name = "shell"; s.material = w
        export_glb(os.path.join(RAW, f"cap-{k}.glb"), [o], export_image_format="AUTO")
        w.name = "used"
        print("bonnet", k, round(time.time() - t0, 1))
