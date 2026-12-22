"""Étalonnage de la texture de peau : teint hâlé, moins rosé, barbe et sourcils préservés."""
import os
import numpy as np
from PIL import Image, ImageFilter
from .common import SRC, CACHE


def graded_albedo():
    out = os.path.join(CACHE, "skin-albedo.png")
    im = Image.open(os.path.join(SRC, "albedo-2048.png")).convert("RGB")
    a = np.asarray(im, np.float32) / 255
    lum = a @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    # variation basse fréquence (rougeurs, crâne grisé) atténuée, haute fréquence (pores, poils) conservée
    low = np.asarray(im.filter(ImageFilter.GaussianBlur(70)), np.float32) / 255
    tan = np.array([0.700, 0.478, 0.352], np.float32)          # teint cible (sRGB)
    lowl = (low @ np.array([0.2126, 0.7152, 0.0722], np.float32))[..., None]
    base = tan * (0.55 + 0.45 * lowl / 0.68)
    detail = a / np.maximum(low, 1e-3)
    hh, ww = lum.shape
    gy, gx = np.mgrid[0:hh, 0:ww] / np.float32(hh)
    beard = np.exp(-(((gx - 0.5) / 0.17) ** 4 + ((gy - 0.43) / 0.17) ** 4))[..., None]
    dl = (detail @ np.array([0.2126, 0.7152, 0.0722], np.float32))[..., None]
    detail = 0.62 * dl + 0.38 * detail                           # lèvres et rougeurs désaturées
    detail = 1 + (detail - 1) * (1.10 + 0.32 * beard)            # barbe, sourcils et grain plus lisibles
    # buste : gros grains de beauté adoucis (le visage garde sa barbe et ses sourcils)
    h, w = lum.shape
    yy, xx = np.mgrid[0:h, 0:w] / np.float32(h)
    body = np.clip((0.27 - yy) / 0.05, 0, 1) + np.clip((np.abs(xx - 0.5) - 0.20) / 0.04, 0, 1)
    body = np.clip(body, 0, 1)[..., None]
    detail = np.maximum(detail, 0.42)
    detail = np.where(detail < 1, detail * (1 - body) + np.maximum(detail, 0.9 + 0.1 * detail) * body, detail)
    chroma = (low / np.maximum(lowl, 1e-3))
    chroma = 1 + (chroma / chroma.mean((0, 1)) - 1) * 0.40
    g = np.clip(base * chroma * detail, 0, 1)
    Image.fromarray((g * 255).astype(np.uint8)).save(out)
    return out


def skin_material(wet=1.0):
    """Peau Cycles : diffusion sous-cutanée, pores, film d'eau irrégulier."""
    import bpy
    from .common import principled, bsdf
    m = principled("skin-render", rough=0.42)
    nt = m.node_tree
    b = bsdf(m)

    def img(name, data):
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = bpy.data.images.load(os.path.join(CACHE, name), check_existing=True)
        if data:
            n.image.colorspace_settings.name = "Non-Color"
        return n

    al = img("skin-albedo.png", False)
    nt.links.new(al.outputs[0], b.inputs["Base Color"])
    b.inputs["Subsurface Weight"].default_value = 0.22
    b.inputs["Subsurface Radius"].default_value = (1.0, 0.35, 0.18)
    b.inputs["Subsurface Scale"].default_value = 0.004
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nm.inputs["Strength"].default_value = 1.0
    nt.links.new(img("skin-normal.png", True).outputs[0], nm.inputs["Color"])
    prev, mask_out, tc = droplets(nt, nm.outputs[0], wet=wet)
    nt.links.new(prev, b.inputs["Normal"])
    # film d'eau : rugosité qui varie par plages, très lisse sur les gouttes
    no = nt.nodes.new("ShaderNodeTexNoise"); no.inputs["Scale"].default_value = 22; no.inputs["Detail"].default_value = 4
    nt.links.new(tc.outputs["Object"], no.inputs["Vector"])
    mr = nt.nodes.new("ShaderNodeMapRange"); mr.inputs["From Min"].default_value = 0.35; mr.inputs["From Max"].default_value = 0.65
    mr.inputs["To Min"].default_value = 0.33; mr.inputs["To Max"].default_value = 0.50
    nt.links.new(no.outputs[0], mr.inputs["Value"])
    mi = nt.nodes.new("ShaderNodeMix"); mi.data_type = "FLOAT"
    nt.links.new(mask_out, mi.inputs[0]); nt.links.new(mr.outputs[0], mi.inputs[2]); mi.inputs[3].default_value = 0.05
    nt.links.new(mi.outputs[0], b.inputs["Roughness"])
    return m


def droplets(nt, normal, wet=1.0, layers=((260, 0.30, 0.0007), (560, 0.26, 0.00035)), keep=0.62):
    """Gouttes d'eau : voronoï en espace objet, plusieurs tailles. Renvoie (normale, masque, coordonnées)."""
    tc = nt.nodes.new("ShaderNodeTexCoord")
    prev, mask = normal, None

    def math(op, a=None, b=None, clamp=False):
        n = nt.nodes.new("ShaderNodeMath"); n.operation = op; n.use_clamp = clamp
        for k, v in enumerate((a, b)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[k].default_value = v
            else: nt.links.new(v, n.inputs[k])
        return n.outputs[0]
    for scale, thr, dist in layers:
        v = nt.nodes.new("ShaderNodeTexVoronoi"); v.inputs["Scale"].default_value = scale
        nt.links.new(tc.outputs["Object"], v.inputs["Vector"])
        sep = nt.nodes.new("ShaderNodeSeparateColor"); nt.links.new(v.outputs["Color"], sep.inputs[0])
        q = math("DIVIDE", v.outputs["Distance"], math("MULTIPLY", sep.outputs[0], thr))
        h = math("POWER", math("SUBTRACT", 1.0, math("MULTIPLY", q, q), clamp=True), 0.5)
        h = math("MULTIPLY", h, math("GREATER_THAN", sep.outputs[1], keep))
        bu = nt.nodes.new("ShaderNodeBump"); bu.inputs["Strength"].default_value = 0.85 * wet; bu.inputs["Distance"].default_value = dist
        nt.links.new(h, bu.inputs["Height"])
        if prev is not None: nt.links.new(prev, bu.inputs["Normal"])
        prev = bu.outputs[0]
        mask = h if mask is None else math("MAXIMUM", mask, h)
    return prev, mask, tc
