"""Opérations de stock. Les variantes passées ici DOIVENT être verrouillées (select_for_update)."""
from core.errors import ApiError

from .models import StockMovement


def _record(variant, kind, on_hand_delta, reserved_delta, order=None, actor=None, reason=""):
    variant.stock_on_hand += on_hand_delta
    variant.stock_reserved += reserved_delta
    if variant.stock_on_hand < 0 or variant.stock_reserved < 0 or variant.stock_reserved > variant.stock_on_hand:
        raise ApiError(
            "STOCK_INCONSISTENT",
            f"Opération impossible sur {variant.sku} : le stock deviendrait incohérent.",
            409,
            {"sku": variant.sku},
        )
    variant.save(update_fields=["stock_on_hand", "stock_reserved"])
    return StockMovement.objects.create(
        variant=variant,
        kind=kind,
        on_hand_delta=on_hand_delta,
        reserved_delta=reserved_delta,
        on_hand_after=variant.stock_on_hand,
        reserved_after=variant.stock_reserved,
        order=order,
        actor=actor if (actor is not None and getattr(actor, "is_authenticated", False)) else None,
        reason=reason[:255],
    )


def reserve(variant, quantity, order):
    return _record(variant, StockMovement.RESERVE, 0, quantity, order=order, reason="Commande")


def release(variant, quantity, order, actor=None, reason=""):
    return _record(variant, StockMovement.RELEASE, 0, -quantity, order=order, actor=actor, reason=reason)


def ship(variant, quantity, order, actor=None):
    # L'expédition convertit la réservation : physique -q, réservé -q.
    return _record(variant, StockMovement.SHIP, -quantity, -quantity, order=order, actor=actor, reason="Expédition")


def return_restock(variant, quantity, order, actor=None, reason=""):
    return _record(variant, StockMovement.RETURN_RESTOCK, quantity, 0, order=order, actor=actor, reason=reason)


def adjust(variant, delta, actor, reason):
    return _record(variant, StockMovement.ADJUST, delta, 0, actor=actor, reason=reason)
