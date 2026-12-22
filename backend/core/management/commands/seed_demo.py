"""Charge le catalogue de démonstration (seed/demo_catalog.json).

Idempotent : ne crée que ce qui manque, ne réécrit jamais les données existantes (stock,
prix, tarifs modifiés par un administrateur sont conservés). Seule exception : les anciens visuels
provisoires (illustrations /demo/*.svg, modèles 3D « temporaires ») sont remplacés par les visuels actuels.
Refuse de s'exécuter hors mode démo.
"""
import json
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from accounts.models import User
from catalog import stock
from catalog.models import Brand, Category, Product, ProductImage, Variant
from core.utils import demo_mode
from orders.models import Governorate, Promotion
from tryon.fitting import validate_fitting_settings
from tryon.models import Compatibility, Model3D, Swimmer
from tryon.services import create_procedural_version

DEFAULT_FILE = Path(settings.BASE_DIR) / "seed" / "demo_catalog.json"
PLACEHOLDER_NOTE = "Placeholder procédural de démonstration"  # versions 3D provisoires des premières bases de démo
MODEL_NOTE = "Modèle AQUA livré avec le site (atelier assets3d)."
DEV_ADMIN_PASSWORD = "aqua-admin-demo"
DEV_CUSTOMER_PASSWORD = "aqua-client-demo"


