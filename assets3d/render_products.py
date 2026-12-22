"""Photos du catalogue : packshots sur sol clair baigné de reflets d'eau, et portés dans le bassin.

python render_products.py pack:goggles:aero:#00B8C4:aq-gog-aero-tur worn:aero:#00B8C4:hydro:#0f2557:35:fichier …
"""
import math, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image
from lib.common import *
from lib.scene import *
from lib import pool
OUT = os.environ.get("OUT", os.path.join(HERE, "../frontend/public/images/produits"))
W = int(os.environ.get("W", 1000)); N = int(os.environ.get("N", 48)); ONLY = os.environ.get("ANGLES")
os.makedirs(OUT, exist_ok=True)


def save(name):
    tmp = os.path.join(CACHE, "tirage-%d.png" % os.getpid())
    t = time.time(); render(tmp)
    Image.open(tmp).convert("RGB").save(os.path.join(OUT, name + ".webp"), quality=88, method=6)
    print("photo", name, round(time.time() - t, 1), flush=True)


def studio(ground="#e6f3f8", caustics=1.0, sun=2.6):
    """Sol sans couture, grande boîte à lumière, soleil filtré par un masque de caustiques."""
    # cyclorama : le sol remonte en courbe, aucune ligne d'horizon
    t = np.linspace(0, math.pi / 2, 24); prof = [(4, 0), (-1.2, 0)] + [(-1.2 - 1.6 * math.sin(a), 1.6 - 1.6 * math.cos(a)) for a in t[1:]] + [(-2.8, 5)]
    Pg = [(x, y, z) for x in (-6, 6) for z, y in prof]
    g = mesh("sol", Pg, grid_faces(2, len(prof)), principled("sol", ground, 0.42)); g.parent = bpy.data.objects["stage"]
    world(tuple(hex_lin("#e9f5f9")[:3]), 0.48)
    area((-0.7, 0.9, 0.55), (0, .05, 0), 0.8, 9, (1, .97, .93)); area((0.9, 0.5, 0.1), (0, .05, 0), 0.5, 3.0, (.86, .97, 1)); area((0.1, 0.55, -0.95), (0, .08, 0), 0.6, 5, (.92, .99, 1))
    l = bpy.data.lights.new("soleil", "SUN"); l.energy = sun; l.angle = 0.02; l.color = (1, .97, .9)
    o = bpy.data.objects.new("soleil", l); o.location = B((0.9, 1.5, 0.5)); look(o, (0, 0, 0)); bpy.context.scene.collection.objects.link(o)
    m = bpy.data.materials.new("masque"); m.use_nodes = True; nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    ou = nt.nodes.new("ShaderNodeOutputMaterial"); tr = nt.nodes.new("ShaderNodeBsdfTransparent"); nt.links.new(tr.outputs[0], ou.inputs[0])
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(os.path.join(HERE, "../frontend/public/models/aqua/caustiques.webp")); t.image.colorspace_settings.name = "Non-Color"
    geo = nt.nodes.new("ShaderNodeNewGeometry"); mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (1.35,) * 3; mp.inputs["Location"].default_value = (0.13, 0.31, 0)
    nt.links.new(geo.outputs["Position"], mp.inputs[0]); nt.links.new(mp.outputs[0], t.inputs[0])
    r = nt.nodes.new("ShaderNodeMapRange"); r.inputs["To Min"].default_value = 1 - 0.72 * caustics; r.inputs["To Max"].default_value = 1.0; r.inputs["From Max"].default_value = 0.62
    nt.links.new(t.outputs[0], r.inputs[0]); nt.links.new(r.outputs[0], tr.inputs[0])
    k = pool.plane("masque", -3, 3, -3, 3, 0.75, m); k.visible_camera = False; k.visible_glossy = False; k.visible_diffuse = False
    cycles(N, W, W); vs = bpy.context.scene.view_settings; vs.view_transform = "Khronos PBR Neutral"; vs.exposure = 0.12


