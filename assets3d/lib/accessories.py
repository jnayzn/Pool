"""Articles hors cabine, modélisés pour les photos du catalogue (repère AQUA, mètres)."""
import math
import bpy
import numpy as np
from mathutils import Vector
from skimage.measure import marching_cubes
from .common import B, bsdf, bvh, grid_faces, hex_lin, mesh, principled, stage, verts
from .materials import logo


# ------------------------------------------------------------------ outils
def own(o):
    o.parent = stage(); return o


def subsurf(o, n=2):
    m = o.modifiers.new("s", "SUBSURF"); m.levels = m.render_levels = n; return o


def bevel(o, w, seg=4):
    m = o.modifiers.new("b", "BEVEL"); m.width = w; m.segments = seg; m.limit_method = "ANGLE"; m.angle_limit = math.radians(40); return o


def tube(name, path, r, mat, n=16, closed=False, flat=1.0, caps=True, up=(0, 1, 0)):
    """Tube de rayon r (nombre ou liste) le long d'un chemin lissé ; flat : aplatissement de la section."""
    P = np.asarray(path, float); K = len(P); rr = np.broadcast_to(np.asarray(r, float), (K,))
    T = np.roll(P, -1, 0) - np.roll(P, 1, 0)
    if not closed: T[0], T[-1] = P[1] - P[0], P[-1] - P[-2]
    T /= np.linalg.norm(T, axis=1)[:, None]
    U = np.empty_like(P); u = np.asarray(up, float); u = u - (u @ T[0]) * T[0]
    if np.linalg.norm(u) < 1e-3: u = np.array([1., 0, 0]) - T[0][0] * T[0]
    for i in range(K):
        u = u - (u @ T[i]) * T[i]; u /= np.linalg.norm(u); U[i] = u
    V = np.cross(T, U); a = np.arange(n) / n * 2 * np.pi
    G = P[:, None] + rr[:, None, None] * (np.cos(a)[None, :, None] * U[:, None] * flat + np.sin(a)[None, :, None] * V[:, None])
    F = grid_faces(K, n, wrap_u=closed, wrap_v=True); G = G.reshape(-1, 3)
    if caps and not closed: F += [tuple(range(n))[::-1], tuple((K - 1) * n + i for i in range(n))]
    return own(mesh(name, G, F, mat))


def smooth_path(pts, n=80, closed=False):
    from scipy.interpolate import CubicSpline
    p = np.asarray(pts, float)
    if closed: p = np.vstack([p, p[:1]])
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    cs = CubicSpline(d, p, bc_type="periodic" if closed else "natural")
    return cs(np.linspace(0, d[-1], n + 1)[:-1] if closed else np.linspace(0, d[-1], n))


def lathe(name, prof, mat, n=40):
    """Révolution d'un profil (rayon, hauteur) autour de +Y."""
    pr = np.asarray(prof, float); a = np.arange(n) / n * 2 * np.pi
    G = np.stack([pr[:, 0, None] * np.cos(a), np.broadcast_to(pr[:, 1, None], (len(pr), n)), pr[:, 0, None] * np.sin(a)], -1).reshape(-1, 3)
    return own(mesh(name, G, grid_faces(len(pr), n, wrap_v=True, flip=True), mat))


def prism(name, outline, y0, y1, mat):
    """Contour fermé (x, z) extrudé entre y0 et y1."""
    n = len(outline); P = [(x, y, z) for y in (y0, y1) for x, z in outline]
    return own(mesh(name, P, [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)], mat, smooth=False))


def decal(target, center, normal, width, mat, up=(0, 1, 0), lift=0.0006, aspect=3.0, nu=60, nv=20):
    """Marquage projeté sur la surface."""
    t = bvh(target); c, n, u = (np.asarray(v, float) for v in (center, normal, up))
    n /= np.linalg.norm(n); u -= (u @ n) * n; u /= np.linalg.norm(u); x = np.cross(u, n); h = width / aspect
    P, UV, last = [], [], None
    for i in range(nu):
        for j in range(nv):
            a, b = i / (nu - 1), j / (nv - 1); o = c + x * (a - .5) * width + u * (b - .5) * h + n * 0.15
            hit = t.ray_cast(Vector(o), Vector(-n), 0.4)
            last = np.array(hit[0]) if hit[0] else (last if last is not None else c)
            P.append(last + n * lift); UV.append((a, b))
    return own(mesh("logo", P, grid_faces(nu, nv), mat, uv=UV))


