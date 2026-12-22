"""Lunettes de natation paramétriques, ajustées par lancer de rayons sur le visage scanné."""
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import ConvexHull
from .common import *

MM = 0.001
NT = 144

SPECS = {
    # Monture enveloppante d'entraînement, grand champ de vision
    "aero": dict(
        outline=[(-26, 0), (-24.5, 8), (-15, 14.5), (2, 17), (18, 15), (30, 8.5), (35, 0.5), (30, -8), (17, -15), (1, -17), (-14, -14), (-23.5, -8)],
        cx=36.5, cy=11.0, yaw=17, pitch=-3, ka=0.0065, kb=0.0035, dome=2.2,
        rim=4.6, rim_h=3.4, depth=5.0, gap=3.4, flare=2.4, gasket_slot="gasket",
        bridge=dict(h0=11, h1=5.2, t=3.4, arch=1.6, y=1.0, slot="frame"),
        side=dict(h0=17, h1=12.5, t=4.2, out=5.2), strap=dict(w=12.5, t=1.9, back=0.034, split=0, buckle="back", sleeve=True)),
    # Verres ovales classiques, jupe souple
    "classic": dict(
        outline=[(-22, 0), (-20, 9), (-11, 15.5), (2, 17.5), (15, 15.5), (24, 9), (27.5, 0), (24, -9.5), (14, -16), (1, -18), (-11, -15.5), (-20, -9)],
        cx=34.5, cy=10.0, yaw=11, pitch=-3, ka=0.004, kb=0.004, dome=2.8,
        rim=3.6, rim_h=2.6, depth=6.5, gap=4.2, flare=3.4, gasket_slot="gasket",
        bridge=dict(h0=7.5, h1=4.6, t=3.4, arch=2.6, y=2.5, slot="gasket"),
        side=dict(h0=12, h1=10.5, t=3.8, out=5.0), strap=dict(w=10.5, t=1.9, back=0.036, split=0, buckle="side", sleeve=False)),
    # Profil bas de compétition, verres miroir, double sangle
    "racer": dict(
        outline=[(-23, 1), (-20.5, 8), (-10, 12.2), (5, 13), (19, 10.2), (28.5, 4.5), (31, -1.5), (24, -8.5), (10, -12.5), (-4, -13), (-16, -10), (-22, -4.5)],
        cx=35.0, cy=10.5, yaw=20, pitch=-2, ka=0.009, kb=0.004, dome=1.5,
        rim=2.7, rim_h=2.0, depth=3.4, gap=2.4, flare=1.6, gasket_slot="gasket",
        bridge=dict(h0=6.5, h1=3.6, t=2.8, arch=1.0, y=1.0, slot="gasket"),
        side=dict(h0=10.5, h1=11.0, t=3.4, out=4.4), strap=dict(w=6.2, t=1.8, back=0.036, split=0.017, buckle="side", sleeve=False)),
}


def closed(pts, n):
    p = np.array(pts, float)
    q = np.vstack([p, p[:1]])
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1) ** 0.6)]
    cs = CubicSpline(d, q, bc_type="periodic")
    f = cs(np.linspace(0, d[-1], 4000))
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(f, axis=0), axis=1))]
    s = np.linspace(0, L[-1], n, endpoint=False)
    out = np.stack([np.interp(s, L, f[:, k]) for k in (0, 1)], 1)
    return out


def rounded_rect(w, h, r, k=5):
    """Contour fermé (x, y) d'un rectangle arrondi w × h."""
    r = min(r, w / 2 - 1e-6, h / 2 - 1e-6)
    P = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for a in np.radians(np.linspace(a0, a0 + 90, k)):
            P.append((cx + r * np.cos(a), cy + r * np.sin(a)))
    return np.array(P)


def loft(sections, name, mat, cap=True, closed_path=False):
    """sections : (n, m, 3), contour fermé."""
    G = np.asarray(sections)
    n, m = G.shape[:2]
    V = G.reshape(-1, 3)
    F = grid_faces(n, m, wrap_u=closed_path, wrap_v=True)
    if cap and not closed_path:
        F.append(tuple(range(m))); F.append(tuple((n - 1) * m + j for j in range(m))[::-1])
    o = mesh(name, V, F, mat)
    from .caps import fix_normals
    fix_normals(o)
    return o


