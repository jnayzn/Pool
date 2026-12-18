"""Moyens de paiement.

- `cod` (paiement à la livraison) : seul moyen réel actif.
- `online_simulated` : disponible UNIQUEMENT en mode démonstration ; ne débite rien, ne contacte
  aucun prestataire ; marque le paiement « encaissé » avec une référence SIMULATION.
"""
import secrets

from core.errors import ApiError
from core.utils import demo_mode


class PaymentProvider:
    code = ""
    label = ""

    def available(self) -> bool:
        return True

    def on_order_created(self, order):
        """Appelé dans la transaction de création de commande."""


class CashOnDeliveryProvider(PaymentProvider):
    code = "cod"
    label = "Paiement à la livraison"


class OnlineSimulatedProvider(PaymentProvider):
    code = "online_simulated"
    label = "Paiement en ligne (SIMULÉ — démonstration, aucun débit)"

    def available(self):
        return demo_mode()

    def on_order_created(self, order):
        if not demo_mode():  # double garde-fou
            raise ApiError("PAYMENT_METHOD_UNAVAILABLE", "Paiement en ligne indisponible.", 422)
        order.payment_status = "encaisse"
        order.payment_reference = f"SIMULATION-{secrets.token_hex(6).upper()}"
        order.save(update_fields=["payment_status", "payment_reference"])


PROVIDERS = {p.code: p for p in (CashOnDeliveryProvider(), OnlineSimulatedProvider())}


def get_payment_provider(code):
    provider = PROVIDERS.get(code)
    if provider is None or not provider.available():
        raise ApiError(
            "PAYMENT_METHOD_UNAVAILABLE",
            "Ce moyen de paiement n'est pas disponible. Seul le paiement à la livraison est accepté.",
            422,
        )
    return provider


def online_payment_simulated():
    return PROVIDERS["online_simulated"].available()