def bump(m, kind="noise", scale=900, dist=0.0002, strength=0.6, ratio=(1, 1, 1)):
    nt = m.node_tree; b = bsdf(m); tc = nt.nodes.new("ShaderNodeTexCoord"); mp = nt.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = ratio
    nt.links.new(tc.outputs["Object"], mp.inputs[0])
    t = nt.nodes.new({"noise": "ShaderNodeTexNoise", "voronoi": "ShaderNodeTexVoronoi", "wave": "ShaderNodeTexWave"}[kind]); t.inputs["Scale"].default_value = scale
    nt.links.new(mp.outputs[0], t.inputs["Vector"])
    bu = nt.nodes.new("ShaderNodeBump"); bu.inputs["Strength"].default_value = strength; bu.inputs["Distance"].default_value = dist
    nt.links.new(t.outputs[0], bu.inputs["Height"]); nt.links.new(bu.outputs[0], b.inputs["Normal"])
    return m


def fabric(name, color):
    return bump(principled(name, color, 0.55, Sheen_Weight=0.35, Sheen_Roughness=0.35, Specular_IOR_Level=0.4), "wave", 520, 0.00022, 0.5, (1, 1, 0.9))


# ------------------------------------------------------------------ planche
def planche(color="#0099E6"):
    foam = bump(principled("mousse", color, 0.72), "voronoi", 420, 0.0003, 0.5); white = bump(principled("mousse2", "#f4f8fa", 0.72), "voronoi", 420, 0.0003, 0.5)
    t = np.linspace(0, np.pi, 40); hw, top, bot = 0.15, 0.075, -0.225
    out = [(hw * np.cos(a) ** 1 if False else hw * np.sign(np.cos(a)) * abs(np.cos(a)) ** 0.72, top + 0.15 * np.sin(a) ** 0.8) for a in t]
    out += [(-hw * 1.0, -0.05), (-hw * 0.985, -0.14), (-hw * 0.93, bot + 0.012), (-hw * 0.80, bot)]
    out += [(x, bot + 0.030 * (1 - (x / 0.075) ** 2) ** 1.5) for x in np.linspace(-0.075, 0.075, 15)] + [(hw * 0.80, bot), (hw * 0.93, bot + 0.012), (hw * 0.985, -0.14), (hw, -0.05)]
    obs = []
    for y0, y1, m, k in ((-0.0175, -0.006, foam, 1), (-0.0058, 0.0058, white, 0.992), (0.006, 0.0175, foam, 1)):
        o = prism("planche", [(x * k, z * k) for x, z in out], y0, y1, m); bevel(o, 0.004 if m is foam else 0.0015, 5); o.data.shade_smooth(); obs.append(o)
    # prises en main
    cut = principled("creux", "#04527e", 0.8)
    for s in (-1, 1):
        a = np.linspace(0, 2 * np.pi, 48, endpoint=False)
        p = prism("poignee", [(s * 0.088 + 0.0125 * np.cos(q), 0.045 + 0.043 * np.sign(np.sin(q)) * abs(np.sin(q)) ** .8) for q in a], -0.05, 0.05, cut); p.hide_render = True
        for o in obs:
            b = o.modifiers.new("trou", "BOOLEAN"); b.object = p; b.operation = "DIFFERENCE"; o.modifiers.move(len(o.modifiers) - 1, 0)
    lg = own(mesh("logo", [(x, 0.0179, z) for x in (-0.075, 0.075) for z in (-0.045, -0.095)], [(0, 2, 3, 1)], logo("#ffffff"), uv=[(1, 1), (1, 0), (0, 1), (0, 0)]))
    R = math.radians(78)
    return obs + [lg], ("X", 78)


