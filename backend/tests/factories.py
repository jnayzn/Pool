import uuid

from accounts.models import User
from catalog import stock
from catalog.models import Brand, Category, Product, Variant
from orders.models import Governorate, Promotion
from tryon.fitting import default_settings
from tryon.models import Model3D, Swimmer
from tryon.services import create_procedural_version



def make_users():
    admin = User.objects.create_user(email="admin@test.tn", password="Admin-pass-123", role="admin", full_name="Admin")
    alice = User.objects.create_user(email="alice@test.tn", password="Alice-pass-123", full_name="Alice")
    bob = User.objects.create_user(email="bob@test.tn", password="Bob-pass-123", full_name="Bob")
    return admin, alice, bob


def make_variant(product, sku, price, qty, model=None, color="Turquoise", hex_="#00B8C4"):
    v = Variant.objects.create(product=product, sku=sku, color_name=color, color_hex=hex_, price_millimes=price, model=model)
    if qty:
        stock.adjust(v, qty, None, "Stock initial test")
    return v


def make_catalog(goggles_stock=10, cap_stock=10):
    Swimmer.objects.get_or_create(pk="nageur-reference", defaults={"name": "Nageur"})
    Governorate.objects.create(code="TUN", name="Tunis", shipping_fee_millimes=8000, lead_time_days="2–4")
    Governorate.objects.create(code="TAT", name="Tataouine", shipping_fee_millimes=None, lead_time_days="")
    Promotion.objects.create(code="BIENVENUE10", label="10 %", kind="percent", value=10, min_subtotal_millimes=100000)
    lunettes = Category.objects.create(slug="lunettes", name="Lunettes", sort=1)
    bonnets = Category.objects.create(slug="bonnets", name="Bonnets", sort=2)
    brand = Brand.objects.create(slug="aqua", name="AQUA")
    gm = Model3D.objects.create(name="Aero", slot="goggles", kind="procedural", procedural_key="goggles:aero")
    create_procedural_version(gm, "goggles:aero", default_settings("goggles"), status="published")
    cm = Model3D.objects.create(name="Hydro", slot="cap", kind="procedural", procedural_key="cap:hydro")
    create_procedural_version(cm, "cap:hydro", default_settings("cap"), status="published")
    gm.refresh_from_db()
    cm.refresh_from_db()
    goggles = Product.objects.create(slug="lunettes-aero-pro", name="Aero Pro", category=lunettes, brand=brand,
                                     status="active", try_on_slot="goggles", try_on_ready=True)
    cap = Product.objects.create(slug="bonnet-hydro", name="Hydro", category=bonnets, brand=brand,
                                 status="active", try_on_slot="cap", try_on_ready=True)
    gv = make_variant(goggles, "AQ-GOG-AERO-TUR", 89000, goggles_stock, gm)
    cv = make_variant(cap, "AQ-CAP-HYDR-MAR", 35000, cap_stock, cm, "Bleu marine", "#0f2557")
    return {"goggles": goggles, "cap": cap, "gv": gv, "cv": cv, "gm": gm, "cm": cm, "brand": brand, "lunettes": lunettes}


CUSTOMER = {
    "fullName": "Sami Ben Ali", "phone": "+216 20 123 456", "email": None, "governorateCode": "TUN",
    "city": "Tunis", "postalCode": "1000", "address": "12 rue de la Piscine",
}


def order_payload(items, total, gov="TUN", key=None, **extra):
    customer = dict(CUSTOMER, governorateCode=gov)
    body = {
        "idempotencyKey": key or str(uuid.uuid4()),
        "items": [{"variantId": v.pk, "quantity": q, "expectedUnitPriceMillimes": p} for v, q, p in items],
        "customer": customer, "promoCode": None, "paymentMethod": "cod", "expectedTotalMillimes": total,
    }
    body.update(extra)
    return body
