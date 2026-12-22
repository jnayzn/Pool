"""Matières Cycles des équipements (mêmes noms d'emplacements que dans les GLB)."""
import os
import bpy
from .common import HERE, principled, bsdf, hex_lin
from .skin import droplets


def lum(h):
    r, g, b, _ = hex_lin(h)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def wet(m, layers=((210, 0.34, 0.0009), (480, 0.28, 0.0004)), keep=0.66):
    nt = m.node_tree; b = bsdf(m)
    n, mask, _ = droplets(nt, None, layers=layers, keep=keep)
    nt.links.new(n, b.inputs["Normal"])
    r = b.inputs["Roughness"].default_value
    mi = nt.nodes.new("ShaderNodeMix"); mi.data_type = "FLOAT"
    nt.links.new(mask, mi.inputs[0]); mi.inputs[2].default_value = r; mi.inputs[3].default_value = 0.03
    nt.links.new(mi.outputs[0], b.inputs["Roughness"])
    return m


def logo(color="#ffffff"):
    m = principled("logo", color, 0.45)
    nt = m.node_tree
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(os.path.join(HERE, "sources", "logo-aqua.png"), check_existing=True)
    t.extension = "CLIP"
    nt.links.new(t.outputs["Alpha"], bsdf(m).inputs["Alpha"])
    return m


def cap_set(kind, color, drops=True):
    if kind == "lycra":
        sh = principled("shell", color, 0.82, Sheen_Weight=0.5, Sheen_Roughness=0.4)
        nt = sh.node_tree; b = bsdf(sh)
        uv = nt.nodes.new("ShaderNodeTexCoord")
        w = nt.nodes.new("ShaderNodeTexWave"); w.inputs["Scale"].default_value = 430; w.bands_direction = "X"
        w2 = nt.nodes.new("ShaderNodeTexWave"); w2.inputs["Scale"].default_value = 330; w2.bands_direction = "Y"
        nt.links.new(uv.outputs["Object"], w.inputs["Vector"]); nt.links.new(uv.outputs["Object"], w2.inputs["Vector"])
        mx = nt.nodes.new("ShaderNodeMath"); mx.operation = "MULTIPLY"
        nt.links.new(w.outputs["Fac"] if "Fac" in w.outputs else w.outputs[1], mx.inputs[0]); nt.links.new(w2.outputs["Fac"] if "Fac" in w2.outputs else w2.outputs[1], mx.inputs[1])
        bu = nt.nodes.new("ShaderNodeBump"); bu.inputs["Strength"].default_value = 0.5; bu.inputs["Distance"].default_value = 0.0003
        nt.links.new(mx.outputs[0], bu.inputs["Height"]); nt.links.new(bu.outputs[0], b.inputs["Normal"])
    else:
        sh = principled("shell", color, 0.34 if kind == "hydro" else 0.2, Coat_Weight=0.25, Coat_Roughness=0.15)
        if drops:
            wet(sh)
    return {"shell": sh, "logo": logo("#071B41" if lum(color) > 0.45 else "#ffffff")}


LENS = {"aero": ("#0a1c33", 0.04, 0.85), "classic": ("#2b3138", 0.05, 0.55), "racer": None}
MIRROR = {"#ff7a1a": ("#ff8a1e", "#ff3d6e"), "#00B8C4": ("#19d3c5", "#2b6bff")}


def goggle_set(kind, color, drops=False):
    fr = principled("frame", color, 0.26, Coat_Weight=0.4, Coat_Roughness=0.08)
    st = principled("strap", color, 0.42)
    if kind == "racer":
        c0, c1 = MIRROR.get(color, ("#ff8a1e", "#ff3d6e"))
        le = principled("lens", c0, 0.03, 1.0)
        nt = le.node_tree
        uv = nt.nodes.new("ShaderNodeUVMap"); sp = nt.nodes.new("ShaderNodeSeparateXYZ"); nt.links.new(uv.outputs[0], sp.inputs[0])
        rp = nt.nodes.new("ShaderNodeValToRGB"); nt.links.new(sp.outputs["Y"], rp.inputs[0])
        rp.color_ramp.elements[0].position, rp.color_ramp.elements[1].position = 0.25, 0.78
        rp.color_ramp.elements[0].color, rp.color_ramp.elements[1].color = hex_lin(c1), hex_lin(c0)
        nt.links.new(rp.outputs[0], bsdf(le).inputs["Base Color"])
    else:
        c, r, me = LENS[kind]
        le = principled("lens", c, r, me)
    ga = principled("gasket", {"aero": "#0d3f52" if color == "#00B8C4" else "#15191e", "classic": "#15191e", "racer": "#15191e"}[kind], 0.45)
    cl = principled("clip", "#071B41" if color != "#1b1f24" else "#0c0e11", 0.33, Coat_Weight=0.3)
    if drops:
        for m in (fr, le, st):
            wet(m, keep=0.7)
    return {"frame": fr, "strap": st, "lens": le, "gasket": ga, "clip": cl, "logo": logo("#ffffff" if kind == "aero" or lum(color) < 0.45 else "#071B41")}
