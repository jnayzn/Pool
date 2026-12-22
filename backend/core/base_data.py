"""Données de référence communes à la démonstration et à la vraie boutique.

Rien de fictif ici : les 24 gouvernorats (sans tarif), le nageur, les modèles 3D livrés avec le site.
"""
import json
from functools import lru_cache
from pathlib import Path

from django.conf import settings

from orders.models import Governorate
from tryon.fitting import validate_fitting_settings
from tryon.models import Model3D, Swimmer
from tryon.services import create_procedural_version

SEED_FILE = Path(settings.BASE_DIR) / "seed" / "demo_catalog.json"
MODEL_NOTE = "Modèle AQUA livré avec le site (atelier assets3d)."
DEMO_ACCOUNTS = ("admin@aqua.demo", "client@aqua.demo")


def read_seed(path=SEED_FILE):
    return json.loads(Path(path).read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def demo_skus_by_slug():
    """Références des articles de démonstration, pour les distinguer de ceux du commerçant."""
    return {p["slug"]: {v["sku"] for v in p["variants"]} for p in read_seed()["products"]}


def is_demo_product(product, skus):
    """Un article de démonstration garde son adresse ET au moins une référence d'origine."""
    return bool(demo_skus_by_slug().get(product.slug, set()) & set(skus))


def ensure_swimmer(data):
    swimmer = data["swimmer"]
    Swimmer.objects.get_or_create(pk=swimmer["id"], defaults={"name": swimmer["name"]})
    return swimmer["id"]


def publish_builtin(model, spec, swimmer_id):
    fitting = validate_fitting_settings({
        "swimmerId": swimmer_id, "anchor": spec["anchor"], "position": [0, 0, 0], "rotationDeg": [0, 0, 0],
        "scale": 1, "materials": spec["materials"], "tintSlot": spec.get("tintSlot"),
    })
    create_procedural_version(model, spec["key"], fitting, notes=MODEL_NOTE, status="published",
                              license_text="Modèle AQUA, propriété du projet")
    model.refresh_from_db()


def ensure_models(data, swimmer_id):
    """Crée et publie les modèles 3D livrés avec le site ; ne touche pas à ceux qui existent."""
    out, created = {}, 0
    for spec in data["models"]:
        model, new = Model3D.objects.get_or_create(
            procedural_key=spec["key"], defaults={"name": spec["name"], "slot": spec["slot"], "kind": "procedural"})
        if not model.versions.exists():
            publish_builtin(model, spec, swimmer_id)
        out[spec["key"]] = model
        created += new
    return out, created


def ensure_governorates(data, fee=None, without=(), lead_time=""):
    """Sans tarif (`fee` absent), un gouvernorat bloque la commande tant que le commerçant ne l'a pas renseigné."""
    created = 0
    for code, name in data["governorates"]:
        _, new = Governorate.objects.get_or_create(code=code, defaults={
            "name": name, "shipping_fee_millimes": None if code in without else fee, "lead_time_days": lead_time})
        created += new
    return created
