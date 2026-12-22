"""Bonnets : membrane élastique tendue sur le crâne scanné (problème d'obstacle), oreilles comprimées."""
import os
import numpy as np
from mathutils import Vector
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter
from .common import *

NPSI, NS = 288, 120
TILT = np.radians(29)
AX = np.array([0, np.cos(TILT), -np.sin(TILT)])       # pôle incliné vers l'arrière
FW = np.array([0, np.sin(TILT), np.cos(TILT)])        # direction ψ = 0 (front)
RT = np.array([1.0, 0, 0])

# Bord du bonnet (y, z) côté gauche du nageur, du front à la nuque ; x est trouvé par projection.
EDGES = {
    "hydro": [(0.058, 0.112), (0.053, 0.085), (0.036, 0.060), (0.004, 0.043), (-0.033, 0.032), (-0.055, 0.010), (-0.064, -0.022), (-0.072, -0.055), (-0.080, -0.090)],
    "dome": [(0.055, 0.112), (0.050, 0.085), (0.034, 0.058), (0.004, 0.040), (-0.031, 0.029), (-0.053, 0.008), (-0.062, -0.022), (-0.070, -0.055), (-0.078, -0.090)],
    "lycra": [(0.064, 0.110), (0.058, 0.084), (0.040, 0.058), (0.008, 0.041), (-0.030, 0.031), (-0.053, 0.008), (-0.061, -0.022), (-0.068, -0.055), (-0.076, -0.090)],
}
THICK = {"hydro": 0.0011, "dome": 0.0015, "lycra": 0.0008}


def dirs(psi, th):
    return (np.sin(th)[..., None] * (np.cos(psi)[..., None] * FW + np.sin(psi)[..., None] * RT) + np.cos(th)[..., None] * AX)


def cast_radius(tree, D):
    """Rayon extérieur dans la direction D (depuis l'extérieur vers le centre)."""
    sh = D.shape[:-1]
    out = np.zeros(int(np.prod(sh)))
    for i, d in enumerate(D.reshape(-1, 3)):
        v = Vector(d)
        hit = tree.ray_cast(v * 0.155, -v, 0.155)  # départ entre la tête et les épaules
        out[i] = hit[0].length if hit[0] else 0.09
    return out.reshape(sh)


def edge_theta(kind, tree):
    pts = []
    for y, z in EDGES[kind]:
        # x : surface de la tête à cette hauteur et cette profondeur
        hit = tree.ray_cast(Vector((0.3, y, z)), Vector((-1, 0, 0)), 0.4)
        x = hit[0].x if hit[0] and y < 0.05 and abs(z) < 0.075 else 0.0
        if z > 0.075 and y >= 0.05:
            x = 0.0 if z > 0.1 else 0.052
        if z < -0.08:
            x = 0.0
        p = np.array([x, y, z])
        p /= np.linalg.norm(p)
        pts.append((np.arctan2(p @ RT, p @ FW), np.arccos(p @ AX)))
    pts = sorted(pts)
    ps = np.array([a for a, _ in pts]); th = np.array([b for _, b in pts])
    ps[0], ps[-1] = 0, np.pi
    full_ps = np.concatenate([ps, 2 * np.pi - ps[-2::-1]])
    full_th = np.concatenate([th, th[-2::-1]])
    full_th[-1] = full_th[0]
    cs = CubicSpline(full_ps, full_th, bc_type="periodic")
    # nuque : bord à hauteur régulière malgré le creux des trapèzes
    pg = np.linspace(0, 2 * np.pi, 145)[:-1]
    tg = cs(pg)
    y0, y1 = EDGES[kind][-3][0], EDGES[kind][-1][0]
    for i, a in enumerate(pg):
        k = np.clip((1.05 - abs(a - np.pi)) / 0.45, 0, 1); k = k * k * (3 - 2 * k)
        if k <= 0: continue
        yt = y0 + (y1 - y0) * np.clip(1 - abs(a - np.pi) / 1.05, 0, 1)
        # premier passage sous la hauteur voulue en descendant du sommet : jamais au-delà, sur le cou
        cand = np.linspace(1.2, 2.6, 141)
        D = dirs(np.full(len(cand), a), cand)
        yy = D[:, 1] * cast_radius(tree, D)
        below = np.nonzero(yy <= yt)[0]
        goal = cand[below[0]] if len(below) else tg[i]
        tg[i] = (1 - k) * tg[i] + k * goal
        if os.environ.get("TRACE") and i % 4 == 0: print("nuque", kind, round(a, 2), round(yt, 3), round(float(cs(a)), 2), round(float(goal), 2))
    tg = gaussian_filter(tg, 2.2, mode="wrap")
    return CubicSpline(np.r_[pg, 2 * np.pi], np.r_[tg, tg[0]], bc_type="periodic")


