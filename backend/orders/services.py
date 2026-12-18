"""Panier, commande, statuts et stock — toute la logique transactionnelle des commandes."""
import hashlib
import json
import secrets

from django.db import IntegrityError, transaction
from django.utils import timezone

from catalog import stock
from catalog.models import Product, Variant
from core.audit import audit
from core.errors import ApiError
from core.money import format_tnd, percent_of
from core.utils import demo_mode

from .models import Governorate, Order, OrderCounter, OrderItem, OrderStatusHistory, Promotion

MAX_QTY = 10

TRANSITIONS = {
    Order.RECUE: {Order.CONFIRMEE, Order.ANNULEE},
    Order.CONFIRMEE: {Order.EN_PREPARATION, Order.ANNULEE},
    Order.EN_PREPARATION: {Order.EXPEDIEE, Order.ANNULEE},
    Order.EXPEDIEE: {Order.LIVREE},
    Order.LIVREE: {Order.RETOURNEE},
    Order.ANNULEE: set(),
    Order.RETOURNEE: set(),
}
STATUS_LABELS = dict(Order.STATUS_CHOICES)

PAYMENT_TRANSITIONS = {
    Order.PAY_PENDING: {Order.PAY_COLLECTED, Order.PAY_FAILED},
    Order.PAY_FAILED: {Order.PAY_PENDING, Order.PAY_COLLECTED},
    Order.PAY_COLLECTED: {Order.PAY_REFUNDED},
    Order.PAY_REFUNDED: set(),
}


# ---------------------------------------------------------------- panier / devis

def merge_items(items):
    """Fusionne les lignes d'une même variante. Retourne [(variant_id, qty, expected_price|None)]."""
    merged = {}
    for item in items:
        vid = item["variantId"]
        if vid in merged:
            merged[vid][0] += item["quantity"]
        else:
            merged[vid] = [item["quantity"], item.get("expectedUnitPriceMillimes")]
    result = []
    for vid, (qty, expected) in merged.items():
        if qty > MAX_QTY:
            raise ApiError(
                "VALIDATION_ERROR", f"Quantité maximale par article : {MAX_QTY}.", 400,
                {"fields": {"items": [f"Variante {vid} : {qty} demandés, {MAX_QTY} au maximum."]}},
            )
        result.append((vid, qty, expected))
    return result


def find_promotion(code):
    if not code:
        return None
    promo = Promotion.objects.filter(code__iexact=code.strip(), active=True).first()
    if promo is None:
        return None
    now = timezone.now()
    if (promo.starts_at and promo.starts_at > now) or (promo.ends_at and promo.ends_at < now):
        return None
    return promo


def shipping_unavailable_message(gov):
    return (
        f"Aucun tarif de livraison n'est configuré pour le gouvernorat de {gov.name}. "
        "Nous ne pouvons pas encore y livrer : choisissez une autre adresse de livraison ou contactez-nous."
    )


