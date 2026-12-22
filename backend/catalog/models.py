from django.conf import settings
from django.db import models
from django.db.models import F, Q


class Category(models.Model):
    slug = models.SlugField(max_length=80, unique=True)
    name = models.CharField(max_length=120)
    sort = models.IntegerField(default=0)

    class Meta:
        ordering = ["sort", "name"]
        verbose_name_plural = "categories"

    def __str__(self):
        return self.name


class Brand(models.Model):
    slug = models.SlugField(max_length=80, unique=True)
    name = models.CharField(max_length=120)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class Product(models.Model):
    STATUS_DRAFT = "draft"
    STATUS_ACTIVE = "active"
    STATUS_ARCHIVED = "archived"
    STATUS_CHOICES = [(STATUS_DRAFT, "Brouillon"), (STATUS_ACTIVE, "Publié"), (STATUS_ARCHIVED, "Archivé")]
    SLOT_CHOICES = [("goggles", "Lunettes"), ("cap", "Bonnet")]

    slug = models.SlugField(max_length=120, unique=True)
    name = models.CharField(max_length=160)
    short_description = models.CharField(max_length=300, blank=True)
    description = models.TextField(blank=True)
    material = models.CharField(max_length=255, blank=True)
    dimensions = models.CharField(max_length=255, blank=True)
    care = models.TextField(blank=True)
    size_guide = models.TextField(blank=True)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default=STATUS_DRAFT, db_index=True)
    category = models.ForeignKey(Category, on_delete=models.PROTECT, related_name="products")
    brand = models.ForeignKey(Brand, on_delete=models.PROTECT, related_name="products")
    try_on_slot = models.CharField(max_length=16, choices=SLOT_CHOICES, null=True, blank=True)
    try_on_ready = models.BooleanField(default=False)
    tags = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["category__sort", "name"]
        constraints = [
            models.CheckConstraint(condition=Q(status__in=["draft", "active", "archived"]), name="product_status_valid"),
        ]

    def __str__(self):
        return self.name


class VariantQuerySet(models.QuerySet):
    def active(self):
        return self.filter(archived_at__isnull=True)


class Variant(models.Model):
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="variants")
    sku = models.CharField(max_length=64, unique=True)
    color_name = models.CharField(max_length=60)
    color_hex = models.CharField(max_length=7)
    size = models.CharField(max_length=20, blank=True)
    price_millimes = models.PositiveIntegerField()
    compare_at_millimes = models.PositiveIntegerField(null=True, blank=True)
    stock_on_hand = models.IntegerField(default=0)
    stock_reserved = models.IntegerField(default=0)
    # Géométrie 3D partagée par plusieurs coloris.
    model = models.ForeignKey("tryon.Model3D", null=True, blank=True, on_delete=models.SET_NULL, related_name="variants")
    sort = models.IntegerField(default=0)
    archived_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    objects = VariantQuerySet.as_manager()

    class Meta:
        ordering = ["sort", "id"]
        constraints = [
            models.CheckConstraint(condition=Q(stock_on_hand__gte=0), name="variant_on_hand_gte_0"),
            models.CheckConstraint(condition=Q(stock_reserved__gte=0), name="variant_reserved_gte_0"),
            models.CheckConstraint(condition=Q(stock_reserved__lte=F("stock_on_hand")), name="variant_reserved_lte_on_hand"),
            models.CheckConstraint(condition=Q(price_millimes__gt=0), name="variant_price_gt_0"),
        ]

    def __str__(self):
        return f"{self.sku}"

    @property
    def available(self):
        return max(0, self.stock_on_hand - self.stock_reserved)

    @property
    def is_archived(self):
        return self.archived_at is not None

    @property
    def label(self):
        parts = [self.color_name]
        if self.size:
            parts.append(f"taille {self.size}")
        return ", ".join(parts)


class ProductImage(models.Model):
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="images")
    variant = models.ForeignKey(Variant, null=True, blank=True, on_delete=models.SET_NULL, related_name="images")
    # Fichier téléversé (MEDIA_ROOT public) ou URL statique (ex. /images/produits/x.webp du frontend).
    file = models.FileField(upload_to="products/", blank=True)
    external_url = models.CharField(max_length=500, blank=True)
    alt = models.CharField(max_length=200, blank=True)
    sort = models.IntegerField(default=0)

    class Meta:
        ordering = ["sort", "id"]

    @property
    def url(self):
        if self.file:
            return self.file.url
        return self.external_url


class StockMovement(models.Model):
    RESERVE = "reserve"
    RELEASE = "release"
    SHIP = "ship"
    RETURN_RESTOCK = "return_restock"
    ADJUST = "adjust"
    KIND_CHOICES = [
        (RESERVE, "Réservation"),
        (RELEASE, "Libération"),
        (SHIP, "Expédition"),
        (RETURN_RESTOCK, "Remise en stock après retour"),
        (ADJUST, "Ajustement"),
    ]

    variant = models.ForeignKey(Variant, on_delete=models.PROTECT, related_name="movements")
    kind = models.CharField(max_length=20, choices=KIND_CHOICES)
    # Variation signée du stock physique et du stock réservé.
    on_hand_delta = models.IntegerField(default=0)
    reserved_delta = models.IntegerField(default=0)
    on_hand_after = models.IntegerField()
    reserved_after = models.IntegerField()
    order = models.ForeignKey("orders.Order", null=True, blank=True, on_delete=models.PROTECT, related_name="stock_movements")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    reason = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            # Une commande ne réserve / libère / expédie / remet en stock une variante qu'UNE fois.
            models.UniqueConstraint(
                fields=["order", "variant", "kind"],
                condition=Q(order__isnull=False) & Q(kind__in=["reserve", "release", "ship", "return_restock"]),
                name="stock_movement_once_per_order",
            ),
            models.CheckConstraint(
                condition=Q(kind__in=["reserve", "release", "ship", "return_restock", "adjust"]),
                name="stock_movement_kind_valid",
            ),
        ]
