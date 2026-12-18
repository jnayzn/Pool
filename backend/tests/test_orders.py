from django.db import IntegrityError, transaction
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from catalog.models import StockMovement, Variant
from core.money import format_tnd, percent_of
from orders import services
from orders.models import Order

from .factories import make_catalog, make_users, order_payload


class MoneyTests(TestCase):
    def test_helpers(self):
        self.assertEqual(percent_of(124000, 10), 12400)
        self.assertEqual(percent_of(99999, 10), 9999)  # arrondi inférieur au millime
        self.assertEqual(format_tnd(132000), "132,000 DT")
        self.assertEqual(format_tnd(8500), "8,500 DT")


class QuoteTests(TestCase):
    def setUp(self):
        self.c = make_catalog()
        self.client = APIClient()

    def quote(self, items, gov="TUN", promo=None):
        return self.client.post("/api/cart/quote", {
            "items": [{"variantId": v.pk, "quantity": q, "expectedUnitPriceMillimes": p} for v, q, p in items],
            "governorateCode": gov, "promoCode": promo}, format="json")

    def test_recipe_124_plus_8_is_132_then_remove_cap(self):
        r = self.quote([(self.c["gv"], 1, 89000), (self.c["cv"], 1, 35000)])
        self.assertEqual(r.status_code, 200)
        d = r.json()
        self.assertEqual(d["subtotalMillimes"], 124000)
        self.assertEqual(d["shippingMillimes"], 8000)
        self.assertEqual(d["totalMillimes"], 132000)
        self.assertTrue(d["shippingAvailable"])
        # On retire le bonnet : 89 DT de sous-total.
        d = self.quote([(self.c["gv"], 1, 89000)]).json()
        self.assertEqual(d["subtotalMillimes"], 89000)
        self.assertEqual(d["totalMillimes"], 97000)

    def test_merge_same_variant(self):
        d = self.client.post("/api/cart/quote", {"items": [
            {"variantId": self.c["gv"].pk, "quantity": 1}, {"variantId": self.c["gv"].pk, "quantity": 2}],
            "governorateCode": None}, format="json").json()
        self.assertEqual(len(d["lines"]), 1)
        self.assertEqual(d["lines"][0]["quantity"], 3)
        self.assertIsNone(d["totalMillimes"])

    def test_shipping_unavailable_in_quote(self):
        d = self.quote([(self.c["gv"], 1, 89000)], gov="TAT").json()
        self.assertFalse(d["shippingAvailable"])
        self.assertIsNone(d["totalMillimes"])
        self.assertEqual(d["errors"][0]["code"], "SHIPPING_UNAVAILABLE")
        self.assertIn("Tataouine", d["errors"][0]["message"])

    def test_price_changed_flag(self):
        d = self.quote([(self.c["gv"], 1, 80000)]).json()
        self.assertTrue(d["lines"][0]["priceChanged"])
        self.assertEqual(d["lines"][0]["previousUnitPriceMillimes"], 80000)
        self.assertEqual(d["lines"][0]["unitPriceMillimes"], 89000)

    def test_promo(self):
        d = self.quote([(self.c["gv"], 1, 89000), (self.c["cv"], 1, 35000)], promo="bienvenue10").json()
        self.assertEqual(d["discountMillimes"], 12400)
        self.assertEqual(d["totalMillimes"], 124000 - 12400 + 8000)
        d = self.quote([(self.c["gv"], 1, 89000)], promo="BIENVENUE10").json()
        self.assertEqual(d["discountMillimes"], 0)
        self.assertEqual(d["errors"][0]["code"], "PROMO_MIN_SUBTOTAL")

    def test_quantity_bounds(self):
        r = self.client.post("/api/cart/quote", {"items": [{"variantId": self.c["gv"].pk, "quantity": 11}]}, format="json")
        self.assertEqual(r.status_code, 400)
        r = self.client.post("/api/cart/quote", {"items": [
            {"variantId": self.c["gv"].pk, "quantity": 6}, {"variantId": self.c["gv"].pk, "quantity": 5}]}, format="json")
        self.assertEqual(r.status_code, 400)


