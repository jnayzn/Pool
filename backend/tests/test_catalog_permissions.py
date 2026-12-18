from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from catalog.models import Product, Variant
from orders.models import Order

from .factories import make_catalog, make_users, make_variant, order_payload


class CatalogTests(TestCase):
    def setUp(self):
        self.c = make_catalog()
        self.admin, self.alice, _ = make_users()
        self.client = APIClient()

    def test_listing_and_facets(self):
        d = self.client.get("/api/products").json()
        self.assertEqual(d["count"], 2)
        self.assertEqual(d["pageSize"], 24)
        card = [r for r in d["results"] if r["slug"] == "lunettes-aero-pro"][0]
        self.assertEqual(card["priceFromMillimes"], 89000)
        self.assertTrue(card["tryOnReady"])
        self.assertEqual(card["tryOnSlot"], "goggles")
        self.assertEqual(d["facets"]["price"], {"min": 35000, "max": 89000})
        self.assertEqual(self.client.get("/api/products?category=bonnets").json()["count"], 1)
        self.assertEqual(self.client.get("/api/products?maxPrice=50000").json()["results"][0]["slug"], "bonnet-hydro")
        self.assertEqual(self.client.get("/api/products?sort=prix_desc").json()["results"][0]["slug"], "lunettes-aero-pro")
        self.assertEqual(self.client.get("/api/products?q=aero").json()["count"], 1)
        self.assertEqual(self.client.get("/api/products?color=bleu%20marine").json()["count"], 1)

    def test_draft_product_invisible_publicly(self):
        Product.objects.filter(pk=self.c["goggles"].pk).update(status="draft")
        self.assertEqual(self.client.get("/api/products/lunettes-aero-pro").status_code, 404)
        self.assertEqual(self.client.get("/api/products").json()["count"], 1)
        self.assertEqual(len(self.client.get("/api/tryon/catalog").json()["goggles"]), 0)
        self.client.force_authenticate(self.admin)
        r = self.client.get("/api/products/lunettes-aero-pro")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["status"], "draft")

    def test_archived_variant_disappears_but_old_order_intact(self):
        extra = make_variant(self.c["goggles"], "AQ-GOG-AERO-NOI", 89000, 5, self.c["gm"], "Noir", "#111111")
        r = self.client.post("/api/orders", order_payload([(extra, 1, 89000)], 97000), format="json")
        number = r.json()["order"]["number"]
        token = r.json()["order"]["trackingToken"]
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.post(f"/api/admin/variants/{extra.pk}/archive").status_code, 200)
        # Renommer le produit et changer le prix ne modifie pas la commande passée.
        self.client.patch(f"/api/admin/products/{self.c['goggles'].pk}", {"name": "Aero Pro 2"}, format="json")
        self.client.force_authenticate(None)
        detail = self.client.get("/api/products/lunettes-aero-pro").json()
        self.assertNotIn("AQ-GOG-AERO-NOI", [v["sku"] for v in detail["variants"]])
        tryon = self.client.get("/api/tryon/catalog").json()
        self.assertNotIn("AQ-GOG-AERO-NOI", [v["sku"] for i in tryon["goggles"] for v in i["variants"]])
        colors = self.client.get("/api/products").json()["facets"]["colors"]
        self.assertNotIn("Noir", [c["name"] for c in colors])
        q = self.client.post("/api/cart/quote", {"items": [{"variantId": extra.pk, "quantity": 1}]}, format="json").json()
        self.assertEqual(q["lines"][0]["problem"], "UNAVAILABLE")
        tracked = self.client.get(f"/api/orders/track/{number}?token={token}").json()["order"]
        self.assertEqual(tracked["items"][0]["sku"], "AQ-GOG-AERO-NOI")
        self.assertEqual(tracked["items"][0]["productName"], "Aero Pro")
        self.assertEqual(tracked["items"][0]["unitPriceMillimes"], 89000)
        self.assertTrue(Variant.objects.filter(pk=extra.pk).exists())

    def test_ordered_variant_cannot_be_deleted(self):
        r = self.client.post("/api/orders", order_payload([(self.c["gv"], 1, 89000)], 97000), format="json")
        self.assertEqual(r.status_code, 201)
        self.client.force_authenticate(self.admin)
        r = self.client.delete(f"/api/admin/products/{self.c['goggles'].pk}/variants/{self.c['gv'].pk}")
        self.assertEqual(r.status_code, 409)
        r = self.client.delete(f"/api/admin/products/{self.c['goggles'].pk}")
        self.assertEqual(r.status_code, 409)

    def test_stock_adjust_and_audit(self):
        self.client.force_authenticate(self.admin)
        r = self.client.post(f"/api/admin/variants/{self.c['gv'].pk}/stock", {"delta": -3, "reason": "Inventaire"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["stockOnHand"], 7)
        r = self.client.post(f"/api/admin/variants/{self.c['gv'].pk}/stock", {"delta": -30, "reason": "Erreur"}, format="json")
        self.assertEqual(r.status_code, 409)
        self.client.patch(f"/api/admin/products/{self.c['goggles'].pk}/variants/{self.c['gv'].pk}",
                          {"priceMillimes": 92000}, format="json")
        actions = [e["action"] for e in self.client.get("/api/admin/audit").json()["results"]]
        self.assertIn("stock.adjusted", actions)
        self.assertIn("variant.price_changed", actions)

    def test_admin_publishes_product(self):
        self.client.force_authenticate(self.admin)
        r = self.client.post("/api/admin/products", {
            "slug": "nouveau", "name": "Nouveau", "categoryId": self.c["lunettes"].pk, "brandId": self.c["brand"].pk,
            "status": "draft"}, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        pid = r.json()["id"]
        r = self.client.post(f"/api/admin/products/{pid}/variants", {
            "sku": "NV-1", "colorName": "Rouge", "colorHex": "#ff0000", "priceMillimes": 10000, "initialStock": 4}, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(r.json()["stockOnHand"], 4)
        self.assertEqual(self.client.patch(f"/api/admin/products/{pid}", {"status": "active"}, format="json").status_code, 200)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get("/api/products/nouveau").status_code, 200)


class PermissionTests(TestCase):
    def setUp(self):
        self.c = make_catalog()
        self.admin, self.alice, self.bob = make_users()
        self.client = APIClient()

    ADMIN_GETS = ["/api/admin/stats", "/api/admin/orders", "/api/admin/products", "/api/admin/customers",
                  "/api/admin/models", "/api/admin/audit", "/api/admin/ai/jobs", "/api/admin/compatibility",
                  "/api/admin/categories", "/api/admin/promotions", "/api/admin/governorates/TUN"]

    def test_anonymous_gets_401_on_admin(self):
        for url in self.ADMIN_GETS:
            r = self.client.get(url)
            self.assertEqual(r.status_code, 401, url)

    def test_customer_gets_403_on_admin(self):
        self.client.force_authenticate(self.alice)
        for url in self.ADMIN_GETS:
            r = self.client.get(url)
            self.assertEqual(r.status_code, 403, url)
            self.assertEqual(r.json()["code"], "FORBIDDEN")

    def test_customer_cannot_publish_product(self):
        Product.objects.filter(pk=self.c["goggles"].pk).update(status="draft")
        self.client.force_authenticate(self.alice)
        r = self.client.patch(f"/api/admin/products/{self.c['goggles'].pk}", {"status": "active"}, format="json")
        self.assertEqual(r.status_code, 403)
        self.assertEqual(Product.objects.get(pk=self.c["goggles"].pk).status, "draft")
        r = self.client.post("/api/admin/products", {"slug": "x", "name": "x", "categoryId": 1, "brandId": 1,
                                                     "status": "active"}, format="json")
        self.assertEqual(r.status_code, 403)
        self.assertFalse(Product.objects.filter(slug="x").exists())

    def test_customer_cannot_change_order_status_or_stock(self):
        r = self.client.post("/api/orders", order_payload([(self.c["gv"], 1, 89000)], 97000), format="json")
        order = Order.objects.get(number=r.json()["order"]["number"])
        self.client.force_authenticate(self.alice)
        self.assertEqual(self.client.post(f"/api/admin/orders/{order.pk}/status", {"to": "annulee", "reason": "x"},
                                          format="json").status_code, 403)
        self.assertEqual(self.client.post(f"/api/admin/variants/{self.c['gv'].pk}/stock", {"delta": 5, "reason": "xxx"},
                                          format="json").status_code, 403)
        self.assertEqual(self.client.patch(f"/api/admin/customers/{self.alice.pk}", {"role": "admin"},
                                           format="json").status_code, 403)
        self.alice.refresh_from_db()
        self.assertEqual(self.alice.role, "customer")

    def test_customer_cannot_read_other_customer_order(self):
        self.client.force_authenticate(self.alice)
        r = self.client.post("/api/orders", order_payload([(self.c["gv"], 1, 89000)], 97000), format="json")
        number = r.json()["order"]["number"]
        self.assertEqual(self.client.get(f"/api/account/orders/{number}").status_code, 200)
        self.client.force_authenticate(self.bob)
        r = self.client.get(f"/api/account/orders/{number}")
        self.assertEqual(r.status_code, 404)
        self.assertNotIn("Sami", r.content.decode())
        self.assertEqual(self.client.get("/api/account/orders").json(), [])
        order = Order.objects.get(number=number)
        self.assertEqual(self.client.get(f"/api/admin/orders/{order.pk}").status_code, 403)

    def test_guest_tracking_requires_token(self):
        r = self.client.post("/api/orders", order_payload([(self.c["gv"], 1, 89000)], 97000), format="json")
        number, token = r.json()["order"]["number"], r.json()["order"]["trackingToken"]
        self.assertEqual(self.client.get(f"/api/orders/track/{number}").status_code, 404)
        r = self.client.get(f"/api/orders/track/{number}?token=wrong-token")
        self.assertEqual(r.status_code, 404)
        self.assertNotIn("Sami", r.content.decode())
        self.assertEqual(self.client.get(f"/api/orders/track/AQ-2099-999999?token={token}").status_code, 404)
        r = self.client.get(f"/api/orders/track/{number}?token={token}")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["order"]["number"], number)

    def test_register_cannot_choose_role(self):
        r = self.client.post("/api/auth/register", {"email": "eve@test.tn", "password": "Un-mot-de-passe-solide",
                                                   "fullName": "Eve", "role": "admin"}, format="json")
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.json()["role"], "customer")

    def test_admin_role_change_audited(self):
        self.client.force_authenticate(self.admin)
        r = self.client.patch(f"/api/admin/customers/{self.alice.pk}", {"role": "admin"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.client.get("/api/admin/audit?action=user.role_changed").json()["count"], 1)
        r = self.client.patch(f"/api/admin/customers/{self.admin.pk}", {"role": "customer"}, format="json")
        self.assertEqual(r.status_code, 409)


class AuthTests(TestCase):
    def setUp(self):
        cache.clear()
        make_users()

    def login(self, client, email, password):
        return client.post("/api/auth/login", {"email": email, "password": password}, format="json")

    def test_login_me_logout(self):
        client = APIClient()
        self.assertEqual(client.get("/api/auth/me").status_code, 401)
        r = self.login(client, "alice@test.tn", "Alice-pass-123")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(client.get("/api/auth/me").json()["email"], "alice@test.tn")
        client.post("/api/auth/logout")
        self.assertEqual(client.get("/api/auth/me").status_code, 401)

    def test_login_rate_limited_after_5_failures(self):
        client = APIClient()
        for _ in range(5):
            self.assertEqual(self.login(client, "alice@test.tn", "mauvais").status_code, 400)
        r = self.login(client, "alice@test.tn", "Alice-pass-123")
        self.assertEqual(r.status_code, 429)
        self.assertEqual(r.json()["code"], "LOGIN_RATE_LIMITED")
        # Un autre e-mail depuis la même IP n'est pas bloqué.
        self.assertEqual(self.login(client, "bob@test.tn", "Bob-pass-123").status_code, 200)
        # Une autre IP pour le même e-mail non plus.
        other = APIClient(REMOTE_ADDR="10.0.0.9")
        self.assertEqual(self.login(other, "alice@test.tn", "Alice-pass-123").status_code, 200)

    def test_success_resets_counter(self):
        client = APIClient()
        for _ in range(4):
            self.login(client, "alice@test.tn", "mauvais")
        self.assertEqual(self.login(client, "alice@test.tn", "Alice-pass-123").status_code, 200)
        for _ in range(4):
            self.assertEqual(self.login(client, "alice@test.tn", "mauvais").status_code, 400)

    def test_csrf_enforced_for_anonymous_posts(self):
        client = APIClient(enforce_csrf_checks=True)
        r = self.login(client, "alice@test.tn", "Alice-pass-123")
        self.assertEqual(r.status_code, 403)
        self.assertEqual(r.json()["code"], "CSRF_FAILED")
        client.get("/api/auth/csrf")
        token = client.cookies["csrftoken"].value
        r = client.post("/api/auth/login", {"email": "alice@test.tn", "password": "Alice-pass-123"}, format="json",
                        HTTP_X_CSRFTOKEN=token)
        self.assertEqual(r.status_code, 200)
