"""Prépare une vraie boutique (hors mode démo) : gouvernorats, nageur, modèles 3D livrés, catégories de base.

Aucun produit, prix ni tarif fictif. Lancé à chaque démarrage, ne crée que ce qui n'a jamais existé.
"""
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from accounts.models import User
from catalog.models import Category
from core.base_data import DEMO_ACCOUNTS, ensure_governorates, ensure_models, ensure_swimmer, read_seed
from core.models import AuditLog

MARKER = "base.loaded"


class Command(BaseCommand):
    help = "Crée les données de référence d'une boutique neuve (gouvernorats sans tarif, nageur, modèles 3D, catégories)."

    def handle(self, *args, **opts):
        if settings.AQUA_ENV == "production" and User.objects.filter(email__in=DEMO_ACCOUNTS, is_active=True).exists():
            raise CommandError("Refus : des comptes de démonstration, au mot de passe public, existent dans cette base. "
                               "Créez votre compte (createsuperuser), puis lancez : python manage.py retirer_demo")
        if AuditLog.objects.filter(action=MARKER).exists():
            return
        data = read_seed()
        with transaction.atomic():
            swimmer_id = ensure_swimmer(data)
            _, models = ensure_models(data, swimmer_id)
            governorates = ensure_governorates(data)
            if not Category.objects.exists():
                Category.objects.bulk_create(Category(slug=c["slug"], name=c["name"], sort=c["sort"]) for c in data["categories"])
            AuditLog.objects.create(action=MARKER, target_type="Catalogue", target_id="base", target_label="Données de référence",
                                    changes={"models": models, "governorates": governorates})
        self.stdout.write(self.style.SUCCESS(
            f"Boutique prête : {governorates} gouvernorat(s) à tarifer dans Administration > Livraison, {models} modèle(s) 3D."))