class Eye:
    def __init__(s, spec, side, tree):
        S = s.S = spec
        s.side = side
        yaw, pit = np.radians(S["yaw"]), np.radians(S["pitch"])
        n = np.array([np.sin(yaw) * np.cos(pit), np.sin(pit), np.cos(yaw) * np.cos(pit)])
        ea = np.array([np.cos(yaw), 0, -np.sin(yaw)])
        eb = np.cross(n, ea)
        mir = np.array([side, 1, 1])
        s.n, s.ea, s.eb = n * mir, ea * mir, eb * mir
        s.c = np.array([side * S["cx"] * MM, S["cy"] * MM, 0.112])
        s.L = closed(S["outline"], NT)
        t = np.roll(s.L, -1, 0) - np.roll(s.L, 1, 0)
        t /= np.linalg.norm(t, axis=1)[:, None]
        s.o2 = np.stack([-t[:, 1], t[:, 0]], 1)
        if (s.o2 * s.L).sum() < 0:
            s.o2 = -s.o2
        s.fit(tree)

    def P(s, o, h):
        """o : décalage vers l'extérieur du contour (mm), h : hauteur (mm, + vers l'avant)."""
        o = np.broadcast_to(o, (NT,)); h = np.broadcast_to(h, (NT,))
        q = s.L + s.o2 * o[:, None]
        return s.at(q[:, 0], q[:, 1], h)

    def at(s, a, b, h):
        a, b, h = map(np.asarray, (a, b, h))
        z = h - s.S["ka"] * a ** 2 - s.S["kb"] * b ** 2
        return s.c + MM * (a[..., None] * s.ea + b[..., None] * s.eb + z[..., None] * s.n)

    def fit(s, tree):
        S = s.S
        fl = S["rim"] * 0.55 + S["flare"]
        for _ in range(3):
            q = s.P(fl, 0)
            hc = np.empty(NT)
            for i, p in enumerate(q):
                st = p + s.n * 0.03
                h = tree.ray_cast(Vector(st), Vector(-s.n), 0.09)
                hc[i] = 30 - h[3] / MM if h[0] else -30
            hc = np.clip(hc, -30, None)
            # recule / avance la coque pour laisser exactement l'espace de la jupe
            d = (hc.max() + S["depth"] + S["gap"])
            s.c = s.c + s.n * d * MM
        s.hc = np.minimum(gaussian_filter1d(hc - d, 1.6, mode="wrap") + 0.3, -S["depth"] - S["gap"] * 0.6)

    def build(s, mats, tag):
        S = s.S
        R, H, D = S["rim"], S["rim_h"], S["depth"]
        obs = []
        # monture : section arrondie balayée le long du contour
        prof = [(-1.1, -1.6), (-1.2, 0.2), (-0.9, H * 0.45), (-0.2, H * 0.72), (0.9, H * 0.82), (R * 0.45, H * 0.74), (R * 0.75, H * 0.45),
                (R * 0.94, 0.0), (R, -1.2), (R * 0.97, -D * 0.6), (R * 0.86, -D * 0.88), (R * 0.62, -D), (0.6, -D), (-0.6, -D + 0.6), (-1.0, -2.4)]
        # lissage de la section
        pr = closed(prof, 30)
        obs.append(loft([s.P(o, h) for o, h in pr], f"frame-{tag}", mats["frame"], closed_path=True))
        # jupe : de la monture jusqu'à la peau, lèvre évasée
        o0, fl = R * 0.55, R * 0.55 + S["flare"]
        rows = []
        hb = -D + 0.8
        for u in np.linspace(0, 1, 12):
            e = u ** 2.2
            rows.append(s.P(o0 + (fl - o0) * e - 0.9 * np.sin(np.pi * u) * (S["flare"] / 2.4), hb + (s.hc + 0.35 - hb) * u))
        lip = s.hc + 0.35
        rows += [s.P(fl + 0.55, lip + 0.15), s.P(fl + 0.7, lip - 0.35), s.P(fl + 0.35, lip - 0.75), s.P(fl - 0.5, lip - 0.7)]
        for u in np.linspace(1, 0, 10):
            e = u ** 2.2
            rows.append(s.P(o0 - 1.5 + (fl - o0 - 0.4) * e - 0.9 * np.sin(np.pi * u) * (S["flare"] / 2.4), hb + (lip - 0.4 - hb) * u))
        obs.append(loft(rows, f"gasket-{tag}", mats[S["gasket_slot"]], closed_path=True))
        # verre bombé
        rho = np.r_[0.02, np.linspace(0.1, 0.94, 14), 0.975, 1.0]
        cen = s.L.mean(0)
        rr = []
        edge = H * 0.28
        for r in rho:
            q = cen + (s.L - cen) * r
            q = q - s.o2 * 0.35 * r
            h = edge + S["dome"] * (1 - r ** 2.4)
            if r > 0.99: h = edge - 0.5
            rr.append(s.at(q[:, 0], q[:, 1], np.full(NT, h)))
        G = np.stack(rr)
        V = np.vstack([G.reshape(-1, 3), G[0].mean(0)])
        F = grid_faces(len(rr), NT, wrap_v=True) + [(len(V) - 1, (j + 1) % NT, j) for j in range(NT)]
        # UV planes (reflets / dégradé)
        uv = np.stack([(np.r_[np.concatenate([(cen + (s.L - cen) * r)[:, 0] for r in rho]), cen[0]] + 40) / 80,
                       (np.r_[np.concatenate([(cen + (s.L - cen) * r)[:, 1] for r in rho]), cen[1]] + 25) / 50], 1)
        o = mesh(f"lens-{tag}", V, F, mats["lens"], uv)
        from .caps import fix_normals
        fix_normals(o)
        # une surface ouverte : normale vers l'avant
        if np.dot(np.array(o.data.polygons[0].normal), s.n) < 0:
            o.data.flip_normals()
        obs.append(o)
        return obs

    def rim_point(s, extreme, o, h):
        i = int(np.argmin(s.L[:, 0]) if extreme == "in" else np.argmax(s.L[:, 0]))
        return s.P(o, h)[i]


