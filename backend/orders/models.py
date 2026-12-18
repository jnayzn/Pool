from django.conf import settings
from django.db import models
from django.db.models import Q


class Governorate(models.Model):
    code = models.CharField(max_length=3, primary_key=True)
    name = models.CharField(max_length=60)
    # NULL = aucun tarif configuré -> livraison impossible (SHIPPING_UNAVAILABLE).
    shipping_fee_millimes = models.PositiveIntegerField(null=True, blank=True)
    lead_time_days = models.CharField(max_length=20, blank=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class Promotion(models.Model):
    KIND_PERCENT = "percent"
    KIND_FIXED = "fixed"
    KIND_CHOICES = [(KIND_PERCENT, "Pourcentage"), (KIND_FIXED, "Montant fixe (millimes)")]

    code = models.CharField(max_length=40, unique=True)
    label = models.CharField(max_length=120, blank=True)
    kind = models.CharField(max_length=10, choices=KIND_CHOICES, default=KIND_PERCENT)
    value = models.PositiveIntegerField()
    min_subtotal_millimes = models.PositiveIntegerField(default=0)
    active = models.BooleanField(default=True)
    starts_at = models.DateTimeField(null=True, blank=True)
    ends_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["code"]
        constraints = [
            models.CheckConstraint(condition=~Q(kind="percent") | Q(value__lte=100), name="promotion_percent_lte_100"),
        ]

    def __str__(self):
        return self.code


class OrderCounter(models.Model):
    year = models.PositiveIntegerField(primary_key=True)
    last_value = models.PositiveIntegerField(default=0)


class Order(models.Model):
    RECUE = "recue"
    CONFIRMEE = "confirmee"
    EN_PREPARATION = "en_preparation"
    EXPEDIEE = "expediee"
    LIVREE = "livree"
    ANNULEE = "annulee"
    RETOURNEE = "retournee"
    STATUS_CHOICES = [
        (RECUE, "Reçue"),
        (CONFIRMEE, "Confirmée"),
        (EN_PREPARATION, "En préparation"),
        (EXPEDIEE, "Expédiée"),
        (LIVREE, "Livrée"),
        (ANNULEE, "Annulée"),
        (RETOURNEE, "Retournée"),
    ]
    PAY_PENDING = "en_attente"
    PAY_COLLECTED = "encaisse"
    PAY_REFUNDED = "rembourse"
    PAY_FAILED = "echec"
    PAYMENT_STATUS_CHOICES = [
        (PAY_PENDING, "En attente"),
        (PAY_COLLECTED, "Encaissé"),
        (PAY_REFUNDED, "Remboursé"),
        (PAY_FAILED, "Échec"),
    ]

    number = models.CharField(max_length=20, unique=True)
    tracking_token = models.CharField(max_length=64, unique=True)
    idempotency_key = models.CharField(max_length=64, unique=True)
    request_fingerprint = models.CharField(max_length=64)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="orders")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=RECUE, db_index=True)
    payment_method = models.CharField(max_length=32, default="cod")
    payment_status = models.CharField(max_length=16, choices=PAYMENT_STATUS_CHOICES, default=PAY_PENDING)
    payment_reference = models.CharField(max_length=80, blank=True)
    # Coordonnées figées au moment de la commande.
    full_name = models.CharField(max_length=120)
    phone = models.CharField(max_length=32)
    email = models.EmailField(blank=True)
    governorate = models.ForeignKey(Governorate, on_delete=models.PROTECT)
    governorate_name = models.CharField(max_length=60)
    city = models.CharField(max_length=80)
    postal_code = models.CharField(max_length=4)
    address = models.CharField(max_length=255)
    promo_code = models.CharField(max_length=40, blank=True)
    subtotal_millimes = models.PositiveIntegerField()
    discount_millimes = models.PositiveIntegerField(default=0)
    shipping_millimes = models.PositiveIntegerField()
    total_millimes = models.PositiveIntegerField()
    is_test = models.BooleanField(default=False, db_index=True)
    tryon_session_id = models.CharField(max_length=64, blank=True, db_index=True)
    stock_released_at = models.DateTimeField(null=True, blank=True)
    shipped_at = models.DateTimeField(null=True, blank=True)
    return_inspected_at = models.DateTimeField(null=True, blank=True)
    return_restocked = models.BooleanField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(status__in=["recue", "confirmee", "en_preparation", "expediee", "livree", "annulee", "retournee"]),
                name="order_status_valid",
            ),
            models.CheckConstraint(
                condition=Q(payment_status__in=["en_attente", "encaisse", "rembourse", "echec"]),
                name="order_payment_status_valid",
            ),
            # Une commande annulée a forcément libéré sa réservation (une seule fois, horodatée).
            models.CheckConstraint(
                condition=~Q(status="annulee") | Q(stock_released_at__isnull=False),
                name="order_cancelled_has_released_stock",
            ),
            # On ne peut pas à la fois avoir expédié et libéré la réservation.
            models.CheckConstraint(
                condition=Q(stock_released_at__isnull=True) | Q(shipped_at__isnull=True),
                name="order_not_released_and_shipped",
            ),
            models.CheckConstraint(
                condition=Q(total_millimes=models.F("subtotal_millimes") - models.F("discount_millimes") + models.F("shipping_millimes")),
                name="order_total_consistent",
            ),
        ]

    def __str__(self):
        return self.number


class OrderItem(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="items")
    # PROTECT : une variante commandée ne peut pas être supprimée (seulement archivée).
    variant = models.ForeignKey("catalog.Variant", on_delete=models.PROTECT, related_name="order_items")
    # Valeurs figées : l'archivage ou la modification du catalogue n'altère pas la commande.
    sku = models.CharField(max_length=64)
    product_name = models.CharField(max_length=160)
    variant_label = models.CharField(max_length=120)
    unit_price_millimes = models.PositiveIntegerField()
    quantity = models.PositiveIntegerField()
    line_total_millimes = models.PositiveIntegerField()

    class Meta:
        ordering = ["id"]
        constraints = [
            models.CheckConstraint(condition=Q(quantity__gte=1) & Q(quantity__lte=10), name="order_item_quantity_1_10"),
            models.CheckConstraint(
                condition=Q(line_total_millimes=models.F("unit_price_millimes") * models.F("quantity")),
                name="order_item_line_total",
            ),
            models.UniqueConstraint(fields=["order", "variant"], name="order_item_variant_once"),
        ]


class OrderStatusHistory(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="history")
    from_status = models.CharField(max_length=20, blank=True)
    to_status = models.CharField(max_length=20)
    reason = models.CharField(max_length=255, blank=True)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    actor_label = models.CharField(max_length=120, blank=True)
    at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["at", "id"]