def compute_quote(merged, variants_by_id, governorate_code, promo_code):
    lines = []
    errors = []
    subtotal = 0
    for vid, qty, expected in merged:
        v = variants_by_id.get(vid)
        if v is None or v.archived_at is not None or v.product.status != Product.STATUS_ACTIVE:
            lines.append({
                "variantId": vid, "sku": v.sku if v else None, "productName": v.product.name if v else None,
                "variantLabel": v.label if v else None, "unitPriceMillimes": v.price_millimes if v else None,
                "quantity": qty, "lineTotalMillimes": 0, "available": 0, "priceChanged": False,
                "previousUnitPriceMillimes": None, "problem": "UNAVAILABLE",
            })
            continue
        price = v.price_millimes
        changed = expected is not None and expected != price
        problem = "STOCK_INSUFFICIENT" if qty > v.available else None
        line_total = price * qty
        subtotal += line_total
        lines.append({
            "variantId": v.pk, "sku": v.sku, "productName": v.product.name, "variantLabel": v.label,
            "unitPriceMillimes": price, "quantity": qty, "lineTotalMillimes": line_total, "available": v.available,
            "priceChanged": changed, "previousUnitPriceMillimes": expected if changed else None, "problem": problem,
        })

    discount = 0
    promo_out = None
    if promo_code:
        promo = find_promotion(promo_code)
        if promo is None:
            errors.append({"code": "PROMO_INVALID", "message": f"Le code « {promo_code} » n'est pas valide ou a expiré."})
        elif subtotal < promo.min_subtotal_millimes:
            errors.append({
                "code": "PROMO_MIN_SUBTOTAL",
                "message": f"Le code {promo.code} s'applique dès {format_tnd(promo.min_subtotal_millimes)} d'achats.",
            })
        else:
            if promo.kind == Promotion.KIND_PERCENT:
                discount = percent_of(subtotal, promo.value)
            else:
                discount = min(promo.value, subtotal)
            promo_out = {"code": promo.code, "label": promo.label or promo.code}

    shipping = None
    shipping_available = True
    if governorate_code:
        gov = Governorate.objects.filter(code=str(governorate_code).upper()).first()
        if gov is None:
            shipping_available = False
            errors.append({"code": "GOVERNORATE_UNKNOWN", "message": "Gouvernorat inconnu."})
        elif gov.shipping_fee_millimes is None:
            shipping_available = False
            errors.append({"code": "SHIPPING_UNAVAILABLE", "message": shipping_unavailable_message(gov)})
        else:
            shipping = gov.shipping_fee_millimes

    total = subtotal - discount + shipping if shipping is not None else None
    return {
        "lines": lines,
        "subtotalMillimes": subtotal,
        "discountMillimes": discount,
        "shippingMillimes": shipping,
        "totalMillimes": total,
        "shippingAvailable": shipping_available,
        "promo": promo_out,
        "errors": errors,
    }


def quote_cart(items, governorate_code, promo_code):
    merged = merge_items(items)
    ids = [vid for vid, _, _ in merged]
    variants = {v.pk: v for v in Variant.objects.filter(pk__in=ids).select_related("product")}
    return compute_quote(merged, variants, governorate_code, promo_code)


# ---------------------------------------------------------------- commande

def normalize_phone(raw):
    digits = "".join(ch for ch in raw if ch.isdigit() or ch == "+")
    if digits.startswith("+216"):
        digits = digits[4:]
    elif digits.startswith("00216"):
        digits = digits[5:]
    if len(digits) != 8 or not digits.isdigit():
        return None
    return f"+216 {digits[0:2]} {digits[2:5]} {digits[5:8]}"


