"""Fournisseurs de génération 3D par IA.

AUCUN appel réseau n'est effectué par ce module dans l'état actuel :
- `SimulationProvider` (défaut) fait avancer une progression factice et ne produit AUCUN modèle
  réel : il crée un brouillon procédural (placeholder existant) explicitement marqué « simulation ».
- `MeshyProvider` / `TripoProvider` lèvent `NotConfigured` tant que la clé API correspondante
  et `AQUA_AI_ALLOW_SPEND=true` ne sont pas définies. Même configurés, leurs méthodes d'appel
  HTTP sont des TODO non implémentés : nous n'avons pas pu vérifier la documentation officielle
  de ces API depuis l'environnement de développement (pas d'accès réseau). Ne pas les activer
  sans avoir implémenté et testé ces appels.
"""
import uuid

from django.conf import settings
from django.utils import timezone


class NotConfigured(Exception):
    pass


class ProviderResult:
    def __init__(self, status, progress, error=""):
        self.status = status
        self.progress = progress
        self.error = error


class BaseProvider:
    name = ""
    simulated = False

    def start(self, job) -> str:
        """Soumet la tâche, retourne l'identifiant externe."""
        raise NotImplementedError

    def poll(self, job) -> ProviderResult:
        raise NotImplementedError


class SimulationProvider(BaseProvider):
    """Progression déterministe : +25 % à chaque consultation, ou 25 % toutes les 2 s écoulées."""

    name = "simulation"
    simulated = True
    STEP = 25
    SECONDS_PER_STEP = 2

    def start(self, job):
        return f"sim-{uuid.uuid4()}"

    def poll(self, job):
        by_polls = job.poll_count * self.STEP
        elapsed = (timezone.now() - job.started_at).total_seconds() if job.started_at else 0
        by_time = int(elapsed // self.SECONDS_PER_STEP) * self.STEP
        progress = min(100, max(by_polls, by_time))
        if progress >= 100:
            return ProviderResult("succeeded", 100)
        return ProviderResult("running", progress)


class _RemoteProvider(BaseProvider):
    api_key_setting = ""

    def __init__(self):
        key = getattr(settings, self.api_key_setting, "")
        if not key or not settings.AQUA_AI_ALLOW_SPEND:
            raise NotConfigured(
                f"Fournisseur {self.name} non configuré : définir {self.api_key_setting} et AQUA_AI_ALLOW_SPEND=true."
            )
        self.api_key = key

    def start(self, job):  # pragma: no cover - jamais appelé dans les tests
        # TODO: implémenter l'appel HTTP officiel après vérification de la documentation du fournisseur.
        raise NotImplementedError(f"Appel {self.name} non implémenté (TODO).")

    def poll(self, job):  # pragma: no cover
        # TODO: implémenter la consultation d'état officielle.
        raise NotImplementedError(f"Consultation {self.name} non implémentée (TODO).")


class MeshyProvider(_RemoteProvider):
    """TODO — squelette non fonctionnel. Documentation officielle non vérifiée depuis le bac à sable."""

    name = "meshy"
    api_key_setting = "AQUA_MESHY_API_KEY"


class TripoProvider(_RemoteProvider):
    """TODO — squelette non fonctionnel. Documentation officielle non vérifiée depuis le bac à sable."""

    name = "tripo"
    api_key_setting = "AQUA_TRIPO_API_KEY"


REMOTE = {"meshy": MeshyProvider, "tripo": TripoProvider}


def get_provider():
    """Retourne le fournisseur actif. Repli sur la simulation si un fournisseur réel n'est pas configuré."""
    name = settings.AQUA_AI_PROVIDER
    if name in REMOTE:
        try:
            return REMOTE[name]()
        except NotConfigured:
            return SimulationProvider()
    return SimulationProvider()


def ai_simulated():
    return get_provider().simulated