class Command(BaseCommand):
    help = "Charge les données de démonstration (uniquement si AQUA_DEMO_MODE=1)."

    def add_arguments(self, parser):
        parser.add_argument("--file", default=str(DEFAULT_FILE))
        parser.add_argument("--reset-passwords", action="store_true", help="Réapplique les mots de passe des comptes démo.")

    def handle(self, *args, **opts):
        if not demo_mode():
            raise CommandError("Refus : seed_demo ne s'exécute qu'avec AQUA_DEMO_MODE=1 (jamais en production).")
        data = json.loads(Path(opts["file"]).read_text(encoding="utf-8"))
        with transaction.atomic():
            counts = self._seed(data, opts["reset_passwords"])
        self.stdout.write(self.style.SUCCESS("Données de démonstration prêtes : " + ", ".join(f"{k}={v}" for k, v in counts.items())))

    @staticmethod
    def _images(product, p, model):
        """Visuels du produit ; ne touche jamais aux photos ajoutées depuis l'administration."""
        product.images.filter(external_url__startswith="/demo/").delete()
        if product.images.exists():
            return
        base = "/images/produits"
        if not model:
            ProductImage.objects.create(product=product, external_url=f"{base}/{p['slug']}.webp", alt=p["name"], sort=0)
            return
        for index, v in enumerate(p["variants"]):
            variant = Variant.objects.get(sku=v["sku"])
            for offset, suffix, legend in ((0, "", ""), (1, "-porte", ", porté par un nageur")):
                ProductImage.objects.create(product=product, variant=variant, sort=index * 2 + offset,
                                            external_url=f"{base}/{v['sku'].lower()}{suffix}.webp",
                                            alt=f"{p['name']} {v['colorName'].lower()}{legend}")

    def _seed(self, data, reset_passwords):
        created = {"categories": 0, "brands": 0, "models": 0, "products": 0, "variants": 0, "governorates": 0}
        swimmer = data.get("swimmer", {"id": "nageur-reference", "name": "Nageur de référence"})
        Swimmer.objects.get_or_create(pk=swimmer["id"], defaults={"name": swimmer["name"]})

        for c in data["categories"]:
            _, new = Category.objects.get_or_create(slug=c["slug"], defaults={"name": c["name"], "sort": c.get("sort", 0)})
            created["categories"] += new
        for b in data["brands"]:
            _, new = Brand.objects.get_or_create(slug=b["slug"], defaults={"name": b["name"]})
            created["brands"] += new

        models_by_key = {}
        for m in data["models"]:
            model, new = Model3D.objects.get_or_create(
                procedural_key=m["key"], defaults={"name": m["name"], "slot": m["slot"], "kind": "procedural"}
            )
            created["models"] += new
            published = model.published_version
            if not model.versions.exists() or (published and published.notes.startswith(PLACEHOLDER_NOTE)):
                if model.name.endswith(" (temporaire)"):
                    model.name = m["name"]
                    model.save(update_fields=["name"])
                fitting = validate_fitting_settings({
                    "swimmerId": swimmer["id"], "anchor": m["anchor"], "position": [0, 0, 0], "rotationDeg": [0, 0, 0],
                    "scale": 1, "materials": m["materials"], "tintSlot": m.get("tintSlot"),
                })
                create_procedural_version(model, m["key"], fitting, notes=MODEL_NOTE, status="published",
                                          license_text="Modèle AQUA, propriété du projet")
                model.refresh_from_db()
            models_by_key[m["key"]] = model

        for p in data["products"]:
            model = models_by_key.get(p.get("model"))
            product, new = Product.objects.get_or_create(slug=p["slug"], defaults={
                "name": p["name"], "short_description": p.get("shortDescription", ""), "description": p.get("description", ""),
                "material": p.get("material", ""), "dimensions": p.get("dimensions", ""), "care": p.get("care", ""),
                "size_guide": p.get("sizeGuide", ""), "status": Product.STATUS_ACTIVE,
                "category": Category.objects.get(slug=p["category"]), "brand": Brand.objects.get(slug=p["brand"]),
                "try_on_slot": p.get("tryOnSlot"), "try_on_ready": bool(model), "tags": p.get("tags", []),
            })
            created["products"] += new
            for index, v in enumerate(p["variants"]):
                variant, vnew = Variant.objects.get_or_create(sku=v["sku"], defaults={
                    "product": product, "color_name": v["colorName"], "color_hex": v["colorHex"], "size": v.get("size", ""),
                    "price_millimes": v["price"], "compare_at_millimes": v.get("compareAt"), "model": model, "sort": index,
                })
                created["variants"] += vnew
                if vnew and v.get("stock"):
                    locked = Variant.objects.select_for_update().get(pk=variant.pk)
                    stock.adjust(locked, v["stock"], None, "Stock initial (démonstration)")
            self._images(product, p, model)

        shipping = data["shipping"]
        without = set(shipping.get("withoutRate", []))
        for code, name in data["governorates"]:
            _, new = Governorate.objects.get_or_create(code=code, defaults={
                "name": name, "shipping_fee_millimes": None if code in without else shipping["defaultFeeMillimes"],
                "lead_time_days": shipping.get("leadTimeDays", ""),
            })
            created["governorates"] += new

        for promo in data.get("promotions", []):
            label = f"{promo['value']} % de remise" if promo["kind"] == "percent" else "Remise"
            Promotion.objects.get_or_create(code=promo["code"].upper(), defaults={
                "label": f"{label} dès {promo.get('minSubtotalMillimes', 0) // 1000} DT d'achats",
                "kind": promo["kind"], "value": promo["value"], "min_subtotal_millimes": promo.get("minSubtotalMillimes", 0),
            })

        for pair in data.get("compatibilityDisabled", []):
            g, c = models_by_key.get(pair[0]), models_by_key.get(pair[1])
            if g and c:
                Compatibility.objects.get_or_create(goggles_model=g, cap_model=c,
                                                    defaults={"status": "disabled", "note": pair[2] if len(pair) > 2 else ""})

        admin_pw = settings.AQUA_DEMO_ADMIN_PASSWORD or DEV_ADMIN_PASSWORD
        customer_pw = settings.AQUA_DEMO_CUSTOMER_PASSWORD or DEV_CUSTOMER_PASSWORD
        for email, pw, role, name in (
            ("admin@aqua.demo", admin_pw, User.ROLE_ADMIN, "Admin Démo"),
            ("client@aqua.demo", customer_pw, User.ROLE_CUSTOMER, "Client Démo"),
        ):
            user = User.objects.filter(email=email).first()
            if user is None:
                is_admin = role == User.ROLE_ADMIN
                User.objects.create_user(email=email, password=pw, role=role, full_name=name, phone="+216 20 123 456",
                                         is_staff=is_admin, is_superuser=is_admin)
            elif reset_passwords:
                user.set_password(pw)
                user.save(update_fields=["password"])
        return created
