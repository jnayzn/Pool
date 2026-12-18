"""Contrôles d'environnement exécutés au chargement des réglages.

Module volontairement sans dépendance à Django (hors ImproperlyConfigured) pour être
testable unitairement.
"""
from django.core.exceptions import ImproperlyConfigured

ENVIRONMENTS = ("development", "staging", "production")
TRUE_VALUES = {"1", "true", "yes", "on", "oui"}


def env_bool(value, default=False):
    if value is None or value == "":
        return default
    return str(value).strip().lower() in TRUE_VALUES


def validate_environment(aqua_env, demo_mode, secret_key):
    """Lève ImproperlyConfigured si la combinaison est dangereuse."""
    if aqua_env not in ENVIRONMENTS:
        raise ImproperlyConfigured(
            f"AQUA_ENV doit valoir l'une de {', '.join(ENVIRONMENTS)} (reçu : {aqua_env!r})."
        )
    if aqua_env == "production" and demo_mode:
        raise ImproperlyConfigured(
            "Refus de démarrer : AQUA_DEMO_MODE=1 est interdit lorsque AQUA_ENV=production. "
            "Le mode démonstration crée des comptes aux mots de passe connus et simule les paiements."
        )
    if not demo_mode and not secret_key:
        raise ImproperlyConfigured(
            "DJANGO_SECRET_KEY est obligatoire hors mode démonstration."
        )
    if aqua_env == "production" and secret_key and secret_key.startswith("dev-insecure"):
        raise ImproperlyConfigured("La clé secrète de développement est interdite en production.")