class OrderCreationTests(TestCase):
    def setUp(self):
        self.c = make_catalog()
        self.client = APIClient()

    def post(self, body):
        return self.client.post("/api/orders", body, format="json")

    def test_create_order_reserves_stock_and_freezes_prices(self):
        r = self.post(order_payload([(self.c["gv"], 1, 89000), (self.c["cv"], 1, 35000)], 132000))
        self.assertEqual(r.status_code, 201, r.content)
        o = r.json()["order"]
        self.assertRegex(o["number"], r"^AQ-\d{4}-\d{6}$")
        self.assertGreaterEqual(len(o["trackingToken"]), 40)
        self.assertEqual(o["totalMillimes"], 132000)
        self.assertEqual(o["status"], "recue")
        self.assertEqual(o["statusLabel"], "Reçue")
        self.assertEqual(o["paymentStatus"], "en_attente")
        self.assertEqual(o["governorateName"], "Tunis")
        self.assertEqual(o["customer"]["phone"], "+216 20 123 456")
        gv = Variant.objects.get(pk=self.c["gv"].pk)
        self.assertEqual((gv.stock_on_hand, gv.stock_reserved), (10, 1))
        self.assertEqual(StockMovement.objects.filter(kind="reserve").count(), 2)

    def test_price_tampering_refused(self):
        r = self.post(order_payload([(self.c["gv"], 1, 1000)], 9000))
        self.assertEqual(r.status_code, 409)
        self.assertEqual(r.json()["code"], "PRICE_CHANGED")
        quote = r.json()["details"]["quote"]
        self.assertEqual(quote["lines"][0]["unitPriceMillimes"], 89000)
        self.assertEqual(Order.objects.count(), 0)
        self.assertEqual(Variant.objects.get(pk=self.c["gv"].pk).stock_reserved, 0)

    def test_total_tampering_refused(self):
        r = self.post(order_payload([(self.c["gv"], 1, 89000)], 1))
        self.assertEqual(r.status_code, 409)
        self.assertEqual(r.json()["code"], "TOTAL_CHANGED")
        self.assertEqual(r.json()["details"]["quote"]["totalMillimes"], 97000)

    def test_price_changed_on_server_returns_fresh_quote(self):
        Variant.objects.filter(pk=self.c["gv"].pk).update(price_millimes=95000)
        r = self.post(order_payload([(self.c["gv"], 1, 89000)], 97000))
        self.assertEqual(r.status_code, 409)
        self.assertEqual(r.json()["details"]["quote"]["totalMillimes"], 103000)

    def test_idempotent_double_submission(self):
        body = order_payload([(self.c["gv"], 2, 89000)], 186000)
        r1 = self.post(body)
        r2 = self.post(body)
        self.assertEqual(r1.status_code, 201)
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(r1.json()["order"]["number"], r2.json()["order"]["number"])
        self.assertEqual(Order.objects.count(), 1)
        self.assertEqual(Variant.objects.get(pk=self.c["gv"].pk).stock_reserved, 2)
        self.assertEqual(StockMovement.objects.filter(kind="reserve").count(), 1)

    def test_idempotency_conflict(self):
        body = order_payload([(self.c["gv"], 1, 89000)], 97000)
        self.assertEqual(self.post(body).status_code, 201)
        body2 = dict(body, items=[{"variantId": self.c["gv"].pk, "quantity": 2, "expectedUnitPriceMillimes": 89000}],
                     expectedTotalMillimes=186000)
        r = self.post(body2)
        self.assertEqual(r.status_code, 409)
        self.assertEqual(r.json()["code"], "IDEMPOTENCY_CONFLICT")
        self.assertEqual(Order.objects.count(), 1)

    def test_shipping_unavailable_blocks_order(self):
        r = self.post(order_payload([(self.c["gv"], 1, 89000)], 89000, gov="TAT"))
        self.assertEqual(r.status_code, 422)
        self.assertEqual(r.json()["code"], "SHIPPING_UNAVAILABLE")
        self.assertIn("Tataouine", r.json()["message"])
        self.assertEqual(Order.objects.count(), 0)

    def test_stock_insufficient(self):
        r = self.post(order_payload([(self.c["gv"], 10, 89000)], 898000))
        self.assertEqual(r.status_code, 201)
        r = self.post(order_payload([(self.c["gv"], 1, 89000)], 97000))
        self.assertEqual(r.status_code, 409)
        self.assertEqual(r.json()["code"], "STOCK_INSUFFICIENT")
        self.assertEqual(r.json()["details"]["quote"]["lines"][0]["problem"], "STOCK_INSUFFICIENT")

    def test_invalid_customer_fields(self):
        body = order_payload([(self.c["gv"], 1, 89000)], 97000)
        body["customer"]["postalCode"] = "12"
        self.assertEqual(self.post(body).status_code, 400)
        body = order_payload([(self.c["gv"], 1, 89000)], 97000)
        body["customer"]["phone"] = "123"
        self.assertEqual(self.post(body).status_code, 400)

    def test_logged_in_user_is_linked(self):
        _, alice, _ = make_users()
        self.client.force_authenticate(alice)
        r = self.post(order_payload([(self.c["gv"], 1, 89000)], 97000))
        self.assertEqual(Order.objects.get(number=r.json()["order"]["number"]).user, alice)
        self.assertEqual(self.client.get("/api/account/orders").json()[0]["number"], r.json()["order"]["number"])

    def test_online_payment_only_in_demo(self):
        body = order_payload([(self.c["gv"], 1, 89000)], 97000, paymentMethod="online_simulated")
        r = self.post(body)
        self.assertEqual(r.status_code, 422)
        self.assertEqual(r.json()["code"], "PAYMENT_METHOD_UNAVAILABLE")
        with override_settings(AQUA_DEMO_MODE=True):
            r = self.post(body)
        self.assertEqual(r.status_code, 201)
        order = Order.objects.get()
        self.assertTrue(order.is_test)
        self.assertEqual(order.payment_status, "encaisse")
        self.assertTrue(order.payment_reference.startswith("SIMULATION-"))

    def test_not_demo_orders_are_not_test(self):
        self.post(order_payload([(self.c["gv"], 1, 89000)], 97000))
        self.assertFalse(Order.objects.get().is_test)

    def test_tryon_session_id_stored(self):
        body = order_payload([(self.c["gv"], 1, 89000)], 97000, tryonSessionId="sess-12345678")
        self.post(body)
        self.assertEqual(Order.objects.get().tryon_session_id, "sess-12345678")


