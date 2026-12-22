"""Nageur AQUA : scan Lee Perry-Smith (CC BY 3.0) -> maillage optimisé + textures cuites. Écrit .cache/swimmer.blend"""
import os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from lib.common import *
from lib.skin import graded_albedo

SIZE = 2048
t0 = time.time()
sc = reset()
low = load_scan("nageur")
# Visage légèrement affiné (joues, mâchoire, dessous du menton) : silhouette de nageur, et personne réelle non identifiable
P = verts(low)
sm = lambda x: np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))
k = sm((0.012 - P[:, 1]) / 0.055) * (1 - sm((-0.100 - P[:, 1]) / 0.045)) * sm((P[:, 2] + 0.075) / 0.06)
P[:, 0] *= 1 - 0.085 * k
g = np.exp(-(((P[:, 1] + 0.112) / 0.020) ** 2 + ((P[:, 2] - 0.055) / 0.026) ** 2 + (P[:, 0] / 0.05) ** 2))
P[:, 1] += 0.0065 * g; P[:, 2] -= 0.0045 * g
chin = np.exp(-(((P[:, 1] + 0.092) / 0.013) ** 2 + ((P[:, 2] - 0.100) / 0.02) ** 2 + (P[:, 0] / 0.022) ** 2))
P[:, 2] += 0.0025 * chin
set_verts(low, P)
s = low.modifiers.new("s", "SUBSURF"); s.levels = 1; s.uv_smooth = "PRESERVE_BOUNDARIES"
apply_modifiers(low); low.data.shade_smooth()

high = low.copy(); high.data = low.data.copy(); high.name = "high"; sc.collection.objects.link(high)
s = high.modifiers.new("s", "SUBSURF"); s.levels = 3; s.uv_smooth = "PRESERVE_BOUNDARIES"
apply_modifiers(high)
tex = bpy.data.textures.new("disp", "IMAGE"); tex.image = bpy.data.images.load(os.path.join(SRC, "displacement-4096.jpg"))
tex.image.colorspace_settings.name = "Non-Color"
d = high.modifiers.new("d", "DISPLACE"); d.texture = tex; d.texture_coords = "UV"; d.mid_level = 0.5
d.strength = float(os.environ.get("DISP", 0.0022))
# Le crâne et la nuque portent des coutures de numérisation dans la carte de relief : détail limité au visage, au cou et au buste avant
P = verts(high)
face = np.clip((P[:, 2] + 0.005) / 0.03, 0, 1) * np.clip((0.082 - P[:, 1]) / 0.02, 0, 1)
g = high.vertex_groups.new(name="detail")
for w in range(1, 21):
    idx = np.nonzero(np.round(face * 20).astype(int) == w)[0]
    if len(idx): g.add(idx.tolist(), w / 20, "REPLACE")
d.vertex_group = "detail"
apply_modifiers(high); high.data.shade_smooth()
print("low", len(low.data.vertices), "high", len(high.data.vertices), round(time.time() - t0, 1), "s")

m = principled("skin", rough=0.45); low.data.materials.clear(); low.data.materials.append(m)
hm = principled("h"); high.data.materials.clear(); high.data.materials.append(hm)
nt = m.node_tree
img = bpy.data.images.new("skin-normal", SIZE, SIZE, float_buffer=False); img.colorspace_settings.name = "Non-Color"
n = nt.nodes.new("ShaderNodeTexImage"); n.image = img; nt.nodes.active = n
sc.render.engine = "CYCLES"; sc.cycles.samples = 1; sc.cycles.use_denoising = False
bpy.ops.object.select_all(action="DESELECT"); high.select_set(True); low.select_set(True); bpy.context.view_layer.objects.active = low
bpy.ops.object.bake(type="NORMAL", use_selected_to_active=True, cage_extrusion=0.004, max_ray_distance=0.01, margin=16, normal_space="TANGENT")
img.filepath_raw = os.path.join(CACHE, "skin-normal.png"); img.file_format = "PNG"; img.save()
bpy.data.objects.remove(high)
nt.nodes.remove(n)

# occlusion ambiante du scan (creux du nez, oreilles, cou)
ao = bpy.data.images.new("skin-ao", 1024, 1024); ao.colorspace_settings.name = "Non-Color"
n = nt.nodes.new("ShaderNodeTexImage"); n.image = ao; nt.nodes.active = n
world((1, 1, 1), 1); sc.world.light_settings.distance = 0.06
sc.cycles.samples = 48
bpy.ops.object.bake(type="AO", margin=16)
ao.filepath_raw = os.path.join(CACHE, "skin-ao.png"); ao.file_format = "PNG"; ao.save()
nt.nodes.remove(n)
graded_albedo()
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(CACHE, "swimmer.blend"))
print("ok", round(time.time() - t0, 1), "s")