def hermite(p0, t0, p1, t1, n):
    u = np.linspace(0, 1, n)[:, None]
    return (2 * u ** 3 - 3 * u ** 2 + 1) * p0 + (u ** 3 - 2 * u ** 2 + u) * t0 + (-2 * u ** 3 + 3 * u ** 2) * p1 + (u ** 3 - u ** 2) * t1


def unit(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def bridge(eyes, S, mats):
    b = S["bridge"]
    L, R = eyes
    pl = L.rim_point("in", S["rim"] * 0.35, -S["depth"] * 0.35) + np.array([0, b["y"] * MM, 0])
    pr = R.rim_point("in", S["rim"] * 0.35, -S["depth"] * 0.35) + np.array([0, b["y"] * MM, 0])
    n = 33
    u = np.linspace(-1, 1, n)
    mid = (pl + pr) / 2 + np.array([0, 0, b["arch"] * MM + 0.0015])
    C = np.array([mid + (pl - mid) * max(-x, 0) ** 1.0 * 1.0 if x < 0 else mid + (pr - mid) * x for x in u])
    C[:, 2] = mid[2] + ((pl[2] + pr[2]) / 2 - mid[2]) * np.abs(u) ** 2.2
    C = gaussian_filter1d(C, 1.5, axis=0, mode="nearest"); C[0], C[-1] = pl, pr
    T = unit(np.gradient(C, axis=0))
    up = np.array([0, 1.0, 0])
    secs = []
    for i, x in enumerate(u):
        h = b["h1"] + (b["h0"] - b["h1"]) * abs(x) ** 2.6
        t = b["t"] * (1 + 0.5 * abs(x) ** 3)
        N = unit(np.cross(T[i], up)); U = np.cross(N, T[i])
        q = rounded_rect(t, h, min(t, h) * 0.48)
        secs.append(C[i] + MM * (q[:, :1] * N + q[:, 1:] * U))
    return loft(secs, "bridge", mats[b["slot"]])


def radius_field(trees, phis, ys):
    """Rayon horizontal extérieur (depuis l'axe vertical) des obstacles, pour chaque azimut et hauteur."""
    out = np.zeros((len(phis), len(ys)))
    for i, p in enumerate(phis):
        d = Vector((np.sin(p), 0, np.cos(p)))
        for j, y in enumerate(np.atleast_1d(ys[i] if np.ndim(ys) == 2 else ys)):
            for t in trees:
                h = t.ray_cast(Vector((0, y, 0)) + d * 0.17, -d, 0.17)
                if h[0]:
                    out[i, j] = max(out[i, j], (h[0].x ** 2 + h[0].z ** 2) ** 0.5)
    return out


def hull_radius(phis, r, ends):
    """Tension : enveloppe convexe du chemin (la sangle ne suit pas les creux)."""
    pts = np.stack([r * np.sin(phis), r * np.cos(phis)], 1)
    P = np.vstack([ends[0], pts, ends[1]])
    # chemin ouvert : fermeture artificielle par l'avant, au centre
    P2 = np.vstack([P, [[0, 0.0]]])
    H = ConvexHull(P2)
    poly = P2[H.vertices]
    ang = np.arctan2(poly[:, 0], poly[:, 1]) % (2 * np.pi)
    o = np.argsort(ang); poly, ang = poly[o], ang[o]
    out = np.zeros(len(phis))
    m = len(poly)
    for i, p in enumerate(phis):
        d = np.array([np.sin(p), np.cos(p)])
        best = 0
        for k in range(m):
            a, b = poly[k], poly[(k + 1) % m]
            M = np.array([d, a - b]).T
            det = np.linalg.det(M)
            if abs(det) < 1e-12:
                continue
            t, v = np.linalg.solve(M, a)
            if -1e-6 <= v <= 1 + 1e-6 and t > best:
                best = t
        out[i] = best
    return out


def strap_path(tips, trees, w, t, y_back, y_off=0.0, n=170):
    """Bande tendue de la pointe gauche à la pointe droite en passant derrière la tête."""
    ph0 = np.arctan2(tips[0][0], tips[0][2]) % (2 * np.pi)
    ph1 = np.arctan2(tips[1][0], tips[1][2]) % (2 * np.pi)
    phis = np.linspace(ph0, ph1, n)
    yL, yR = tips[0][1], tips[1][1]
    a = np.clip((phis - ph0) / np.radians(75), 0, 1); b = np.clip((ph1 - phis) / np.radians(75), 0, 1)
    sm = lambda x: x * x * (3 - 2 * x)
    y = (yL + (y_back - yL) * sm(a)) * (phis <= np.pi) + (yR + (y_back - yR) * sm(b)) * (phis > np.pi)
    a2 = np.clip((phis - ph0 - 0.10) / np.radians(60), 0, 1); b2 = np.clip((ph1 - phis - 0.10) / np.radians(60), 0, 1)
    y = y + y_off * sm(np.minimum(a2, b2))
    hs = np.linspace(-0.5, 0.5, 7) * (w + 0.8) * MM
    ys = y[:, None] + hs
    r = radius_field(trees, phis, ys)
    ends = [np.array([p[0], p[2]]) for p in tips]
    rh = np.stack([hull_radius(phis, r[:, j], ends) for j in range(len(hs))], 1)
    # la sangle est plane dans sa largeur : droite r = m + k·h au-dessus de tous les points
    A = np.stack([np.ones_like(hs), hs], 1)
    co = np.linalg.lstsq(A, rh.T, rcond=None)[0]
    k = gaussian_filter1d(co[1], 5, mode="nearest"); k = np.clip(k, -0.6, 0.6)
    m = (rh - k[:, None] * hs).max(1)
    for _ in range(12):                              # lisse sans jamais repasser sous la surface
        m = np.maximum(m, gaussian_filter1d(m, 4, mode="nearest"))
    ease = sm(np.clip(np.minimum(phis - ph0, ph1 - phis) / 0.16, 0, 1))
    m = m + (0.0004 + t / 2 * MM)
    tr = np.where(phis <= np.pi, np.hypot(*ends[0]), np.hypot(*ends[1]))
    m = np.maximum(m, tr) * ease + tr * (1 - ease) if False else np.maximum(m * ease + tr * (1 - ease), rh.max(1) * 0 + m * ease + tr * (1 - ease))
    C = np.stack([m * np.sin(phis), y, m * np.cos(phis)], 1)
    T = unit(np.gradient(C, axis=0))
    rad = np.stack([np.sin(phis), np.zeros(n), np.cos(phis)], 1)
    U = unit(np.stack([k * np.sin(phis), np.ones(n), k * np.cos(phis)], 1))
    N = unit(np.cross(T, U)); N *= np.sign((N * rad).sum(1))[:, None]
    U = unit(np.cross(N, T)); U *= np.sign(U[:, 1])[:, None]
    return C, T, U, N


def resample(path, a, b, n):
    """Portion du chemin entre les abscisses a et b (m)."""
    C, T, U, N = path
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]
    q = np.linspace(a, b, n)
    f = lambda X: np.stack([np.interp(q, s, X[:, i]) for i in range(3)], 1)
    return f(C), unit(f(T)), unit(f(U)), unit(f(N)), s[-1]