def ear_mask(P):
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    e = ((y + 0.012) / 0.044) ** 2 + ((z + 0.010) / 0.044) ** 2
    return (np.abs(x) > 0.05) & (e < 1)


def build_field(kind, tree):
    """Rayon extérieur r(ψ, s) de la peau du bonnet, sans épaisseur."""
    psi = np.arange(NPSI) / NPSI * 2 * np.pi
    s = np.linspace(0.004, 1, NS)
    the = edge_theta(kind, tree)(psi)
    PS, SS = np.meshgrid(psi, s, indexing="ij")
    TH = SS * the[:, None]
    D = dirs(PS, TH)
    r = cast_radius(tree, D)
    # tête sans oreilles : interpolation harmonique sous l'oreille, puis oreille comprimée à 30 %
    m = ear_mask(D * r[..., None])
    noear = r.copy()
    noear[m] = np.median(r[~m])
    for _ in range(1500):
        a = 0.25 * (np.roll(noear, 1, 0) + np.roll(noear, -1, 0) + np.pad(noear, ((0, 0), (1, 0)), "edge")[:, :-1] + np.pad(noear, ((0, 0), (0, 1)), "edge")[:, 1:])
        noear[m] = a[m]
    ear = np.clip(r - noear, 0, None) * m
    ear = gaussian_filter(ear, 5, mode=("wrap", "nearest")) * 0.42
    obs = noear + ear
    # membrane tendue : lissage au-dessus de l'obstacle
    R = obs + 0.0006
    lo = R.copy()
    dth = the.mean() / NS
    w = np.clip((dth / (np.maximum(np.sin(TH), 0.03) * (2 * np.pi / NPSI))) ** 2, 0.02, 6)
    for _ in range({"hydro": 260, "dome": 700, "lycra": 200}[kind]):
        up = np.pad(R, ((0, 0), (1, 0)), "edge")[:, :-1]; up[:, 0] = R[:, 0].mean()
        dn = np.pad(R, ((0, 0), (0, 1)), "edge")[:, 1:]
        avg = (up + dn + w * (np.roll(R, 1, 0) + np.roll(R, -1, 0))) / (2 + 2 * w)
        R = np.maximum(lo, avg - 2e-6)
    R = gaussian_filter(R, 1.5, mode=("wrap", "nearest"))
    R = np.maximum(R, lo)
    # l'ourlet élastique plaque le bonnet sur la peau
    k = np.clip((SS - 0.70) / 0.27, 0, 1); k = k * k * (3 - 2 * k)
    R = lo + (R - lo) * (1 - k)
    R = np.maximum(gaussian_filter(R, (2.5, 1.2), mode=("wrap", "nearest")), obs + 0.0003)
    return psi, s, TH, D, R


def wrinkles(kind, psi, s, D):
    """Relief propre à chaque matière (mètres, positif vers l'extérieur)."""
    PS, SS = np.meshgrid(psi, s, indexing="ij")
    if kind == "dome":
        return np.zeros_like(PS)
    rng = np.random.default_rng(7 if kind == "hydro" else 11)
    out = np.zeros_like(PS)
    if kind == "hydro":
        # plis de tension : partent du bord, près des tempes et de la nuque
        for _ in range(26):
            c = rng.choice([0.95, 1.35, 2.2, 2.7, 3.14]) + rng.normal(0, 0.22)
            c = c if rng.random() < 0.5 else 2 * np.pi - c
            wdt = rng.uniform(0.018, 0.04)
            sk = rng.normal(0, 0.35)
            dp = np.angle(np.exp(1j * (PS - c - sk * (1 - SS))))
            top = rng.uniform(0.45, 0.8)
            amp = rng.uniform(0.25, 0.65) * 1e-3
            env = np.clip((SS - top) / (1 - top), 0, 1) ** 1.2 * np.clip((1 - SS) / 0.05, 0, 1)
            out += amp * np.exp(-(dp / wdt) ** 2) * env
        n = gaussian_filter(rng.normal(size=PS.shape), 7, mode=("wrap", "nearest"))
        out += n / np.abs(n).max() * 0.00035
    else:
        n = gaussian_filter(rng.normal(size=PS.shape), (3, 9), mode=("wrap", "nearest"))
        out += n / np.abs(n).max() * 0.0005
        # coutures des trois panneaux
        X = D[..., 0]
        for x0 in (-0.33, 0.33):
            out += 0.0007 * np.exp(-((X - x0) / 0.012) ** 2) - 0.0005 * np.exp(-((X - x0) / 0.004) ** 2)
    return out


