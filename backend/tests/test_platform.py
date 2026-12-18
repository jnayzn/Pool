import os
import subprocess
import sys
from datetime import timedelta
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from aqua.envcheck import validate_environment
from catalog.models import Product, Variant
from orders.models import Governorate, Order
from tryon.models import TryOnEvent

from .factories import make_catalog, make_users, order_payload

BACKEND = Path(__file__).resolve().parent.parent


class EnvironmentCheckTests(SimpleTestCase):
    def test_production_with_demo_refused(self):
        with self.assertRaises(ImproperlyConfigured):
            validate_environment("production", True, "x" * 50)

    def test_secret_required_outside_demo(self):
        with self.assertRaises(ImproperlyConfigured):
            validate_environment("staging", False, "")
        validate_environment("development", True, "")
        validate_environment("production", False, "x" * 50)

    def test_unknown_environment(self):
        with self.assertRaises(ImproperlyConfigured):
            validate_environment("prod", False, "x")

    def test_settings_module_refuses_to_load(self):
        env = dict(os.environ, AQUA_ENV="production", AQUA_DEMO_MODE="1", DJANGO_SECRET_KEY="x" * 50,
                   DJANGO_SETTINGS_MODULE="aqua.settings")
        proc = subprocess.run([sys.executable, "-c", "import django; django.setup()"], cwd=BACKEND, env=env,
                              capture_output=True, text=True, timeout=60)
        self.assertNotEqual(proc.returncode, 0)
        self.assertIn("AQUA_DEMO_MODE=1 est interdit", proc.stderr)


class ConfigTests(TestCase):
    def test_config(self):
        d = APIClient().get("/api/config").json()
        self.assertEqual(d, {"demoMode": False, "environment": "development", "aiSimulated": True,
                             "onlinePaymentSimulated": False, "currency": "TND"})
        with override_settings(AQUA_DEMO_MODE=True):
            d = APIClient().get("/api/config").json()
        self.assertTrue(d["demoMode"])
        self.assertTrue(d["onlinePaymentSimulated"])


class StatsTests(TestCase):
    def setUp(self):
        self.c = make_catalog()
        self.admin, _, _ = make_users()
        self.client = APIClient()

    def test_stats_exclude_test_orders(self):
        TryOnEvent.objects.create(session_id="sess-real-0001", variant=self.c["gv"], kind="view")
        TryOnEvent.objects.create(session_id="sess-demo-0001", variant=self.c["gv"], kind="select")
        TryOnEvent.objects.create(session_id="sess-none-0001", variant=self.c["cv"], kind="view")
        r = self.client.post("/api/orders", order_payload([(self.c["gv"], 1, 89000)], 97000, tryonSessionId="sess-real-0001"),
                             format="json")
        real = Order.objects.get(number=r.json()["order"]["number"])
        with override_settings(AQUA_DEMO_MODE=True):
            self.client.post("/api/orders", order_payload([(self.c["gv"], 1, 89000)], 97000, tryonSessionId="sess-demo-0001"),
                             format="json")
        self.client.force_authenticate(self.admin)
        self.client.post(f"/api/admin/orders/{real.pk}/payment", {"status": "encaisse"}, format="json")
        d = self.client.get("/api/admin/stats").json()
        self.assertTrue(d["testOrdersExcluded"])
        self.assertEqual(d["pendingOrders"], 1)
        self.assertEqual(d["collectedSalesMillimes"], 97000)
        self.assertEqual(d["tryOnSessions"], 3)
        self.assertEqual(d["tryOnSessionsWithOrder"], 1)
        self.assertEqual(d["topTriedVariants"][0]["sku"], "AQ-GOG-AERO-TUR")
        d = self.client.get("/api/admin/stats?includeTests=1").json()
        self.assertEqual(d["pendingOrders"], 2)
        self.assertEqual(d["tryOnSessionsWithOrder"], 2)
        today = timezone.localdate()
        d = self.client.get(f"/api/admin/stats?from={today + timedelta(days=1)}&to={today + timedelta(days=2)}").json()
        self.assertEqual(d["tryOnSessions"], 0)
        self.assertEqual(self.client.get("/api/admin/stats?from=hier").status_code, 400)

    def test_stock_alerts(self):
        Variant.objects.filter(pk=self.c["cv"].pk).update(stock_on_hand=2)
        self.client.force_authenticate(self.admin)
        d = self.client.get("/api/admin/stats").json()
        self.assertEqual([a["sku"] for a in d["stockAlerts"]], ["AQ-CAP-HYDR-MAR"])


class SeedDemoTests(TestCase):
    def test_refused_outside_demo(self):
        with self.assertRaises(CommandError):
            call_command("seed_demo", stdout=open(os.devnull, "w"))

    @override_settings(AQUA_DEMO_MODE=True)
    def test_seed_is_idempotent(self):
        call_command("seed_demo", stdout=open(os.devnull, "w"))
        counts = (Product.objects.count(), Variant.objects.count(), Governorate.objects.count(), User.objects.count())
        call_command("seed_demo", stdout=open(os.devnull, "w"))
        self.assertEqual(counts, (Product.objects.count(), Variant.objects.count(), Governorate.objects.count(),
                                  User.objects.count()))
        self.assertIsNone(Governorate.objects.get(code="TAT").shipping_fee_millimes)
        self.assertEqual(Governorate.objects.get(code="TUN").shipping_fee_millimes, 8000)
        self.assertEqual(User.objects.get(email="admin@aqua.demo").role, "admin")
        client = APIClient()
        self.assertEqual(client.post("/api/auth/login", {"email": "client@aqua.demo", "password": "aqua-client-demo"},
                                     format="json").status_code, 200)
        d = client.get("/api/tryon/catalog").json()
        self.assertEqual(len(d["goggles"]), 3)
        self.assertEqual(len(d["caps"]), 3)
        # Recette : Aero Pro 89 DT + Hydro 35 DT, livraison Tunis 8 DT = 132 DT.
        g = Variant.objects.get(sku="AQ-GOG-AERO-TUR")
        c = Variant.objects.get(sku="AQ-CAP-HYDR-MAR")
        q = client.post("/api/cart/quote", {"items": [{"variantId": g.pk, "quantity": 1}, {"variantId": c.pk, "quantity": 1}],
                                            "governorateCode": "TUN"}, format="json").json()
        self.assertEqual(q["totalMillimes"], 132000)
        r = client.post("/api/orders", order_payload([(g, 1, 89000), (c, 1, 35000)], 132000), format="json")
        self.assertEqual(r.status_code, 201)
        self.assertTrue(Order.objects.get().is_test)