def ribbon(path, w, t, name, mat, taper=False, lift=0.0, groove=True):
    C, T, U, N = path[:4]
    q = rounded_rect(t, w, t * 0.45)
    if groove:                                       # nervure centrale discrète
        pass
    secs = []
    n = len(C)
    for i in range(n):
        e = min(i, n - 1 - i)
        k = min(1, 0.55 + e * 0.15) if taper else 1
        secs.append(C[i] + N[i] * lift + MM * (q[:, :1] * N[i] + q[:, 1:] * k * U[i]))
    return loft(secs, name, mat)


def buckle(path, s0, w, t, mat, name, length=11.0, bar=True):
    """Passant : cadre arrondi posé sur la sangle, avec barrette centrale."""
    obs = []
    C, T, U, N, _ = resample(path, s0 - length / 2 * MM, s0 + length / 2 * MM, 15)
    mid = 7
    # cadre : anneau rectangulaire arrondi balayé
    ring = rounded_rect(length, w + 5.2, 2.6, k=7)
    secs = []
    m = len(ring)
    for i in range(m):
        x, y = ring[i]
        f = (x + length / 2) / length * 14
        i0 = int(np.clip(np.floor(f), 0, 13)); fr = f - i0
        c = C[i0] * (1 - fr) + C[i0 + 1] * fr; nn = unit(N[i0] * (1 - fr) + N[i0 + 1] * fr)
        u = unit(U[i0] * (1 - fr) + U[i0 + 1] * fr); tt = unit(T[i0] * (1 - fr) + T[i0 + 1] * fr)
        p = c + u * y * MM + nn * (t / 2 + 0.7) * MM
        d2 = ring[(i + 1) % m] - ring[i - 1]; d2 = d2 / np.linalg.norm(d2)
        out = tt * d2[1] - u * d2[0]
        sec = rounded_rect(2.3, 2.6, 0.95, k=4)
        secs.append(p + MM * (sec[:, :1] * out + sec[:, 1:] * nn))
    obs.append(loft(secs, name, mat, closed_path=True))
    if bar:
        for off in (-1.9, 1.9):
            f = int(round(7 + off / length * 14))
            sec = rounded_rect(1.7, 1.7, 0.7, k=4)
            pp = [C[f] + U[f] * v * MM + N[f] * (t / 2 + 0.9) * MM + MM * (sec[:, :1] * T[f] + sec[:, 1:] * N[f]) for v in np.linspace(-(w + 4) / 2, (w + 4) / 2, 7)]
            obs.append(loft(pp, name + "-bar", mat))
    return obs


