"""Le commerçant remplace la démonstration par ses propres produits."""
import io
import os
import shutil
import tempfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase, override_settings
from PIL import Image
from rest_framework.test import APIClient

from accounts.models import User
from catalog.models import Brand, Category, Product, ProductImage, Variant
from orders.models import Governorate, Promotion
from tryon.models import Model3D, Swimmer

from .factories import make_catalog, make_users, make_variant

MEDIA = tempfile.mkdtemp(prefix="aqua-test-media-")


def run(name, *args):
    with open(os.devnull, "w") as out:
        call_command(name, *args, stdout=out)


def phone_photo(size=(4000, 3000), orientation=6):
    """Photo de téléphone : grande, couchée, avec orientation EXIF et position GPS."""
    img = Image.new("RGB", size, "#1144aa")
    img.paste("#ff7700", (0, 0, size[0] // 4, size[1]))
    exif = Image.Exif()
    exif[0x0112] = orientation
    exif[0x010F] = "TelephoneTest"
    exif.get_ifd(0x8825)[1] = "N"
    buf = io.BytesIO()
    img.save(buf, "JPEG", exif=exif, quality=90)
    return buf.getvalue()


@override_settings(AQUA_DEMO_MODE=True)
class DemoStaysRemovedTests(TestCase):
    def setUp(self):
        run("seed_demo")
        self.client = APIClient()

    def test_deleted_demo_content_does_not_come_back(self):
        ProductImage.objects.filter(product__slug="lunettes-aero-pro").delete()
        Product.objects.filter(slug="bonnet-hydro").update(status="archived")
        Brand.objects.create(slug="ma-marque", name="Ma marque")
        Category.objects.create(slug="combinaisons", name="Combinaisons")
        Category.objects.filter(slug="tubas").update(slug="tubas-masques")
        User.objects.filter(email="client@aqua.demo").delete()
        run("seed_demo")
        self.assertFalse(ProductImage.objects.filter(product__slug="lunettes-aero-pro").exists())
        self.assertEqual(Product.objects.get(slug="bonnet-hydro").status, "archived")
        self.assertFalse(Category.objects.filter(slug="tubas").exists())
        self.assertFalse(User.objects.filter(email="client@aqua.demo").exists())
        run("seed_demo", "--force")
        self.assertTrue(ProductImage.objects.filter(product__slug="lunettes-aero-pro").exists())

    def test_own_product_comes_first_and_covers_its_category(self):
        category = Category.objects.get(slug="lunettes")
        p = Product.objects.create(slug="mes-lunettes", name="Mes lunettes", category=category, status="active",
                                   brand=Brand.objects.first())
        make_variant(p, "MOI-LUN-1", 59000, 3)
        ProductImage.objects.create(product=p, external_url="/media/products/moi.webp")
        first = self.client.get("/api/products?sort=nouveautes").json()["results"][:2]
        self.assertEqual([c["slug"] for c in first], ["mes-lunettes", "lunettes-aero-pro"])
        cats = {c["slug"]: c for c in self.client.get("/api/categories").json()}
        self.assertEqual(cats["lunettes"]["image"], "/media/products/moi.webp")
        self.assertEqual(cats["lunettes"]["productCount"], 4)

    def test_demo_flag_only_on_demo_products(self):
        p = Product.objects.create(slug="mes-lunettes", name="Mes lunettes", category=Category.objects.first(), brand=Brand.objects.first())
        # Article de démonstration transformé par le commerçant : même adresse, nouvelles références
        Variant.objects.filter(product__slug="tuba-frontal").update(sku="MOI-TUBA-1")
        self.client.force_authenticate(User.objects.get(email="admin@aqua.demo"))
        rows = {r["slug"]: r["demo"] for r in self.client.get("/api/admin/products").json()}
        self.assertFalse(rows[p.slug])
        self.assertFalse(rows["tuba-frontal"])
        self.assertTrue(rows["lunettes-aero-pro"])
        self.assertEqual(sum(rows.values()), 12)

    def test_retirer_demo_keeps_own_products(self):
        with self.assertRaises(CommandError):
            run("retirer_demo")  # aucun autre administrateur : on ne ferme pas la porte
        User.objects.create_superuser(email="moi@boutique.tn", password="Motdepasse-123")
        p = Product.objects.create(slug="mes-lunettes", name="Mes lunettes", category=Category.objects.first(),
                                   brand=Brand.objects.first(), status="active")
        make_variant(p, "MOI-LUN-1", 59000, 3)
        run("retirer_demo")
        self.assertEqual(list(Product.objects.filter(status="active").values_list("slug", flat=True)), ["mes-lunettes"])
        self.assertEqual(list(User.objects.values_list("email", flat=True)), ["moi@boutique.tn"])
        self.assertFalse(Promotion.objects.get(code="BIENVENUE10").active)
        run("seed_demo")
        self.assertEqual(Product.objects.filter(status="active").count(), 1)


class RealShopTests(TestCase):
    def test_empty_shop_gets_reference_data_without_fake_prices(self):
        run("init_boutique")
        self.assertEqual(Governorate.objects.count(), 24)
        self.assertFalse(Governorate.objects.filter(shipping_fee_millimes__isnull=False).exists())
        self.assertEqual(Model3D.objects.filter(published_version__isnull=False).count(), 6)
        self.assertEqual((Swimmer.objects.count(), Product.objects.count(), User.objects.count()), (1, 0, 0))
        Category.objects.filter(slug="sacs").delete()
        run("init_boutique")
        self.assertFalse(Category.objects.filter(slug="sacs").exists())

    @override_settings(AQUA_ENV="production")
    def test_production_refuses_public_demo_accounts(self):
        User.objects.create_user(email="admin@aqua.demo", password="aqua-admin-demo", role="admin")
        with self.assertRaises(CommandError):
            run("init_boutique")


@override_settings(MEDIA_ROOT=MEDIA)
class ProductPhotoTests(TestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(MEDIA, ignore_errors=True)

    def setUp(self):
        self.c = make_catalog()
        self.admin, _, _ = make_users()
        self.client = APIClient()
        self.client.force_authenticate(self.admin)
        self.url = f"/api/admin/products/{self.c['goggles'].pk}/images"

    def upload(self, data, **extra):
        return self.client.post(self.url, {"file": SimpleUploadedFile("photo.jpg", data), **extra}, format="multipart")

    def test_phone_photo_is_straightened_reduced_and_anonymised(self):
        r = self.upload(phone_photo())
        self.assertEqual(r.status_code, 201, r.content)
        image = ProductImage.objects.get(pk=r.json()["id"])
        self.assertTrue(image.file.name.endswith(".webp"))
        with Image.open(image.file.path) as img:
            self.assertEqual((img.format, img.size), ("WEBP", (1200, 1600)))  # redressée : portrait
            self.assertEqual(len(img.getexif()), 0)
            top, bottom = img.convert("RGB").getpixel((600, 100)), img.convert("RGB").getpixel((600, 1500))
        self.assertGreater(top[0], 200)     # la bande orange, à gauche du capteur, est bien en haut
        self.assertGreater(bottom[2], 140)

    def test_transparent_png_keeps_transparency(self):
        buf = io.BytesIO()
        Image.new("RGBA", (400, 400), (0, 0, 0, 0)).save(buf, "PNG")
        r = self.upload(buf.getvalue())
        with Image.open(ProductImage.objects.get(pk=r.json()["id"]).file.path) as img:
            self.assertEqual(img.convert("RGBA").getpixel((10, 10))[3], 0)

    def test_heic_and_garbage_refused(self):
        r = self.upload(b"\x00\x00\x00\x18ftypheic" + b"\x00" * 64)
        self.assertEqual(r.status_code, 400)
        self.assertIn("HEIC", r.json()["message"] if "message" in r.json() else str(r.json()))
        self.assertEqual(self.upload(b"\xff\xd8\xff" + b"\x00" * 64).status_code, 400)
        self.assertEqual(ProductImage.objects.count(), 0)

    def test_order_variant_and_alt(self):
        ids = [self.upload(phone_photo((300, 200), 1)).json()["id"] for _ in range(3)]
        r = self.client.patch(f"{self.url}/{ids[2]}", {"position": 0, "alt": "De face", "variantId": self.c["gv"].pk}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual([i["id"] for i in r.json()], [ids[2], ids[0], ids[1]])
        self.assertEqual((r.json()[0]["alt"], r.json()[0]["variantId"]), ("De face", self.c["gv"].pk))
        self.assertEqual(self.client.patch(f"{self.url}/{ids[0]}", {"variantId": self.c["cv"].pk}, format="json").status_code, 400)
        card = [c for c in self.client.get("/api/products").json()["results"] if c["slug"] == "lunettes-aero-pro"][0]
        self.assertEqual(card["image"], r.json()[0]["url"])
        self.client.force_authenticate(None)
        self.assertIn(self.client.patch(f"{self.url}/{ids[0]}", {"position": 0}, format="json").status_code, (401, 403))

    def test_every_product_is_reachable_beyond_24(self):
        for n in range(30):
            p = Product.objects.create(slug=f"article-{n}", name=f"Article {n:02}", category=self.c["goggles"].category,
                                       brand=self.c["goggles"].brand, status="active")
            make_variant(p, f"MOI-{n:03}", 10000 + n, 1)
        pages = [self.client.get(f"/api/products?page={n}").json() for n in (1, 2)]
        self.assertEqual([len(p["results"]) for p in pages], [24, 8])
        self.assertEqual(pages[0]["pageCount"], 2)
        self.assertEqual(self.client.get("/api/products?page=9").json()["page"], 2)
        self.assertEqual(len({c["slug"] for p in pages for c in p["results"]}), 32)
