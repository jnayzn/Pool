"""Charge le catalogue de démonstration (seed/demo_catalog.json).

Une seule fois par base : aux démarrages suivants, rien n'est recréé. Un article, une photo ou un compte
de démonstration supprimé par le commerçant ne revient donc pas. `--force` recharge ce qui manque.
Une base créée avant ce marqueur reçoit seulement la mise à jour de ses anciens visuels provisoires.
Refuse de s'exécuter hors mode démo.
"""
from datetime import timedelta

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from accounts.models import User
from catalog import stock
from catalog.models import Brand, Category, Product, ProductImage, Variant
from core.base_data import SEED_FILE, ensure_governorates, ensure_models, ensure_swimmer, publish_builtin, read_seed
from core.models import AuditLog
from core.utils import demo_mode
from orders.models import Promotion
from tryon.models import Compatibility, Model3D

PLACEHOLDER_NOTE = "Placeholder procédural de démonstration"  # versions 3D provisoires des premières bases de démo
MARKER = "demo.loaded"
DEV_ADMIN_PASSWORD = "aqua-admin-demo"
DEV_CUSTOMER_PASSWORD = "aqua-client-demo"


class Command(BaseCommand):
    help = "Charge les données de démonstration (uniquement si AQUA_DEMO_MODE=1)."

    def add_arguments(self, parser):
        parser.add_argument("--file", default=str(SEED_FILE))
        parser.add_argument("--force", action="store_true", help="Recrée les données de démonstration manquantes.")
        parser.add_argument("--reset-passwords", action="store_true", help="Réapplique les mots de passe des comptes démo.")

    def handle(self, *args, **opts):
        if not demo_mode():
            raise CommandError("Refus : seed_demo ne s'exécute qu'avec AQUA_DEMO_MODE=1 (jamais en production).")
        data = read_seed(opts["file"])
        with transaction.atomic():
            if not opts["force"] and AuditLog.objects.filter(action=MARKER).exists():
                message = "Données de démonstration déjà chargées : rien n'est recréé."
            elif not opts["force"] and (Product.objects.exists() or Category.objects.exists()):
                self._refresh_visuals(data)
                message = "Visuels de démonstration mis à jour."
            else:
                counts = self._seed(data)
                message = "Données de démonstration prêtes : " + ", ".join(f"{k}={v}" for k, v in counts.items())
            if opts["reset_passwords"]:
                self._accounts(reset=True)
            if not AuditLog.objects.filter(action=MARKER).exists():
                AuditLog.objects.create(action=MARKER, target_type="Catalogue", target_id="demo", target_label="Démonstration")
        self.stdout.write(self.style.SUCCESS(message))

    @staticmethod
    def _images(product, p):
        base = "/images/produits"
        if not p.get("model"):
            ProductImage.objects.create(product=product, external_url=f"{base}/{p['slug']}.webp", alt=p["name"], sort=0)
            return
        for index, v in enumerate(p["variants"]):
            variant = Variant.objects.get(sku=v["sku"])
            for offset, suffix, legend in ((0, "", ""), (1, "-porte", ", porté par un nageur")):
                ProductImage.objects.create(product=product, variant=variant, sort=index * 2 + offset,
                                            external_url=f"{base}/{v['sku'].lower()}{suffix}.webp",
                                            alt=f"{p['name']} {v['colorName'].lower()}{legend}")

    def _refresh_visuals(self, data):
        """Anciennes bases : remplace les illustrations /demo/*.svg et les modèles 3D provisoires, rien d'autre."""
        swimmer_id = ensure_swimmer(data)
        for spec in data["models"]:
            model = Model3D.objects.filter(procedural_key=spec["key"]).first()
            published = model.published_version if model else None
            if published and published.notes.startswith(PLACEHOLDER_NOTE):
                if model.name.endswith(" (temporaire)"):
                    model.name = spec["name"]
                    model.save(update_fields=["name"])
                publish_builtin(model, spec, swimmer_id)
        for p in data["products"]:
            product = Product.objects.filter(slug=p["slug"]).first()
            if product and product.images.filter(external_url__startswith="/demo/").exists():
                product.images.filter(external_url__startswith="/demo/").delete()
                if not product.images.exists() and Variant.objects.filter(sku__in=[v["sku"] for v in p["variants"]]).count() == len(p["variants"]):
                    self._images(product, p)
        self._dates(data)

    @staticmethod
    def _dates(data):
        """Échelonne les dates de création : les articles du commerçant, plus récents, passent devant."""
        now = timezone.now()
        for index, p in enumerate(data["products"]):
            Product.objects.filter(slug=p["slug"]).update(created_at=now - timedelta(minutes=index + 1))

    def _seed(self, data):
        created = {"categories": 0, "brands": 0, "models": 0, "products": 0, "variants": 0, "governorates": 0}
        swimmer_id = ensure_swimmer(data)

        for c in data["categories"]:
            _, new = Category.objects.get_or_create(slug=c["slug"], defaults={"name": c["name"], "sort": c.get("sort", 0)})
            created["categories"] += new
        for b in data["brands"]:
            _, new = Brand.objects.get_or_create(slug=b["slug"], defaults={"name": b["name"]})
            created["brands"] += new
        models_by_key, created["models"] = ensure_models(data, swimmer_id)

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
            if not product.images.exists():
                self._images(product, p)
        self._dates(data)

        shipping = data["shipping"]
        created["governorates"] = ensure_governorates(data, fee=shipping["defaultFeeMillimes"],
                                                      without=set(shipping.get("withoutRate", [])),
                                                      lead_time=shipping.get("leadTimeDays", ""))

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

        self._accounts()
        return created

    @staticmethod
    def _accounts(reset=False):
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
            elif reset:
                user.set_password(pw)
                user.save(update_fields=["password"])