def strip_patch(path, a, b, h, lift, mat, name, reverse):
    """Marquage le long de la sangle (UV 0-1, lisible de l'extérieur)."""
    C, T, U, N, _ = resample(path, a, b, 24)
    V, uv = [], []
    for i in range(24):
        for j in range(5):
            v = j / 4
            V.append(C[i] + U[i] * (v - 0.5) * h * MM + N[i] * lift * MM)
            uv.append((1 - i / 23 if reverse else i / 23, v))
    o = mesh(name, np.array(V), grid_faces(24, 5), mat, np.array(uv))
    if np.dot(np.array(o.data.polygons[0].normal), N[0]) < 0:
        o.data.flip_normals()
    return o


def build(kind, head, mats, straps):
    """head : arbre du visage nu. straps : {nom: [arbres d'obstacles]}. Renvoie (objets communs, {nom: objets})."""
    S = SPECS[kind]
    eyes = [Eye(S, 1, head), Eye(S, -1, head)]
    # coques symétriques en profondeur
    z = max(e.c[2] for e in eyes)
    common = []
    for e, tag in zip(eyes, "LR"):
        common += e.build(mats, tag)
    common.append(bridge(eyes, S, mats))
    # connecteurs latéraux
    sd, st = S["side"], S["strap"]
    tips, tang = [], []
    for e in eyes:
        p0 = e.rim_point("out", S["rim"] * 0.55, -S["depth"] * 0.45)
        y = p0[1] + 0.0015
        zt = p0[2] - 0.021
        h = head.ray_cast(Vector((e.side * 0.2, y, zt)), Vector((-e.side, 0, 0)), 0.2)
        xt = e.side * max(abs(h[0].x) + sd["out"] * MM, abs(p0[0]) + 0.004)
        p1 = np.array([xt, y, zt])
        d0 = unit(e.ea * 1.0 - e.n * 0.55)
        hb = head.ray_cast(Vector((e.side * 0.2, y + 0.002, zt - 0.02)), Vector((-e.side, 0, 0)), 0.2)
        d1 = unit(np.array([hb[0].x + e.side * 0.004 - xt, 0.0025, -0.02]))
        n = 26
        C = hermite(p0, d0 * 0.018, p1, d1 * 0.022, n)
        T = unit(np.gradient(C, axis=0))
        secs = []
        for i, u in enumerate(np.linspace(0, 1, n)):
            hh = sd["h1"] + (sd["h0"] - sd["h1"]) * (1 - u) ** 2
            if u > 0.93: hh *= 0.94
            tt = sd["t"] * (1.15 - 0.15 * u)
            N = unit(np.cross(T[i], np.array([0, 1.0, 0]))) * -e.side
            U = unit(np.cross(N, T[i])); U *= np.sign(U[1])
            q = rounded_rect(tt, hh, min(tt * 0.48, 2.2))
            secs.append(C[i] + MM * (q[:, :1] * N + q[:, 1:] * U))
        common.append(loft(secs, f"side-{'L' if e.side > 0 else 'R'}", mats["frame"]))
        tips.append(p1 - T[-1] * 0.0035)
        tang.append(T[-1])
    out = {}
    for name, trees in straps.items():
        obs = []
        w, t = st["w"], st["t"]
        offs = [0.0] if not st["split"] else [st["split"], -st["split"]]
        for bi, yo in enumerate(offs):
            tp = [p + np.array([0, np.sign(yo) * (w / 2 + 0.15) * MM if yo else 0, 0]) for p in tips]
            path = strap_path(tp, trees, w, t, st["back"], yo)
            tot = resample(path, 0, 0.01, 2)[4]
            obs.append(ribbon(path, w, t, "band", mats["strap"]))
            if st["buckle"] == "back" :
                for sg in (-1, 1):
                    c = tot / 2 + sg * 0.030
                    obs += buckle(path, c, w, t, mats["clip"], "buckle", bar=True)
                    a, b2 = sorted((c, c + sg * 0.030))
                    seg = resample(path, a, b2, 24)
                    obs.append(ribbon(seg, w * 0.94, t * 0.85, "tail", mats["strap"], taper=True, lift=(t * 0.95) * MM))
            if bi == 0 and not st["split"]:
                pass
            if st["buckle"] == "side":
                for c in (0.019, tot - 0.019):
                    obs += buckle(path, c, w, t, mats["clip"], "buckle", length=9.0, bar=True) if not st["split"] else buckle(path, c, w, t, mats["clip"], "buckle", length=7.0, bar=False)
            if not st["split"]:
                a0, a1 = (0.008, 0.040) if st["sleeve"] else (0.032, 0.056)
                for lf, (a, b2) in ((True, (a0, a1)), (False, (tot - a1, tot - a0))):
                    if st["sleeve"]:
                        seg = resample(path, a, b2, 26)
                        obs.append(ribbon(seg, w + 1.6, t + 1.5, "sleeve", mats["clip"]))
                    lh = (w - 1.0)
                    lw = min((b2 - a) - 0.004, lh * MM * 3.0)
                    c = (a + b2) / 2
                    # côté gauche du nageur : le texte se lit vers l'arrière ; côté droit : vers l'avant
                    obs.append(strip_patch(path, c - lw / 2, c + lw / 2, lw / 3.0 / MM, (t / 2 + (0.75 if st["sleeve"] else 0) + 0.12), mats["logo"], "logo", reverse=False))
        out[name] = obs
    return common, out