# ------------------------------------------------------------------ pince-nez et bouchons
def pince_nez(color="#00B8C4"):
    sil = principled("silicone", color, 0.32, Subsurface_Weight=0.25, Coat_Weight=0.2); sil.node_tree.nodes; steel = principled("acier", "#dfe5e8", 0.18, 1.0)
    bsdf(sil).inputs["Subsurface Radius"].default_value = (0.002, 0.003, 0.003)
    p = smooth_path([(-0.0075, 0.0, 0.010), (-0.0125, 0.004, 0.006), (-0.0135, 0.016, 0), (-0.0085, 0.0262, -0.002), (0, 0.029, -0.003), (0.0085, 0.0262, -0.002), (0.0135, 0.016, 0), (0.0125, 0.004, 0.006), (0.0075, 0.0, 0.010)], 90)
    obs = [tube("arc", p, 0.00085, steel, 14), tube("gaine", p[22:68], 0.0018, sil, 18)]
    for s in (-1, 1):
        a, n = np.linspace(0, np.pi, 18), 36; b = np.arange(n) / n * 2 * np.pi
        G = np.stack([np.broadcast_to(np.cos(a)[:, None] * 0.0030, (18, n)), np.sin(a)[:, None] * np.sin(b) * 0.0068, np.sin(a)[:, None] * np.cos(b) * 0.0098], -1).reshape(-1, 3) + [s * 0.0062, 0.0005, 0.011]
        obs.append(own(mesh("patin", G, grid_faces(18, n, wrap_v=True, flip=True), sil)))
    for o in obs: o["pose"] = 1
    prof = [(0.0001, 0.0245), (0.0018, 0.0242), (0.0029, 0.0225), (0.0042, 0.0200), (0.0047, 0.0185), (0.0044, 0.0180), (0.0026, 0.0184), (0.0024, 0.0165), (0.0045, 0.0140), (0.0056, 0.0122), (0.0053, 0.0116), (0.0027, 0.0121), (0.0025, 0.0100), (0.0052, 0.0076), (0.0065, 0.0056), (0.0062, 0.0049),
            (0.0030, 0.0054), (0.0028, 0.0010), (0.0030, -0.0040), (0.0034, -0.0062), (0.0030, -0.0078), (0.0001, -0.0080)]
    for k in range(2):
        o = lathe("bouchon", smooth_path([(x, y, 0) for x, y in prof], 150)[:, :2].clip(min=[0.0001, -1]), sil, 48); o["pose"] = 2 + k; obs.append(o)
    return obs, None


# ------------------------------------------------------------------ tuba frontal
def tuba(color="#16191d"):
    pc = principled("tube", color, 0.22, Coat_Weight=0.5, Coat_Roughness=0.05); sil = principled("silicone", "#0b5561", 0.4); tq = principled("accent", "#00B8C4", 0.35); sl = principled("sangle", "#0d1116", 0.5)
    c = smooth_path([(0, -0.052, 0.085), (0, -0.075, 0.118), (0, -0.060, 0.148), (0, 0.0, 0.150), (0, 0.075, 0.128), (0, 0.150, 0.085), (0, 0.230, 0.030), (0, 0.330, -0.030), (0, 0.400, -0.066)], 160)
    o = [tube("tube", c, 0.0128, pc, 40, flat=0.82, up=(0, 0, 1)), tube("bague", c[150:160] , 0.0138, tq, 40, flat=0.84, up=(0, 0, 1)), tube("bague2", c[143:146], 0.0136, tq, 40, flat=0.84, up=(0, 0, 1)), tube("raccord", c[0:26], np.linspace(0.0150, 0.0146, 26), pc, 40, flat=0.95, up=(0, 0, 1))]
    # purge
    o.append(tube("purge", [c[14] + np.array([0, -0.010 - k, 0.004]) for k in np.linspace(0, 0.009, 6)], [0.0118, 0.0122, 0.0122, 0.0120, 0.0112, 0.0098], sil, 32))
    # embout : collerette et tétons
    n = 60; a = np.arange(n) / n * 2 * np.pi; rows = []
    for w, h, z, bend in ((0.013, 0.012, 0.088, 0), (0.014, 0.011, 0.078, 0), (0.017, 0.010, 0.071, 0), (0.030, 0.0145, 0.066, .012), (0.033, 0.0155, 0.0645, .014), (0.0325, 0.0150, 0.0625, .014), (0.016, 0.0075, 0.0625, .003), (0.013, 0.006, 0.066, 0)):
        x = w * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .8; rows.append(np.stack([x, -0.050 + h * np.sin(a), z - bend * (x / 0.033) ** 2], 1))
    o.append(own(mesh("embout", np.stack(rows).reshape(-1, 3), grid_faces(len(rows), n, wrap_v=True), sil)))
    # support frontal rembourré
    nx, ny = 40, 12; X, Y = np.meshgrid(np.linspace(-1, 1, nx), np.linspace(-1, 1, ny), indexing="ij")
    base = np.stack([X * 0.052, 0.088 + Y * 0.0165 * (1 - 0.35 * X ** 2), 0.096 - 0.030 * X ** 2 - 0.008 * Y], -1)
    pl = own(mesh("support", base.reshape(-1, 3), grid_faces(nx, ny), pc)); s = pl.modifiers.new("e", "SOLIDIFY"); s.thickness = 0.0045; s.offset = 0; bevel(pl, 0.0015, 3); o.append(pl)
    pad = own(mesh("mousse", (base * [0.94, 1, 1] + [0, 0, -0.0055]).reshape(-1, 3), grid_faces(nx, ny), sil)); s = pad.modifiers.new("e", "SOLIDIFY"); s.thickness = 0.005; s.offset = 0; bevel(pad, 0.002, 4); o.append(pad)
    o.append(tube("collier", [np.array([0.0165 * np.cos(q), 0.090, 0.1185 + 0.0165 * np.sin(q)]) for q in np.linspace(0, 2 * np.pi, 48, endpoint=False)], 0.0055, tq, 16, closed=True, flat=1.5))
    # sangle
    q = np.linspace(0.02, np.pi - 0.02, 90); back = np.stack([0.060 * np.cos(q) + 0.0, 0.088 - 0.012 * np.sin(q), 0.066 - 0.125 * np.sin(q) ** .9], 1)
    w = 0.009; G = np.stack([back + [0, w, 0], back - [0, w, 0]], 1).reshape(-1, 3); st = own(mesh("sangle", G, grid_faces(90, 2), sl)); s = st.modifiers.new("e", "SOLIDIFY"); s.thickness = 0.0018; bevel(st, 0.0006, 2); o.append(st)
    for sx in (-1, 1):
        o.append(tube("boucle", [np.array([sx * 0.056, 0.088 + 0.013 * np.cos(q), 0.066 + 0.0065 * np.sin(q)]) for q in np.linspace(0, 2 * np.pi, 40, endpoint=False)], 0.0022, tq, 12, closed=True))
    return o, None


