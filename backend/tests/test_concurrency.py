import threading

from django.db import connection
from django.test import TransactionTestCase
from rest_framework.test import APIClient

from catalog.models import StockMovement, Variant
from orders.models import Order

from .factories import make_catalog, order_payload


class LastUnitConcurrencyTests(TransactionTestCase):
    """Deux clients commandent simultanément la dernière unité : exactement une commande aboutit."""

    def setUp(self):
        self.assertEqual(connection.vendor, "postgresql")
        self.c = make_catalog(goggles_stock=1)

    def _race(self, bodies):
        barrier = threading.Barrier(len(bodies))
        results = [None] * len(bodies)

        def worker(i, body):
            try:
                client = APIClient()
                barrier.wait()
                r = client.post("/api/orders", body, format="json")
                results[i] = (r.status_code, r.json())
            finally:
                connection.close()

        threads = [threading.Thread(target=worker, args=(i, b)) for i, b in enumerate(bodies)]
        for t in threads:
            t.start()
        for t in threads:
            t.join(30)
        return results

    def test_two_clients_last_unit(self):
        bodies = [order_payload([(self.c["gv"], 1, 89000)], 97000) for _ in range(2)]
        results = self._race(bodies)
        codes = sorted(r[0] for r in results)
        self.assertEqual(codes, [201, 409], results)
        loser = [r for r in results if r[0] == 409][0][1]
        self.assertEqual(loser["code"], "STOCK_INSUFFICIENT")
        v = Variant.objects.get(pk=self.c["gv"].pk)
        self.assertEqual((v.stock_on_hand, v.stock_reserved), (1, 1))
        self.assertEqual(Order.objects.count(), 1)
        self.assertEqual(StockMovement.objects.filter(kind="reserve").count(), 1)

    def test_four_clients_last_unit(self):
        bodies = [order_payload([(self.c["gv"], 1, 89000)], 97000) for _ in range(4)]
        codes = sorted(r[0] for r in self._race(bodies))
        self.assertEqual(codes, [201, 409, 409, 409])
        v = Variant.objects.get(pk=self.c["gv"].pk)
        self.assertEqual(v.stock_reserved, 1)
        self.assertLessEqual(v.stock_reserved, v.stock_on_hand)

    def test_concurrent_same_idempotency_key(self):
        body = order_payload([(self.c["gv"], 1, 89000)], 97000)
        results = self._race([body, body])
        codes = sorted(r[0] for r in results)
        self.assertEqual(codes, [200, 201], results)
        self.assertEqual(results[0][1]["order"]["number"], results[1][1]["order"]["number"])
        self.assertEqual(Order.objects.count(), 1)
        self.assertEqual(Variant.objects.get(pk=self.c["gv"].pk).stock_reserved, 1)