class StatusTests(TestCase):
    def setUp(self):
        self.c = make_catalog()
        self.admin, self.alice, _ = make_users()
        self.client = APIClient()
        r = self.client.post("/api/orders", order_payload([(self.c["gv"], 2, 89000)], 186000), format="json")
        self.order = Order.objects.get(number=r.json()["order"]["number"])
        self.client.force_authenticate(self.admin)

    def status(self, to, reason=""):
        return self.client.post(f"/api/admin/orders/{self.order.pk}/status", {"to": to, "reason": reason}, format="json")

    def variant(self):
        return Variant.objects.get(pk=self.c["gv"].pk)

    def test_full_lifecycle_and_ship_converts_reservation(self):
        for to in ("confirmee", "en_preparation", "expediee"):
            self.assertEqual(self.status(to).status_code, 200)
        v = self.variant()
        self.assertEqual((v.stock_on_hand, v.stock_reserved), (8, 0))
        self.assertEqual(self.status("annulee", "trop tard").status_code, 409)  # pas d'annulation après expédition
        self.assertEqual(self.status("livree").status_code, 200)
        d = self.client.get(f"/api/admin/orders/{self.order.pk}").json()
        self.assertEqual([h["to"] for h in d["history"]], ["recue", "confirmee", "en_preparation", "expediee", "livree"])
        self.assertEqual(d["history"][1]["actor"], "admin@test.tn")

    def test_invalid_transition(self):
        r = self.status("livree")
        self.assertEqual(r.status_code, 409)
        self.assertEqual(r.json()["code"], "INVALID_TRANSITION")

    def test_cancel_twice_releases_once(self):
        self.assertEqual(self.status("annulee").status_code, 400)  # motif obligatoire
        self.assertEqual(self.status("annulee", "Client injoignable").status_code, 200)
        self.assertEqual(self.status("annulee", "Encore").status_code, 409)
        v = self.variant()
        self.assertEqual((v.stock_on_hand, v.stock_reserved), (10, 0))
        self.assertEqual(StockMovement.objects.filter(kind="release", order=self.order).count(), 1)
        # Appel direct au service : garde-fou stock_released_at.
        with transaction.atomic():
            order = Order.objects.select_for_update().get(pk=self.order.pk)
            self.assertFalse(services.release_reservation(order))
        self.assertEqual(self.variant().stock_reserved, 0)

    def test_db_constraint_forbids_second_release_movement(self):
        self.status("annulee", "test")
        with self.assertRaises(IntegrityError), transaction.atomic():
            StockMovement.objects.create(variant=self.c["gv"], kind="release", order=self.order, on_hand_after=10, reserved_after=0)

    def test_db_constraint_cancelled_requires_release(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            Order.objects.filter(pk=self.order.pk).update(status="annulee")

    def test_return_then_inspection_restock(self):
        for to in ("confirmee", "en_preparation", "expediee", "livree"):
            self.status(to)
        self.assertEqual(self.status("retournee", "Taille").status_code, 200)
        self.assertEqual(self.variant().stock_on_hand, 8)  # pas de remise en stock avant contrôle
        r = self.client.post(f"/api/admin/orders/{self.order.pk}/return-inspection", {"restock": True, "reason": "Intact"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.variant().stock_on_hand, 10)
        r = self.client.post(f"/api/admin/orders/{self.order.pk}/return-inspection", {"restock": True, "reason": "x"}, format="json")
        self.assertEqual(r.status_code, 409)
        self.assertEqual(self.variant().stock_on_hand, 10)

    def test_inspection_without_restock(self):
        for to in ("confirmee", "en_preparation", "expediee", "livree"):
            self.status(to)
        self.status("retournee", "Abîmé")
        self.client.post(f"/api/admin/orders/{self.order.pk}/return-inspection", {"restock": False, "reason": "Abîmé"}, format="json")
        self.assertEqual(self.variant().stock_on_hand, 8)

    def test_inspection_requires_returned(self):
        r = self.client.post(f"/api/admin/orders/{self.order.pk}/return-inspection", {"restock": True, "reason": "x"}, format="json")
        self.assertEqual(r.status_code, 409)

    def test_payment_status_independent(self):
        r = self.client.post(f"/api/admin/orders/{self.order.pk}/payment", {"status": "encaisse"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["paymentStatus"], "encaisse")
        self.assertEqual(r.json()["status"], "recue")
        r = self.client.post(f"/api/admin/orders/{self.order.pk}/payment", {"status": "echec"}, format="json")
        self.assertEqual(r.status_code, 409)

    def test_status_change_is_audited(self):
        self.status("confirmee", "ok")
        r = self.client.get("/api/admin/audit?action=order.")
        self.assertEqual(r.json()["results"][0]["action"], "order.status_changed")