# ------------------------------------------------------------------ palmes
def palme(color, side):
    rub = principled("gomme", color, 0.42, Subsurface_Weight=0.08); dk = principled("gomme2", "#071B41", 0.45)
    # chausson : talon arrondi, ouverture ovale découpée au plus juste puis bordée d'un bourrelet
    n, K = 168, 150; a = np.arange(n) / n * 2 * np.pi; t = np.r_[0.0004, np.linspace(0.004, 1, K - 1) ** 1.25]
    from scipy.interpolate import CubicSpline as CS
    k = [0, .12, .3, .5, .7, .88, 1]
    W, H, Yc = CS(k, [.033, .037, .038, .044, .052, .056, .060]), CS(k, [.030, .034, .036, .036, .031, .022, .012]), CS(k, [.036, .040, .041, .038, .031, .021, .012]); Z = -0.125 + 0.25 * t
    dome = lambda u: np.sqrt(1 - (1 - min(u / .16, 1)) ** 2.4)
    G = np.stack([np.stack([dome(u) * W(u) * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .85, Yc(u) + dome(u) * H(u) * np.sin(a) * np.where(np.sin(a) < 0, .9, 1), np.full(n, z)], 1) for u, z in zip(t, Z)]).reshape(-1, 3)
    c = np.where(np.tile(np.sin(a) > 0, K), 1 - (G[:, 0] / .0275) ** 2 - ((G[:, 2] + .048) / .049) ** 2, -1.)
    P = [tuple(v) for v in G]; edge = {}; F = [tuple(range(n))[::-1]]; nxt = {}
    def x(i, j):
        q = (min(i, j), max(i, j))
        if q not in edge: w = np.clip(c[i] / (c[i] - c[j]), .02, .98); edge[q] = len(P); P.append(tuple(G[i] + w * (G[j] - G[i])))
        return edge[q]
    for f in grid_faces(K, n, wrap_v=True):
        if all(c[i] < 0 for i in f): F.append(f); continue
        for tri in ((f[0], f[1], f[2]), (f[0], f[2], f[3])):
            m = sum(c[i] < 0 for i in tri)
            if m == 3: F.append(tri)
            elif m == 1: e = next(q for q in range(3) if c[tri[q]] < 0); A, b, d = tri[e], tri[(e + 1) % 3], tri[(e + 2) % 3]; r, q = x(A, b), x(A, d); F.append((A, r, q)); nxt[r] = q
            elif m == 2: e = next(q for q in range(3) if c[tri[q]] >= 0); A, b, d = tri[e], tri[(e + 1) % 3], tri[(e + 2) % 3]; r, q = x(A, b), x(A, d); F += [(b, d, q), (b, q, r)]; nxt[q] = r
    P = np.array(P); used = np.unique(np.concatenate([np.array(f) for f in F])); re = -np.ones(len(P), int); re[used] = np.arange(len(used))
    ch = own(mesh("chausson", P[used], [tuple(re[list(f)]) for f in F], rub)); s = ch.modifiers.new("e", "SOLIDIFY"); s.thickness = 0.0032; s.offset = -1
    L = [next(iter(nxt))]
    while nxt.get(L[-1]) not in (None, L[0]) and len(L) < 5000: L.append(nxt[L[-1]])
    from scipy.ndimage import gaussian_filter1d
    lip = tube("bourrelet", smooth_path(gaussian_filter1d(P[L], 3, axis=0, mode="wrap")[::4], 160, closed=True), .0026, rub, 14, closed=True)
    # voilure
    nx, nz = 60, 60; U, V = np.meshgrid(np.linspace(-1, 1, nx), np.linspace(0, 1, nz), indexing="ij")
    hw = 0.056 + 0.040 * V ** .8 + 0.006 * np.sin(V * np.pi); tip = 0.300 - 0.022 * (1 - np.abs(U) ** 2.2) * -1 - 0.030 * np.abs(U) ** 6 + side * 0.020 * U
    X, Zz = U * hw, 0.085 + V * (tip - 0.085); Yy = 0.014 - 0.030 * V ** 1.4 + 0.0022 * np.cos(U * np.pi * 3) * np.clip(V * 4, 0, 1)
    bl = own(mesh("voilure", np.stack([X, Yy, Zz], -1).reshape(-1, 3), grid_faces(nx, nz), rub)); s = bl.modifiers.new("e", "SOLIDIFY"); s.thickness = 0.0038; s.offset = 0; bevel(bl, 0.0014, 3)
    o = [ch, lip, bl]
    for u0, r0 in ((-0.97, .0068), (-0.33, .0042), (0.33, .0042), (0.97, .0068)):
        i = int(round((u0 + 1) / 2 * (nx - 1))); q = np.stack([X[i], Yy[i] + 0.002, Zz[i]], 1)[(0 if abs(u0) > .5 else 6): (58 if abs(u0) > .5 else 46)]
        r = r0 * np.linspace(1, .35, len(q)); o.append(tube("nervure", q, r, dk if abs(u0) > .5 else rub, 14, flat=1.15))
    o.append(decal(bl, (side * 0.0 , 0.0, 0.205), (0, 1, 0.05), 0.085, logo("#ffffff"), up=(0, 0, 1), lift=0.0026))
    return o