def ground(obs, tilt=0.0, yaw=0.0):
    """Incline, tourne et pose le produit sur le sol (repère AQUA)."""
    st = bpy.data.objects["stage"]
    piv = bpy.data.objects.new("pivot", None); bpy.context.scene.collection.objects.link(piv); piv.parent = st
    P = []
    M = Matrix.Rotation(math.radians(yaw), 4, "Y") @ Matrix.Rotation(math.radians(tilt), 4, "X")
    for o in obs:
        L = o.parent.matrix_basis @ o.matrix_basis if o.parent and o.parent.name.startswith("root-") else o.matrix_basis
        o.parent = piv; o.matrix_parent_inverse.identity(); o.matrix_basis = L
        v = verts(o); A = np.array(M @ L); P.append(v @ A[:3, :3].T + A[:3, 3])
    P = np.vstack(P); c = (P.min(0) + P.max(0)) / 2
    piv.matrix_basis = Matrix.Translation((-c[0], -P[:, 1].min() + 0.0002, -c[2])) @ M
    return P.max(0) - P.min(0)


def pack(slot, kind, color, name):
    open_scene()
    if slot == "goggles":
        o = show_goggles(kind, color, "none"); size = ground(o, -9, -32)
        T = (0, 0.024, 0.012); pos = (0.10, 0.215, 0.95); lens = 126
    else:
        o = [show_cap(kind, color, drops=kind != "lycra")]; size = ground(o, 13, 70)
        T = (0, 0.088, 0); pos = (0.0, 0.15, 1.15); lens = 118
    from lib.materials import lum
    light = lum(color) > 0.6
    studio("#a9d3e0" if light else "#e2f1f6", sun=2.2 if light else 2.6); camera(pos, T, lens=lens, fstop=9, focus=(0, .04, .07)); save(name)


POSES = {  # poses des articles en plusieurs pièces : (translation, rotations successives)
    1: ((-.022, .0098, .012), (("X", 0), ("Y", -28))), 2: ((.020, .0064, .012), (("X", 84), ("Y", 35))), 3: ((.028, .0082, -.012), (("Y", 0),)),
    4: ((-.085, 0, 0), (("Y", 180), ("X", 76), ("Y", 16))), 5: ((.120, 0, -.05), (("Y", 180), ("X", 78), ("Y", -30))),
}
VUES = {  # azimut, hauteur, focale relative
    "planche-natation": (0, 9, 1.0), "pince-nez-bouchons": (0, 24, 1.2), "tuba-frontal": (0, 7, 1.0), "palmes-courtes-training": (0, 9, 1.0),
    "maillot-homme-jammer": (0, 8, 1.0), "maillot-femme-une-piece": (0, 5, 1.0), "sac-piscine-mesh": (0, 8, 1.0)}


def article(slug, name=None):
    from lib.accessories import TOUS
    reset(); st = stage(); fn, color = TOUS[slug]; obs, pose = fn(color)
    R = lambda ax, d: Matrix.Rotation(math.radians(d), 4, ax)
    if pose:
        M = R("X", pose[1]) if pose[0] == "X" else R("Y", pose[1])
        if slug == "planche-natation": M = R("Y", -26) @ R("X", 80) @ R("Y", 180)
        for o in obs: o.matrix_basis = M @ o.matrix_basis
    for o in obs:
        if "pose" in o:
            t, rs = POSES[o["pose"]]; M = Matrix.Identity(4)
            for ax, d in rs: M = R(ax, d) @ M
            o.matrix_basis = Matrix.Translation(t) @ M
    if slug == "tuba-frontal":
        for o in obs: o.matrix_basis = R("Y", -50) @ o.matrix_basis
    # chaque groupe touche le sol, l'ensemble est centré
    groups = {}
    for o in obs: groups.setdefault(o.get("pose", 0), []).append(o)
    P = []
    for g in groups.values():
        q = np.vstack([verts(o) @ np.array(o.matrix_basis)[:3, :3].T + np.array(o.matrix_basis)[:3, 3] for o in g if o.name.split(".")[0] != "poignee"]); dy = -q[:, 1].min() + .0003
        for o in g: o.matrix_basis = Matrix.Translation((0, dy, 0)) @ o.matrix_basis
        P.append(q + [0, dy, 0])
    P = np.vstack(P); c = (P.min(0) + P.max(0)) / 2; size = P.max(0) - P.min(0); k = max(size[0], size[1] * 1.0, .3 * size[2]) / .235
    # le studio garde ses proportions : on ramène l'article à la taille des autres packshots
    piv = bpy.data.objects.new("pivot", None); bpy.context.scene.collection.objects.link(piv); piv.parent = st
    for o in obs: o.parent = piv
    for o in bpy.data.objects:
        if o.name.startswith("poignee"): o.parent = piv; o.matrix_basis = next(x for x in obs if x.name.startswith("planche")).matrix_basis
    piv.matrix_basis = Matrix.Translation((-c[0] / k, 0, -c[2] / k)) @ Matrix.Scale(1 / k, 4)
    studio(); az, h, f = VUES[slug]; az = math.radians(az); T = (0, size[1] / k / 2 - .004, 0); D = 1.05
    camera((D * math.sin(az), T[1] + D * math.sin(math.radians(h)), D * math.cos(az)), T, lens=112 * f, fstop=11, focus=(0, T[1], size[2] / k * .25)); save(name or slug)