def shell_mesh(kind, tree, mats):
    psi, s, TH, D, R = build_field(kind, tree)
    t = THICK[kind]
    outer = R + t + wrinkles(kind, psi, s, D)
    Po = D * outer[..., None]
    Pi = D * (R - 0.0001)[..., None]
    # bord roulé
    e_in, e_out = Pi[:, -1], Po[:, -1]
    tang = Po[:, -1] - Po[:, -2]; tang /= np.linalg.norm(tang, axis=1)[:, None]
    nrm = D[:, -1]
    nrm = nrm - (nrm * tang).sum(1)[:, None] * tang; nrm /= np.linalg.norm(nrm, axis=1)[:, None]
    rb = {"hydro": 0.00115, "dome": 0.0013, "lycra": 0.0009}[kind]
    c = (e_in + e_out) / 2 + tang * rb * 0.4
    ring = [c + rb * (np.cos(a) * nrm + np.sin(a) * tang) for a in np.linspace(np.pi / 2 + 0.6, -np.pi / 2 - 0.6, 11)[::-1]] if False else \
           [c + rb * (np.cos(a) * nrm + np.sin(a) * tang) for a in np.linspace(-0.9, np.pi + 0.6, 13)]
    rows = [Po[:, j] for j in range(NS)] + ring + [Pi[:, NS - 1 - 3 * k] for k in range(1, 10)]
    G = np.stack(rows, 1)                     # (NPSI, rows, 3)
    nr = G.shape[1]
    # UV : projection azimutale équidistante (aucun pincement au sommet, aucune couture)
    the = TH[:, -1]
    tuv = np.concatenate([TH, the[:, None] * (1 + 0.004 * np.arange(1, nr - NS + 1))], 1)
    tm = the.max() * 1.10
    uv = 0.5 + 0.5 * tuv[..., None] / tm * np.stack([np.cos(psi), np.sin(psi)], 1)[:, None, :]
    uv = uv.reshape(-1, 2)
    V = G.reshape(-1, 3)
    F = grid_faces(NPSI, nr, wrap_u=True, flip=False)
    apex = len(V)
    V = np.vstack([V, Po[:, 0].mean(0)])
    uv = np.vstack([uv, [0.5, 0.5]])
    F += [(i * nr, apex, ((i + 1) % NPSI) * nr) for i in range(NPSI)]
    o = mesh(f"shell-{kind}", V, F, mats["shell"], uv)
    fix_normals(o)
    return o, dict(psi=psi, s=s, TH=TH, D=D, inner=R, outer=outer)


def fix_normals(o):
    """Normales vers l'extérieur."""
    import bmesh
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data); bm.free()


def patch(tree, center_dir, up, w, h, lift, mat, name, nu=40, nv=16, origin=(0, 0, 0)):
    """Marquage posé sur une surface : grille projetée, UV 0-1."""
    c = np.array(center_dir, float); c /= np.linalg.norm(c)
    up = np.array(up, float); up -= up @ c * c; up /= np.linalg.norm(up)
    rt = np.cross(up, c)
    og = np.array(origin, float)
    hit = tree.ray_cast(Vector(og + c * 0.4), Vector(-c), 0.5)
    p0 = np.array(hit[0])
    V, uv = [], []
    for i in range(nu):
        for j in range(nv):
            u, v = i / (nu - 1), j / (nv - 1)
            q = p0 + rt * (u - 0.5) * w + up * (v - 0.5) * h
            d = q - og; d /= np.linalg.norm(d)
            hh = tree.ray_cast(Vector(og + d * 0.4), Vector(-d), 0.5)
            V.append(np.array(hh[0]) + np.array(hh[1]) * lift if hh[0] else q)
            uv.append((u, v))
    V = np.array(V)
    o = mesh(name, V, grid_faces(nu, nv), mat, np.array(uv))
    return o
