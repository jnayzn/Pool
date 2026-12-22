"""Construit bonnets, lunettes et sangles sur le nageur ; écrit .cache/equipment.blend et les GLB bruts (.cache/raw)."""
import os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from scipy.ndimage import map_coordinates
from lib import caps, goggles
from lib.common import *

t0 = time.time()
RAW = os.path.join(CACHE, "raw"); os.makedirs(RAW, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=os.path.join(CACHE, "swimmer.blend"))
sw = bpy.data.objects["nageur"]
head = bvh(sw)
P0 = verts(sw)
KINDS = ["hydro", "dome", "lycra"]
M = {n: principled(n, c, r, me) for n, c, r, me in (("shell", "#ffffff", .32, 0), ("frame", "#ffffff", .28, 0), ("gasket", "#15191e", .5, 0), ("lens", "#0a1c33", .04, .85),
                                                   ("strap", "#ffffff", .42, 0), ("clip", "#071B41", .35, 0), ("logo", "#ffffff", .5, 0))}
lt = M["logo"].node_tree.nodes.new("ShaderNodeTexImage"); lt.image = bpy.data.images.load(os.path.join(HERE, "sources", "logo-aqua.png"))
M["logo"].node_tree.links.new(lt.outputs["Color"], bsdf(M["logo"]).inputs["Base Color"]); M["logo"].node_tree.links.new(lt.outputs["Alpha"], bsdf(M["logo"]).inputs["Alpha"])


def join(obs, name, offset=None):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1: bpy.ops.object.join()
    o = bpy.context.object; o.name = o.data.name = name
    if offset is not None: set_verts(o, verts(o) - offset)
    o.data.shade_smooth()
    return o


r = np.linalg.norm(P0, axis=1); d = P0 / r[:, None]
ps = np.arctan2(d @ caps.RT, d @ caps.FW) % (2 * np.pi); th = np.arccos(d @ caps.AX)
limit = np.full(len(P0), 9.0)
cap_obj, cap_tree = {}, {}
for k in KINDS:
    o, f = caps.shell_mesh(k, head, M)
    sn = th / caps.edge_theta(k, head)(ps)
    R = map_coordinates(f["inner"], [ps / (2 * np.pi) * caps.NPSI, np.clip((sn - .004) / .996, 0, 1) * (caps.NS - 1)], order=1, mode="grid-wrap")
    cov = np.clip((1.01 - sn) / 0.02, 0, 1)
    limit = np.where((sn < 1.01) & (r < .15), np.minimum(limit, (R - .0008) * cov + r * (1 - cov)), limit)
    cap_obj[k] = o; cap_tree[k] = bvh(o)
    print("bonnet", k, round(time.time() - t0, 1))

# Forme « sous-bonnet » : oreilles et peau comprimées sous le bonnet (cible de morphing glTF)
sw.shape_key_add(name="Basis"); key = sw.shape_key_add(name="sous-bonnet")
Pm = d * np.minimum(r, limit)[:, None]
key.data.foreach_set("co", Pm.astype(np.float32).ravel())
pressed = BVHTree.FromPolygons([tuple(v) for v in Pm], [tuple(t) for t in tris(sw)])

for k in KINDS:
    logos = [caps.patch(cap_tree[k], (sx * .74, .50, .40), (0, 1, 0), .056, .0187, .00025, M["logo"], "logo") for sx in (1, -1)]
    cap_obj[k] = join([cap_obj[k]] + logos, f"cap-{k}")

straps = {"none": [head], **{f"cap-{k}": [pressed, cap_tree[k]] for k in KINDS}}
report = {}
for g in ("aero", "classic", "racer"):
    com, st = goggles.build(g, head, M, straps)
    body = join(com, f"goggles-{g}", EYES)
    root = bpy.data.objects.new(f"root-{g}", None); bpy.context.scene.collection.objects.link(root)
    parts = [root, body]; body.parent = root
    for n, obs in st.items():
        s = join(obs, f"strap__{n}", EYES); s.parent = root; parts.append(s)
        s["goggles"] = g
    export_glb(os.path.join(RAW, f"goggles-{g}.glb"), parts, export_image_format="AUTO")
    for n, s in zip(st, parts[2:]): s.name = f"{g}|{n}"
    print("lunettes", g, sum(len(p.data.vertices) for p in parts[1:]), round(time.time() - t0, 1))
for k in KINDS:
    export_glb(os.path.join(RAW, f"cap-{k}.glb"), [cap_obj[k]], export_image_format="AUTO")
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(CACHE, "equipment.blend"))
print("ok", round(time.time() - t0, 1))
