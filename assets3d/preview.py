"""Planche de contrôle du nageur : W=420 N=32 AZ=0,35,90,180 OUT=dossier python preview.py [équipement.blend…]"""
import os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib.common import *
from lib.skin import skin_material
W = int(os.environ.get("W", 420)); N = int(os.environ.get("N", 32))
OUT = os.environ.get("OUT", "/tmp/preview")
bpy.ops.wm.open_mainfile(filepath=os.path.join(CACHE, "swimmer.blend"))
sw = bpy.data.objects["nageur"]; sw.data.materials.clear(); sw.data.materials.append(skin_material())
st = stage(); sw.parent = st
world((0.35, 0.62, 0.72), 0.5)
T = (0, -0.05, 0)
area((-0.55, 0.55, 0.9), T, 0.5, 11, (1, 0.95, 0.88)); area((0.9, 0.25, 0.35), T, 0.7, 5, (0.8, 0.95, 1)); area((0.3, 0.6, -0.9), T, 0.5, 12, (0.85, 0.97, 1))
cycles(N, W, int(W * 1.15))
for a in map(int, os.environ.get("AZ", "0,35,90,180").split(",")):
    r = math.radians(a)
    for o in [x for x in bpy.data.objects if x.type == "CAMERA"]: bpy.data.objects.remove(o)
    d = float(os.environ.get("D", 1.45))
    camera((d * math.sin(r), 0.02, d * math.cos(r)), (0, -0.045, 0), lens=110)
    render(f"{OUT}/az{a}.png")
