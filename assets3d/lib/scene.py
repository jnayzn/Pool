"""Habille le nageur (ou isole un produit) à partir de .cache/equipment.blend, avec les matières Cycles."""
import os
import bpy
from .common import CACHE, stage, set_verts, verts
from .materials import cap_set, goggle_set
from .skin import skin_material


def assign(o, mats):
    for i, s in enumerate(o.material_slots):
        n = s.material.name.split(".")[0]
        if n in mats:
            o.material_slots[i].material = mats[n]


def open_scene():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(CACHE, "equipment.blend"))
    st = stage()
    for o in bpy.data.objects:
        if o.type == "MESH" or o.name.startswith("root-"):
            if o.parent is None:
                o.parent = st
            o.hide_render = True
    from .common import EYES
    for g in ("aero", "classic", "racer"):
        bpy.data.objects[f"root-{g}"].location = EYES
    return st


def show_swimmer(cap):
    sw = bpy.data.objects["nageur"]
    sw.hide_render = False
    sw.visible_glossy = False            # pas de reflet de peau sur le bonnet
    sw.data.materials.clear(); sw.data.materials.append(skin_material())
    sw.data.shape_keys.key_blocks["sous-bonnet"].value = 1.0 if cap else 0.0
    return sw


def show_cap(kind, color, drops=True):
    o = bpy.data.objects[f"cap-{kind}"]; o.hide_render = False
    assign(o, cap_set(kind, color, drops))
    return o


def show_goggles(kind, color, strap="none", drops=False):
    m = goggle_set(kind, color, drops)
    obs = [bpy.data.objects[f"goggles-{kind}"], bpy.data.objects[f"{kind}|{strap}"]]
    for o in obs:
        o.hide_render = False
        assign(o, m)
    return obs