def fingerprint(merged, customer, promo_code, payment_method):
    canonical = {
        "items": sorted([[vid, qty] for vid, qty, _ in merged]),
        "customer": {k: (customer.get(k) or "") for k in sorted(customer)},
        "promo": (promo_code or "").strip().upper(),
        "payment": payment_method,
    }
    return hashlib.sha256(json.dumps(canonical, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def _next_number(now):
    year = now.year
    OrderCounter.objects.bulk_create([OrderCounter(year=year, last_value=0)], ignore_conflicts=True)
    counter = OrderCounter.objects.select_for_update().get(year=year)
    counter.last_value += 1
    counter.save(update_fields=["last_value"])
    return f"AQ-{year}-{counter.last_value:06d}"


def _replay(existing, fp):
    if existing.request_fingerprint != fp:
        raise ApiError(
            "IDEMPOTENCY_CONFLICT",
            "Cette clé de commande a déjà été utilisée pour une commande différente. Rechargez la page pour recommencer.",
            409,
        )
    return existing, False


def place_order(data, user, tryon_session_id=""):
    """Crée la commande. Retourne (order, created). Lève ApiError sinon."""
    from payments.providers import get_payment_provider

    key = data["idempotencyKey"]
    merged = merge_items(data["items"])
    customer = dict(data["customer"])
    phone = normalize_phone(customer["phone"])
    if phone is None:
        raise ApiError("VALIDATION_ERROR", "Numéro de téléphone invalide.", 400,
                       {"fields": {"customer": {"phone": ["Format attendu : +216 XX XXX XXX ou 8 chiffres."]}}})
    customer["phone"] = phone
    customer["governorateCode"] = customer["governorateCode"].upper()
    customer["email"] = (customer.get("email") or "").strip().lower()
    promo_code = (data.get("promoCode") or "").strip()
    payment_method = data.get("paymentMethod") or "cod"
    fp = fingerprint(merged, customer, promo_code, payment_method)

    existing = Order.objects.filter(idempotency_key=key).first()
    if existing is not None:
        return _replay(existing, fp)

    provider = get_payment_provider(payment_method)
    gov = Governorate.objects.filter(code=customer["governorateCode"]).first()
    if gov is None:
        raise ApiError("VALIDATION_ERROR", "Gouvernorat inconnu.", 400,
                       {"fields": {"customer": {"governorateCode": ["Gouvernorat inconnu."]}}})
    if gov.shipping_fee_millimes is None:
        raise ApiError("SHIPPING_UNAVAILABLE", shipping_unavailable_message(gov), 422, {"governorateCode": gov.code})

    try:
        with transaction.atomic():
            ids = sorted(vid for vid, _, _ in merged)
            # Verrou des variantes, toujours dans l'ordre des id (évite les interblocages).
            locked = list(
                Variant.objects.select_for_update(of=("self",)).filter(pk__in=ids).select_related("product").order_by("pk")
            )
            variants = {v.pk: v for v in locked}
            # Double soumission concurrente : la première requête a pu valider pendant l'attente du verrou.
            existing = Order.objects.filter(idempotency_key=key).first()
            if existing is not None:
                return _replay(existing, fp)
            quote = compute_quote(merged, variants, gov.code, promo_code)
            if any(line["problem"] for line in quote["lines"]):
                raise ApiError("STOCK_INSUFFICIENT", "Certains articles ne sont plus disponibles dans la quantité demandée.",
                               409, {"quote": quote})
            if any(line["priceChanged"] for line in quote["lines"]):
                raise ApiError("PRICE_CHANGED", "Le prix de certains articles a changé. Vérifiez votre panier puis validez à nouveau.",
                               409, {"quote": quote})
            promo_errors = [e for e in quote["errors"] if e["code"].startswith("PROMO")]
            if promo_errors:
                raise ApiError(promo_errors[0]["code"], promo_errors[0]["message"], 422, {"quote": quote})
            expected_total = data.get("expectedTotalMillimes")
            if expected_total is not None and expected_total != quote["totalMillimes"]:
                raise ApiError("TOTAL_CHANGED", f"Le total est désormais de {format_tnd(quote['totalMillimes'])}. Merci de le confirmer.",
                               409, {"quote": quote})

            now = timezone.now()
            order = Order.objects.create(
                number=_next_number(now),
                tracking_token=secrets.token_urlsafe(32),
                idempotency_key=key,
                request_fingerprint=fp,
                user=user if (user is not None and user.is_authenticated) else None,
                payment_method=payment_method,
                full_name=customer["fullName"].strip(),
                phone=phone,
                email=customer["email"],
                governorate=gov,
                governorate_name=gov.name,
                city=customer["city"].strip(),
                postal_code=customer["postalCode"],
                address=customer["address"].strip(),
                promo_code=quote["promo"]["code"] if quote["promo"] else "",
                subtotal_millimes=quote["subtotalMillimes"],
                discount_millimes=quote["discountMillimes"],
                shipping_millimes=quote["shippingMillimes"],
                total_millimes=quote["totalMillimes"],
                is_test=demo_mode(),
                tryon_session_id=tryon_session_id or "",
            )
            for line in quote["lines"]:
                v = variants[line["variantId"]]
                OrderItem.objects.create(
                    order=order, variant=v, sku=v.sku, product_name=v.product.name, variant_label=v.label,
                    unit_price_millimes=line["unitPriceMillimes"], quantity=line["quantity"],
                    line_total_millimes=line["lineTotalMillimes"],
                )
                stock.reserve(v, line["quantity"], order)
            OrderStatusHistory.objects.create(order=order, from_status="", to_status=Order.RECUE,
                                              reason="Commande passée", actor=order.user,
                                              actor_label="client" if order.user else "invité")
            provider.on_order_created(order)
            return order, True
    except IntegrityError:
        # Double soumission concurrente : l'autre requête a gagné la clé d'idempotence.
        existing = Order.objects.filter(idempotency_key=key).first()
        if existing is not None:
            return _replay(existing, fp)
        raise


# ---------------------------------------------------------------- statuts

def _lock_items_variants(order):
    items = list(order.items.all())
    ids = sorted({i.variant_id for i in items})
    variants = {v.pk: v for v in Variant.objects.select_for_update().filter(pk__in=ids).order_by("pk")}
    return items, variants


def release_reservation(order, actor=None, reason=""):
    """Libère la réservation d'une commande (UNE seule fois). `order` doit être verrouillée.

    Retourne True si la libération a eu lieu, False si elle avait déjà été faite.
    Double garde-fou : `stock_released_at` + contrainte d'unicité des mouvements (commande, variante, release).
    """
    if order.stock_released_at is not None or order.shipped_at is not None:
        return False
    items, variants = _lock_items_variants(order)
    for item in items:
        stock.release(variants[item.variant_id], item.quantity, order, actor=actor, reason=reason or "Annulation")
    order.stock_released_at = timezone.now()
    order.save(update_fields=["stock_released_at", "updated_at"])
    return True


def _ship(order, actor):
    if order.shipped_at is not None:
        return
    items, variants = _lock_items_variants(order)
    for item in items:
        stock.ship(variants[item.variant_id], item.quantity, order, actor=actor)
    order.shipped_at = timezone.now()
    order.save(update_fields=["shipped_at", "updated_at"])


def change_status(order_id, to_status, reason, actor, request=None):
    with transaction.atomic():
        order = Order.objects.select_for_update().get(pk=order_id)
        current = order.status
        if to_status not in STATUS_LABELS:
            raise ApiError("VALIDATION_ERROR", "Statut inconnu.", 400, {"fields": {"to": ["Statut inconnu."]}})
        if to_status not in TRANSITIONS[current]:
            raise ApiError(
                "INVALID_TRANSITION",
                f"Passage de « {STATUS_LABELS[current]} » à « {STATUS_LABELS[to_status]} » impossible.",
                409,
                {"from": current, "to": to_status, "allowed": sorted(TRANSITIONS[current])},
            )
        if to_status in (Order.ANNULEE, Order.RETOURNEE) and not (reason or "").strip():
            raise ApiError("REASON_REQUIRED", "Indiquez le motif de l'annulation ou du retour.", 400)
        if to_status == Order.ANNULEE:
            release_reservation(order, actor, reason)
        elif to_status == Order.EXPEDIEE:
            _ship(order, actor)
        order.status = to_status
        order.save(update_fields=["status", "updated_at"])
        OrderStatusHistory.objects.create(
            order=order, from_status=current, to_status=to_status, reason=(reason or "")[:255],
            actor=actor if actor and actor.is_authenticated else None,
            actor_label=actor.email if actor and actor.is_authenticated else "système",
        )
        audit(actor, "order.status_changed", order, {"from": current, "to": to_status, "reason": reason or ""}, request,
              label=order.number)
        return order


def change_payment_status(order_id, to_status, actor, request=None):
    with transaction.atomic():
        order = Order.objects.select_for_update().get(pk=order_id)
        current = order.payment_status
        if to_status not in PAYMENT_TRANSITIONS:
            raise ApiError("VALIDATION_ERROR", "Statut de paiement inconnu.", 400)
        if to_status not in PAYMENT_TRANSITIONS[current]:
            raise ApiError("INVALID_TRANSITION", f"Paiement : passage de {current} à {to_status} impossible.", 409,
                           {"from": current, "to": to_status, "allowed": sorted(PAYMENT_TRANSITIONS[current])})
        order.payment_status = to_status
        order.save(update_fields=["payment_status", "updated_at"])
        audit(actor, "order.payment_status_changed", order, {"from": current, "to": to_status}, request, label=order.number)
        return order


def inspect_return(order_id, restock, reason, actor, request=None):
    with transaction.atomic():
        order = Order.objects.select_for_update().get(pk=order_id)
        if order.status != Order.RETOURNEE:
            raise ApiError("INVALID_STATE", "Le contrôle de retour n'est possible que pour une commande retournée.", 409)
        if order.return_inspected_at is not None:
            raise ApiError("ALREADY_INSPECTED", "Ce retour a déjà été contrôlé.", 409)
        if not (reason or "").strip():
            raise ApiError("REASON_REQUIRED", "Indiquez le résultat du contrôle.", 400)
        if restock:
            items, variants = _lock_items_variants(order)
            for item in items:
                stock.return_restock(variants[item.variant_id], item.quantity, order, actor=actor, reason=reason)
        order.return_inspected_at = timezone.now()
        order.return_restocked = bool(restock)
        order.save(update_fields=["return_inspected_at", "return_restocked", "updated_at"])
        audit(actor, "order.return_inspected", order, {"restock": bool(restock), "reason": reason}, request, label=order.number)
        return order


# ---------------------------------------------------------------- sérialisation

def serialize_order_public(order):
    return {
        "number": order.number,
        "trackingToken": order.tracking_token,
        "status": order.status,
        "statusLabel": STATUS_LABELS[order.status],
        "paymentMethod": order.payment_method,
        "paymentStatus": order.payment_status,
        "customer": {
            "fullName": order.full_name,
            "phone": order.phone,
            "email": order.email or None,
            "governorateCode": order.governorate_id,
            "city": order.city,
            "postalCode": order.postal_code,
            "address": order.address,
        },
        "governorateName": order.governorate_name,
        "items": [
            {
                "sku": i.sku,
                "productName": i.product_name,
                "variantLabel": i.variant_label,
                "unitPriceMillimes": i.unit_price_millimes,
                "quantity": i.quantity,
                "lineTotalMillimes": i.line_total_millimes,
            }
            for i in order.items.all()
        ],
        "promoCode": order.promo_code or None,
        "subtotalMillimes": order.subtotal_millimes,
        "discountMillimes": order.discount_millimes,
        "shippingMillimes": order.shipping_millimes,
        "totalMillimes": order.total_millimes,
        "history": [
            {"from": h.from_status or None, "to": h.to_status, "at": h.at.isoformat(), "reason": h.reason}
            for h in order.history.all()
        ],
        "createdAt": order.created_at.isoformat(),
    }


def serialize_order_admin(order, detail=False):
    data = {
        "id": order.pk,
        "number": order.number,
        "status": order.status,
        "statusLabel": STATUS_LABELS[order.status],
        "paymentMethod": order.payment_method,
        "paymentStatus": order.payment_status,
        "fullName": order.full_name,
        "phone": order.phone,
        "governorateName": order.governorate_name,
        "totalMillimes": order.total_millimes,
        "isTest": order.is_test,
        "userId": order.user_id,
        "createdAt": order.created_at.isoformat(),
        "allowedTransitions": sorted(TRANSITIONS[order.status]),
    }
    if detail:
        data.update(serialize_order_public(order))
        data.pop("trackingToken", None)
        data.update({
            "id": order.pk,
            "isTest": order.is_test,
            "userId": order.user_id,
            "paymentReference": order.payment_reference,
            "tryonSessionId": order.tryon_session_id or None,
            "stockReleasedAt": order.stock_released_at.isoformat() if order.stock_released_at else None,
            "shippedAt": order.shipped_at.isoformat() if order.shipped_at else None,
            "returnInspectedAt": order.return_inspected_at.isoformat() if order.return_inspected_at else None,
            "returnRestocked": order.return_restocked,
            "allowedTransitions": sorted(TRANSITIONS[order.status]),
            "allowedPaymentTransitions": sorted(PAYMENT_TRANSITIONS[order.payment_status]),
            "history": [
                {"from": h.from_status or None, "to": h.to_status, "at": h.at.isoformat(), "reason": h.reason,
                 "actor": h.actor_label}
                for h in order.history.all()
            ],
            "items": [
                {"variantId": i.variant_id, "sku": i.sku, "productName": i.product_name, "variantLabel": i.variant_label,
                 "unitPriceMillimes": i.unit_price_millimes, "quantity": i.quantity, "lineTotalMillimes": i.line_total_millimes}
                for i in order.items.all()
            ],
        })
    return data