def palmes(color="#00B8C4"):
    A, C = palme(color, 1), palme(color, -1)
    for o in A: o["pose"] = 4
    for o in C: o["pose"] = 5
    return A + C, None


# ------------------------------------------------------------------ textile : champ implicite, découpe nette, ourlets
def smin(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)


def stack(P, ys, a, bf, bb, zc=None, e=2.25):
    """Pseudo-distance d'un empilement d'ellipses : demi-largeur a, demi-profondeurs avant bf / arrière bb."""
    from scipy.interpolate import PchipInterpolator as PI
    y = np.clip(P[..., 1], ys[0], ys[-1]); A, F, Bk = PI(ys, a)(y), PI(ys, bf)(y), PI(ys, bb)(y); z = P[..., 2] - (PI(ys, zc)(y) if zc is not None else 0)
    D = np.where(z > 0, F, Bk); q = (np.abs(P[..., 0] / A) ** e + np.abs(z / D) ** e) ** (1 / e)
    return (q - 1) * np.minimum(A, D)


def cone(P, a, b, ra, rb):
    a, b = np.asarray(a, float), np.asarray(b, float); d = b - a; t = np.clip(((P - a) @ d) / (d @ d), 0, 1)
    return np.linalg.norm(P - a - t[..., None] * d, axis=-1) - (ra + (rb - ra) * t)