def worn(goggles, gc, cap, cc, az, name):
    open_scene(); show_swimmer(cap != "none")
    if cap != "none": show_cap(cap, cc, drops=cap != "lycra")
    if goggles != "none": show_goggles(goggles, gc, "none" if cap == "none" else f"cap-{cap}", drops=True)
    pool.bassin(-0.166)
    r = math.radians(float(az)); D = 1.5
    k = math.radians(float(az) - 50)
    area((0.75 * math.sin(k), .55, 0.75 * math.cos(k)), (0, 0, 0), .55, 7, (1, .95, .88)); k = math.radians(float(az) + 125)
    area((0.8 * math.sin(k), .4, 0.8 * math.cos(k)), (0, 0, 0), .4, 8, (.85, .98, 1))
    cycles(N, W, W); sc = bpy.context.scene; sc.cycles.max_bounces = 8; sc.view_settings.exposure = 0.15
    camera((D * math.sin(r), .035, D * math.cos(r)), (0, -.035, 0), lens=128, fstop=2.0, focus=(0.045 * math.sin(r), 0, 0.09 * math.cos(r))); save(name)


def accueil(fmt, name):
    """Image d'ouverture : lunettes à fleur d'eau, bassin flou derrière, place libre pour le texte."""
    wide = fmt == "large"; open_scene(); obs = show_goggles("aero", "#00B8C4", "none", drops=True)
    ground(obs, -13, -24 if wide else -16)
    piv = bpy.data.objects["pivot"]; piv.matrix_basis = Matrix.Translation((.098 if wide else .0, -.021, 0 if wide else .02)) @ Matrix.Rotation(math.radians(-4), 4, "Z") @ piv.matrix_basis
    pool.bassin(0.0, eau=False, fond=("#029daa", 0.34))
    pool.plane("eau", -7, 7, -11, 9, 0.0, pool.water_material(2.3, 0.060, (0.62, 0.93, 0.98)))
    area((.55, .75, -.9), (.1, 0, 0), .45, 12, (1, .95, .86)); area((.7, .5, .45), (.1, 0, 0), .5, 4, (.9, .98, 1)); a = area((-.6, .5, .5), (.1, 0, 0), .5, 5, (1, .98, .94)); a.visible_glossy = False
    w, h = (2400, 1240) if wide else (1200, 1500); k = float(os.environ.get("K", 1))
    cycles(N, int(w * k), int(h * k)); sc = bpy.context.scene; sc.cycles.max_bounces = 9; sc.view_settings.view_transform = "Khronos PBR Neutral"; sc.view_settings.exposure = -0.35
    if wide: camera((0, .235, .60), (0, .022, 0), lens=56, fstop=4, focus=(.09, .02, .06))
    else: camera((0, .23, .70), (0, .055, 0), lens=68, fstop=3.2, focus=(0, .02, .08))
    save(name)


if __name__ == "__main__":
    for j in sys.argv[1:]:
        k, *a = j.split(":")
        {"pack": pack, "worn": worn, "article": article, "accueil": accueil}[k](*a)
