"""Retire la démonstration d'une base que le commerçant garde : ses propres produits ne sont pas touchés.

Archive les articles de démonstration (ils ont un historique de stock), supprime les deux comptes au mot de
passe public et désactive le code promotionnel de démonstration.
"""
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from accounts.models import User
from catalog.models import Product
from core.base_data import DEMO_ACCOUNTS, is_demo_product, read_seed
from core.models import AuditLog
from orders.models import Governorate, Order, Promotion


class Command(BaseCommand):
    help = "Archive les articles de démonstration et supprime les comptes de démonstration."

    def handle(self, *args, **opts):
        if not User.objects.filter(role=User.ROLE_ADMIN, is_active=True).exclude(email__in=DEMO_ACCOUNTS).exists():
            raise CommandError("Créez d'abord votre compte administrateur : python manage.py createsuperuser")
        data = read_seed()
        with transaction.atomic():
            demo = [p for p in Product.objects.exclude(status=Product.STATUS_ARCHIVED).prefetch_related("variants")
                    if is_demo_product(p, [v.sku for v in p.variants.all()])]
            Product.objects.filter(pk__in=[p.pk for p in demo]).update(status=Product.STATUS_ARCHIVED)
            accounts = User.objects.filter(email__in=DEMO_ACCOUNTS)
            removed = accounts.count()
            accounts.delete()
            promos = Promotion.objects.filter(code__in=[p["code"].upper() for p in data["promotions"]], active=True).update(active=False)
            AuditLog.objects.create(action="demo.removed", target_type="Catalogue", target_id="demo", target_label="Démonstration",
                                    changes={"products": [p.slug for p in demo], "accounts": removed, "promotions": promos})
        self.stdout.write(self.style.SUCCESS(
            f"Démonstration retirée : {len(demo)} article(s) archivé(s), {removed} compte(s) supprimé(s), {promos} code(s) promo désactivé(s)."))
        fee = data["shipping"]["defaultFeeMillimes"]
        same = Governorate.objects.filter(shipping_fee_millimes=fee).count()
        if same:
            self.stdout.write(self.style.WARNING(f"À vérifier : {same} gouvernorat(s) sont au tarif de démonstration ({fee // 1000} DT)."))
        tests = Order.objects.filter(is_test=True).count()
        if tests:
            self.stdout.write(self.style.WARNING(f"À savoir : {tests} commande(s) de test restent dans l'historique, marquées « test »."))
