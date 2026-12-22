"""Panorama équirectangulaire du bassin (fond et lumière de la cabine)."""
import os, sys, math, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib.common import *
from lib import pool
W = int(os.environ.get("W", 2048)); N = int(os.environ.get("N", 48))
sc = reset(); YW = -0.195
pool.bassin(YW)
c = bpy.data.cameras.new("pano"); c.type = "PANO"
try: c.panorama_type = "EQUIRECTANGULAR"
except Exception: c.cycles.panorama_type = "EQUIRECTANGULAR"
o = bpy.data.objects.new("pano", c); o.location = B((0, 0.05, 0)); o.rotation_euler = (math.pi / 2, 0, 0); sc.collection.objects.link(o); sc.camera = o
cycles(N, W, W // 2, look_="AgX - Base Contrast"); sc.view_settings.exposure = float(os.environ.get("EV", 0))
sc.cycles.max_bounces = 8
t = time.time(); render(os.path.join(CACHE, "env.png")); print("env", round(time.time() - t, 1))