def garment(field, cut, lo, hi, step, mat, hem_mat, hem=0.0016, wr=0.0, seed=3):
    """Isosurface de `field`, conservée là où cut(P) < 0 ; bord découpé au plus juste puis ourlé."""
    ax = [np.arange(l, h, step) for l, h in zip(lo, hi)]; G = np.stack(np.meshgrid(*ax, indexing="ij"), -1)
    V, F, _, _ = marching_cubes(field(G), 0, spacing=(step,) * 3); V = V + np.asarray(lo)
    c = cut(V); P = [tuple(v) for v in V]; edge = {}; out = []; rim = []
    def x(i, j):
        key = (min(i, j), max(i, j))
        if key not in edge:
            t = np.clip(c[i] / (c[i] - c[j]), .02, .98); edge[key] = len(P); P.append(tuple(V[i] + t * (V[j] - V[i])))
        return edge[key]
    for f in F:
        s = [c[i] < 0 for i in f]; k = sum(s)
        if k == 3: out.append(tuple(f))
        elif k == 1:
            i = s.index(True); a, b, d = f[i], f[(i + 1) % 3], f[(i + 2) % 3]; p, q = x(a, b), x(a, d); out.append((a, p, q)); rim.append((p, q))
        elif k == 2:
            i = s.index(False); a, b, d = f[i], f[(i + 1) % 3], f[(i + 2) % 3]; p, q = x(a, b), x(a, d); out += [(b, d, q), (b, q, p)]; rim.append((q, p))
    P = np.array(P); used = np.unique(np.array(out)); re = -np.ones(len(P), int); re[used] = np.arange(len(used)); P2 = P[used]
    o = own(mesh("textile", P2, [tuple(re[list(f)]) for f in out], mat))
    # la facette sortante doit regarder vers l'extérieur
    o.data.update(); nrm = np.array([v.normal for v in o.data.vertices]); eps = P2 + nrm * 0.002
    if (field(eps) < 0).mean() > .5: o.data.flip_normals()
    m = o.modifiers.new("e", "SOLIDIFY"); m.thickness = 0.0009; m.offset = -1
    # ourlets : boucles du bord, lissées puis gansées
    nxt = {a: b for a, b in rim}; obs = [o]; seen = set()
    for a0 in list(nxt):
        if a0 in seen: continue
        L, a = [], a0
        while a not in seen and a in nxt: seen.add(a); L.append(a); a = nxt[a]
        if len(L) < 30: continue
        Q = P[L]
        from scipy.ndimage import gaussian_filter1d
        Q = gaussian_filter1d(Q, 2.5, axis=0, mode="wrap"); obs.append(tube("ourlet", smooth_path(Q[::3], max(120, len(L) // 2), closed=True), hem, hem_mat, 10, closed=True))
    return obs


def jammer(color="#0f2557"):
    fab, hm, acc = fabric("tissu", color), fabric("ourlet", "#0a1b42"), fabric("bande", "#00B8C4")
    ys = [-.10, -.04, .02, .08, .14, .20]
    def body(P):
        t = stack(P, ys, [.150, .172, .176, .170, .158, .152], [.090, .100, .098, .094, .092, .092], [.088, .122, .130, .118, .098, .092], e=2.3)
        L = cone(P, (.092, -.05, -.004), (.081, -.42, .006), .094, .061); R = cone(P * [-1, 1, 1], (.092, -.05, -.004), (.081, -.42, .006), .094, .061)
        d = smin(smin(L, R, .018), np.maximum(t, -P[..., 1] - .085), .035)
        x, y, z = P[..., 0], P[..., 1], P[..., 2]; d = d - .012 * np.exp(-(x / .042) ** 2 - ((y + .045) / .055) ** 2) * (z > 0)
        ax = np.abs(x); w = np.sin(120 * y + 75 * ax + 5 * np.sin(24 * z)) * np.exp(-((y + .085) / .035) ** 2 - ((ax - .06) / .05) ** 2) * .0017
        return d + w + .0005 * np.sin(52 * y + 34 * ax) + .0011 * np.sin(150 * y + 60 * ax) * np.exp(-((y + .31) / .035) ** 2) * (z < 0)
    leg = lambda V: -.345 - V[:, 1]
    cut = lambda V: np.maximum(V[:, 1] - (.128 + .010 * (V[:, 2] < 0) * np.clip(-V[:, 2] / .09, 0, 1)), leg(V))
    obs = garment(body, cut, (-.24, -.40, -.17), (.24, .19, .17), .0052, fab, hm)
    # empiècements latéraux turquoise, surpiqûres
    t = bvh(obs[0])
    for s in (-1, 1):
        for zc, m, r in ((.030, acc, .0015), (-.030, acc, .0015)):
            p = []
            for y in np.linspace(.124, -.34, 90):
                h = t.ray_cast(Vector((s * .4, y, zc + .010 * math.sin((y + .34) / .464 * math.pi))), Vector((-s, 0, 0)), .5)
                if h[0]: p.append(np.array(h[0]) + [s * .0004, 0, 0])
            obs.append(tube("couture", smooth_path(p[::4], 120), r, m, 8))
    obs.append(decal(obs[0], (.105, -.235, .1), (.12, 0, 1), .078, logo("#ffffff")))
    cord = principled("cordon", "#f4f8fa", .6)
    for s in (-1, 1): obs.append(tube("cordon", smooth_path([(s * .004, .112, .0955), (s * .012, .100, .100), (s * .016, .080, .1025), (s * .012 + .004, .055, .1045), (s * .018, .038, .107)], 50), .0019, cord, 10))
    return obs, ("Y", -24)


def une_piece(color="#0099E6"):
    fab, hm = fabric("tissu", color), fabric("ourlet", "#071B41")
    ys = [-.13, -.06, .0, .08, .16, .24, .32, .40, .47, .53]
    def body(P):
        x, y, z = P[..., 0], P[..., 1], P[..., 2]
        t = stack(P, ys, [.120, .168, .176, .150, .126, .128, .140, .150, .150, .120], [.070, .088, .090, .082, .076, .080, .086, .080, .062, .050], [.080, .118, .122, .098, .078, .080, .086, .084, .070, .052],
                  zc=[0, 0, 0, .002, .006, .006, .002, -.004, -.012, -.018], e=2.2)
        L = cone(P, (.088, -.06, -.004), (.098, -.30, .004), .090, .072); R = cone(P * [-1, 1, 1], (.088, -.06, -.004), (.098, -.30, .004), .090, .072)
        gousset = cone(P, (0, -.098, -.060), (0, -.098, .050), .036, .036)
        d = smin(smin(smin(L, R, .014), gousset, .030), np.maximum(t, -y - .10), .030)
        for s in (-1, 1): d = smin(d, np.sqrt(((x - s * .066) / 1.05) ** 2 + ((y - .325) / 1.05) ** 2 + ((z - .052) / .92) ** 2) - .054, .045)
        d = -smin(-d, -(y - (.482 - .42 * np.clip(np.abs(x) - .045, 0, 1))) * .92, .030)                  # arrondi des épaules
        return d + .0006 * np.sin(70 * y + 20 * x) * np.exp(-((y - .16) / .08) ** 2)
    def cut(V):
        x, y, z = np.abs(V[:, 0]), V[:, 1], V[:, 2]
        f = np.clip((z + .050) / .085, 0, 1); f = f * f * (3 - 2 * f); mix = lambda av, ar: ar + (av - ar) * f   # avant et dos raccordés sur les côtés
        fy, xo, xi = [.20, .300, .318, .345, .385, .43, .60], [.30, .200, .140, .117, .108, .105, .105], [-.1, -.1, -.1, -.1, .050, .068, .070]
        by, bo, bi = [.17, .205, .235, .275, .330, .385, .43, .60], [.30, .200, .108, .062, .050, .072, .100, .105], [-.1, -.1, -.1, -.1, -.1, .020, .060, .070]
        fi = np.interp(y, [.352, .356, .366, .385, .43], [-.02, .012, .036, .055, .070])
        c_neck = mix(fi, np.interp(y, by, bi)) - x; c_arm = x - mix(np.interp(y, fy, xo), np.interp(y, by, bo))
        leg = mix(-.141 + 1.36 * np.clip(x - .030, 0, 1) ** .93, -.141 + .84 * np.clip(x - .034, 0, 1) ** .95)  # échancrure de jambe
        return np.maximum.reduce([c_neck, c_arm, leg - y])
    obs = garment(body, cut, (-.24, -.24, -.17), (.24, .54, .17), .0050, fab, hm, hem=.0021)
    obs.append(decal(obs[0], (0.0, .215, .1), (0, 0, 1), .092, logo("#ffffff")))
    return obs, ("Y", -13)


# ------------------------------------------------------------------ sac filet
def sac(color="#0f2557"):
    n, K = 220, 120; a = np.arange(n) / n * 2 * np.pi; t = np.linspace(0, 1, K); rows = []
    for u in t:
        w = .150 * (1 - .10 * (1 - min(u / .12, 1)) ** 2) * (1 - .62 * max(0, (u - .72) / .28) ** 1.7); d = (.070 * np.sin(np.clip(u * 1.02 + .03, 0, 1) * np.pi) ** .45 + .012) * (1 - .30 * max(0, (u - .72) / .28))
        pl = 1 + .13 * max(0, (u - .60) / .40) ** 1.5 * np.sin(a * 17) + .012 * np.sin(a * 5 + 9 * u)
        x = w * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .62; z = d * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** .8; rows.append(np.stack([x * pl, np.full(n, .43 * u) + .004 * np.sin(a * 3 + u * 6), z * pl], 1))
    G = np.stack(rows); uv = np.stack(np.meshgrid(t * .43, np.arange(n) / n * .60, indexing="ij"), -1).reshape(-1, 2)
    m = principled("filet", color, .6, Sheen_Weight=.2); nt = m.node_tree; b = bsdf(m); tc = nt.nodes.new("ShaderNodeUVMap"); sp = nt.nodes.new("ShaderNodeSeparateXYZ"); nt.links.new(tc.outputs[0], sp.inputs[0])
    # filet : mailles rondes décalées (trou là où deux sinus sont hauts)
    def mth(op, x, y=None):
        q = nt.nodes.new("ShaderNodeMath"); q.operation = op
        for i, v in enumerate((x, y)):
            if v is None: continue
            if isinstance(v, (int, float)): q.inputs[i].default_value = v
            else: nt.links.new(v, q.inputs[i])
        return q.outputs[0]
    fr = 2 * math.pi / .0062; su, sv = mth("SINE", mth("MULTIPLY", sp.outputs[0], fr)), mth("SINE", mth("MULTIPLY", sp.outputs[1], 2 * math.pi / (.60 / 96))); hole = mth("GREATER_THAN", mth("MULTIPLY", su, sv), .16); nt.links.new(mth("SUBTRACT", 1.0, hole), b.inputs["Alpha"])
    o = own(mesh("filet", G.reshape(-1, 3), grid_faces(K, n, wrap_v=True, flip=True), m, uv=uv)); obs = [o]
    solid = fabric("toile", color); tq = principled("cordon", "#00B8C4", .55); bump(tq, "wave", 700, .0003, .8, (1, 1, 1))
    lo = G[:26] * [1.006, 1, 1.02]; obs.append(own(mesh("fond", lo.reshape(-1, 3), grid_faces(26, n, wrap_v=True, flip=True), solid)))
    hi = G[-9:] * [1.01, 1, 1.02]; obs.append(own(mesh("coulisse", hi.reshape(-1, 3), grid_faces(9, n, wrap_v=True, flip=True), solid)))
    e = G[25] * [1.01, 1, 1.03]; obs.append(tube("gansse", e[::2], .0018, tq, 8, closed=True))
    for s in (-1, 1): obs.append(tube("cordon", smooth_path([(s * .050, .412, .030), (s * .095, .440, .020), (s * .150, .400, .030), (s * .188, .260, .045), (s * .186, .120, .040), (s * .160, .045, .022), (s * .142, .026, .008)], 120), .0034, tq, 14))
    for s in (-1, 1): obs.append(tube("noeud", smooth_path([(s * .142, .036, .010), (s * .150, .028, .016), (s * .143, .020, .010), (s * .136, .028, .002)], 30, closed=True), .0040, tq, 12, closed=True))
    obs.append(decal(obs[1], (0, .046, .1), (0, 0, 1), .105, logo("#ffffff"), lift=.0010))
    return obs, ("Y", -20)


TOUS = {"planche-natation": (planche, "#0099E6"), "pince-nez-bouchons": (pince_nez, "#00B8C4"), "tuba-frontal": (tuba, "#16191d"), "palmes-courtes-training": (palmes, "#00B8C4"),
        "maillot-homme-jammer": (jammer, "#0f2557"), "maillot-femme-une-piece": (une_piece, "#0099E6"), "sac-piscine-mesh": (sac, "#0f2557")}
