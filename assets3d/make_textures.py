"""Textures de l'eau (normales et caustiques répétables, calculées) et fond de cabine flouté."""
import os, sys
import numpy as np
from PIL import Image, ImageEnhance, ImageFilter
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, "../frontend/public/models/aqua"); os.makedirs(OUT, exist_ok=True)
N = 1024
rng = np.random.default_rng(5)
y, x = np.mgrid[0:N, 0:N] / N * 2 * np.pi


def waves(kmin, kmax, n, slope):
    h = np.zeros((N, N))
    for _ in range(n):
        k = rng.integers(-kmax, kmax + 1, 2); m = np.hypot(*k)
        if m < kmin or m > kmax: continue
        h += np.sin(k[0] * x + k[1] * y + rng.uniform(0, 2 * np.pi)) / m ** slope
    return h / np.abs(h).max()


def grad(h):
    return (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * N / 2, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * N / 2


h = waves(3, 16, 420, 1.25)
gx, gy = grad(h); s = 0.55 / np.abs(gx).std() * 0.35
n = np.stack([-gx * s, -gy * s, np.ones_like(gx)], 2); n /= np.linalg.norm(n, axis=2)[..., None]
Image.fromarray(((n * .5 + .5) * 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS).save(os.path.join(OUT, "eau-normale.webp"), quality=88)
# caustiques : photons réfractés par une surface ondulée
h = waves(3, 9, 420, 0.9); gx, gy = grad(h)
f = 0.0165 / np.abs(gx).std()
acc = np.zeros((N, N))
for ox in (0, .5):
    for oy in (0, .5):
        px = ((np.arange(N)[None, :] + ox) / N + gx * f) % 1; py = ((np.arange(N)[:, None] + oy) / N + gy * f) % 1
        np.add.at(acc, ((py * N).astype(int) % N, (px * N).astype(int) % N), 1)
c = Image.fromarray(np.clip(acc / acc.mean() * 40, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.6))
c = np.asarray(c, float) / 255; c = np.clip((c - .13) / .55, 0, 1) ** 1.15
Image.fromarray((c * 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS).save(os.path.join(OUT, "caustiques.webp"), quality=80)
env = os.path.join(HERE, ".cache/env.png")
if os.path.exists(env):
    im = ImageEnhance.Contrast(ImageEnhance.Color(Image.open(env).convert("RGB")).enhance(1.75)).enhance(1.06); w, hh = im.size   # eau franchement turquoise
    pad = 128
    big = Image.new("RGB", (w + 2 * pad, hh)); big.paste(im, (pad, 0)); big.paste(im.crop((w - pad, 0, w, hh)), (0, 0)); big.paste(im.crop((0, 0, pad, hh)), (w + pad, 0))
    soft = big.filter(ImageFilter.GaussianBlur(3.2 * w / 2048)); im = soft.crop((pad, 0, w + pad, hh))
    im.save(os.path.join(OUT, "bassin.webp"), quality=82, method=6)
