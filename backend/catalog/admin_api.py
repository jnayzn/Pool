"""API d'administration du catalogue (rôle admin vérifié côté serveur)."""
import uuid

from django.conf import settings
from django.core.files.base import ContentFile
from django.db import transaction
from django.db.models import ProtectedError
from django.utils import timezone
from rest_framework import generics, serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from core.audit import audit
from core.base_data import is_demo_product
from core.errors import ApiError, not_found
from core.permissions import IsAdminRole
from core.utils import demo_mode
from orders.models import Promotion
from tryon.models import Model3D

from . import photos, stock
from .models import Brand, Category, Product, ProductImage, Variant
from .views import product_detail, serialize_image


class AdminMixin:
    permission_classes = [IsAdminRole]
    pagination_class = None
    audit_name = ""

    def perform_create(self, serializer):
        obj = serializer.save()
        audit(self.request.user, f"{self.audit_name}.created", obj, {}, self.request)

    def perform_update(self, serializer):
        obj = serializer.save()
        audit(self.request.user, f"{self.audit_name}.updated", obj, dict(serializer.initial_data) if isinstance(serializer.initial_data, dict) else {}, self.request)

    def perform_destroy(self, instance):
        try:
            with transaction.atomic():
                audit(self.request.user, f"{self.audit_name}.deleted", instance, {}, self.request)
                instance.delete()
        except ProtectedError:
            raise ApiError("IN_USE", "Suppression impossible : cet élément est encore utilisé. Archivez-le plutôt.", 409)


# ------------------------------------------------------------------ catégories / marques / promotions

class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ["id", "slug", "name", "sort"]


class BrandSerializer(serializers.ModelSerializer):
    class Meta:
        model = Brand
        fields = ["id", "slug", "name"]


class PromotionSerializer(serializers.ModelSerializer):
    minSubtotalMillimes = serializers.IntegerField(source="min_subtotal_millimes", min_value=0, required=False)
    startsAt = serializers.DateTimeField(source="starts_at", allow_null=True, required=False)
    endsAt = serializers.DateTimeField(source="ends_at", allow_null=True, required=False)

    class Meta:
        model = Promotion
        fields = ["id", "code", "label", "kind", "value", "minSubtotalMillimes", "active", "startsAt", "endsAt"]

    def validate_code(self, value):
        return value.strip().upper()

    def validate(self, attrs):
        kind = attrs.get("kind", getattr(self.instance, "kind", "percent"))
        value = attrs.get("value", getattr(self.instance, "value", 0))
        if kind == "percent" and not 1 <= value <= 100:
            raise serializers.ValidationError({"value": ["Pourcentage entre 1 et 100."]})
        return attrs


class CategoryList(AdminMixin, generics.ListCreateAPIView):
    queryset = Category.objects.all()
    serializer_class = CategorySerializer
    audit_name = "category"


class CategoryDetail(AdminMixin, generics.RetrieveUpdateDestroyAPIView):
    queryset = Category.objects.all()
    serializer_class = CategorySerializer
    audit_name = "category"


class BrandList(AdminMixin, generics.ListCreateAPIView):
    queryset = Brand.objects.all()
    serializer_class = BrandSerializer
    audit_name = "brand"


class BrandDetail(AdminMixin, generics.RetrieveUpdateDestroyAPIView):
    queryset = Brand.objects.all()
    serializer_class = BrandSerializer
    audit_name = "brand"


class PromotionList(AdminMixin, generics.ListCreateAPIView):
    queryset = Promotion.objects.all()
    serializer_class = PromotionSerializer
    audit_name = "promotion"


class PromotionDetail(AdminMixin, generics.RetrieveUpdateDestroyAPIView):
    queryset = Promotion.objects.all()
    serializer_class = PromotionSerializer
    audit_name = "promotion"


# ------------------------------------------------------------------ produits

class ProductWriteSerializer(serializers.ModelSerializer):
    shortDescription = serializers.CharField(source="short_description", max_length=300, allow_blank=True, required=False)
    sizeGuide = serializers.CharField(source="size_guide", allow_blank=True, required=False)
    categoryId = serializers.PrimaryKeyRelatedField(source="category", queryset=Category.objects.all())
    brandId = serializers.PrimaryKeyRelatedField(source="brand", queryset=Brand.objects.all())
    tryOnSlot = serializers.ChoiceField(source="try_on_slot", choices=["goggles", "cap"], allow_null=True, required=False)
    tryOnReady = serializers.BooleanField(source="try_on_ready", required=False)
    tags = serializers.ListField(child=serializers.CharField(max_length=40), max_length=20, required=False)

    class Meta:
        model = Product
        fields = ["slug", "name", "shortDescription", "description", "material", "dimensions", "care", "sizeGuide",
                  "status", "categoryId", "brandId", "tryOnSlot", "tryOnReady", "tags"]

    def validate(self, attrs):
        ready = attrs.get("try_on_ready", getattr(self.instance, "try_on_ready", False))
        slot = attrs.get("try_on_slot", getattr(self.instance, "try_on_slot", None))
        if ready and not slot:
            raise serializers.ValidationError({"tryOnReady": ["Choisissez d'abord l'emplacement d'essayage (lunettes ou bonnet)."]})
        return attrs


def admin_product(p):
    data = product_detail(p, list(p.variants.all().select_related("model", "model__published_version")))
    data["variants"] = [serialize_admin_variant(v) for v in p.variants.all().select_related("model")]
    data["images"] = [serialize_image(i) for i in p.images.all()]
    data["createdAt"] = p.created_at.isoformat()
    data["updatedAt"] = p.updated_at.isoformat()
    return data


SENSITIVE_PRODUCT_FIELDS = {"status", "try_on_ready"}


class AdminProductListView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        qs = Product.objects.select_related("category", "brand").prefetch_related("variants", "images")
        st = request.query_params.get("status")
        if st:
            qs = qs.filter(status=st)
        q = request.query_params.get("q")
        if q:
            qs = qs.filter(name__icontains=q)
        out, demo = [], demo_mode()
        for p in qs:
            variants = list(p.variants.all())
            active = [v for v in variants if v.archived_at is None]
            out.append({
                "id": p.pk, "slug": p.slug, "name": p.name, "status": p.status,
                "category": {"id": p.category_id, "name": p.category.name},
                "brand": {"id": p.brand_id, "name": p.brand.name},
                "tryOnSlot": p.try_on_slot, "tryOnReady": p.try_on_ready,
                "image": next((i.url for i in sorted(p.images.all(), key=lambda i: (i.sort, i.pk))), None),
                "variantCount": len(active), "archivedVariantCount": len(variants) - len(active),
                "priceFromMillimes": min((v.price_millimes for v in active), default=None),
                "available": sum(v.available for v in active),
                "updatedAt": p.updated_at.isoformat(),
                "demo": demo and is_demo_product(p, [v.sku for v in variants]),
            })
        return Response(out)

    def post(self, request):
        ser = ProductWriteSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        product = ser.save()
        audit(request.user, "product.created", product, {"status": product.status}, request)
        return Response(admin_product(product), status=201)


def _get_product(pk):
    p = Product.objects.select_related("category", "brand").filter(pk=pk).first()
    if p is None:
        raise not_found("Produit introuvable.")
    return p


class AdminProductDetailView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request, pk):
        return Response(admin_product(_get_product(pk)))

    def patch(self, request, pk):
        product = _get_product(pk)
        before = {f: getattr(product, f) for f in SENSITIVE_PRODUCT_FIELDS}
        ser = ProductWriteSerializer(product, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        product = ser.save()
        changes = {f: {"from": before[f], "to": getattr(product, f)} for f in SENSITIVE_PRODUCT_FIELDS
                   if before[f] != getattr(product, f)}
        if "status" in changes:
            audit(request.user, "product.status_changed", product, changes, request)
        elif changes:
            audit(request.user, "product.updated", product, changes, request)
        return Response(admin_product(product))

    def delete(self, request, pk):
        product = _get_product(pk)
        try:
            with transaction.atomic():
                audit(request.user, "product.deleted", product, {}, request)
                product.delete()
        except ProtectedError:
            raise ApiError("PRODUCT_HAS_ORDERS",
                           "Ce produit a des commandes ou un historique de stock : archivez-le au lieu de le supprimer.", 409)
        return Response(status=204)


# ------------------------------------------------------------------ variantes

def serialize_admin_variant(v):
    return {
        "id": v.pk, "productId": v.product_id, "sku": v.sku, "colorName": v.color_name, "colorHex": v.color_hex,
        "size": v.size or None, "priceMillimes": v.price_millimes, "compareAtMillimes": v.compare_at_millimes,
        "stockOnHand": v.stock_on_hand, "stockReserved": v.stock_reserved, "available": v.available,
        "modelId": v.model_id, "sort": v.sort, "archived": v.archived_at is not None,
        "archivedAt": v.archived_at.isoformat() if v.archived_at else None,
    }


class VariantWriteSerializer(serializers.Serializer):
    sku = serializers.RegexField(r"^[A-Za-z0-9-]{3,64}$")
    colorName = serializers.CharField(max_length=60)
    colorHex = serializers.RegexField(r"^#[0-9A-Fa-f]{6}$")
    size = serializers.CharField(max_length=20, allow_blank=True, allow_null=True, required=False)
    priceMillimes = serializers.IntegerField(min_value=1, max_value=100_000_000)
    compareAtMillimes = serializers.IntegerField(min_value=1, allow_null=True, required=False)
    modelId = serializers.IntegerField(allow_null=True, required=False)
    sort = serializers.IntegerField(required=False)
    initialStock = serializers.IntegerField(min_value=0, max_value=100000, required=False)


FIELD_MAP = {"sku": "sku", "colorName": "color_name", "colorHex": "color_hex", "size": "size",
             "priceMillimes": "price_millimes", "compareAtMillimes": "compare_at_millimes", "modelId": "model_id", "sort": "sort"}


def _apply_variant(variant, data, product):
    if "modelId" in data and data["modelId"] is not None:
        model = Model3D.objects.filter(pk=data["modelId"]).first()
        if model is None or (product.try_on_slot and model.slot != product.try_on_slot):
            raise ApiError("VALIDATION_ERROR", "Modèle 3D inconnu ou incompatible avec l'emplacement du produit.", 400)
    for src, dst in FIELD_MAP.items():
        if src in data:
            value = data[src]
            if src == "size":
                value = value or ""
            if src == "sku":
                value = value.upper()
            setattr(variant, dst, value)


class AdminVariantListView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request, pk):
        product = _get_product(pk)
        return Response([serialize_admin_variant(v) for v in product.variants.all()])

    def post(self, request, pk):
        product = _get_product(pk)
        ser = VariantWriteSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data
        if Variant.objects.filter(sku__iexact=d["sku"]).exists():
            raise ApiError("SKU_TAKEN", "Cette référence (SKU) existe déjà.", 409)
        with transaction.atomic():
            v = Variant(product=product)
            _apply_variant(v, d, product)
            v.save()
            audit(request.user, "variant.created", v, {"priceMillimes": v.price_millimes}, request)
            if d.get("initialStock"):
                v = Variant.objects.select_for_update().get(pk=v.pk)
                stock.adjust(v, d["initialStock"], request.user, "Stock initial")
                audit(request.user, "stock.adjusted", v, {"delta": d["initialStock"], "reason": "Stock initial"}, request)
        return Response(serialize_admin_variant(v), status=201)


class AdminVariantDetailView(APIView):
    permission_classes = [IsAdminRole]

    def _get(self, pk, variant_id):
        v = Variant.objects.select_related("product").filter(pk=variant_id, product_id=pk).first()
        if v is None:
            raise not_found("Variante introuvable.")
        return v

    def get(self, request, pk, variant_id):
        return Response(serialize_admin_variant(self._get(pk, variant_id)))

    def patch(self, request, pk, variant_id):
        v = self._get(pk, variant_id)
        ser = VariantWriteSerializer(data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        d = dict(ser.validated_data)
        d.pop("initialStock", None)  # le stock ne se modifie que par mouvement (endpoint /stock)
        if "sku" in d and Variant.objects.filter(sku__iexact=d["sku"]).exclude(pk=v.pk).exists():
            raise ApiError("SKU_TAKEN", "Cette référence (SKU) existe déjà.", 409)
        old_price, old_compare = v.price_millimes, v.compare_at_millimes
        _apply_variant(v, d, v.product)
        v.save()
        if (old_price, old_compare) != (v.price_millimes, v.compare_at_millimes):
            audit(request.user, "variant.price_changed", v, {
                "priceMillimes": {"from": old_price, "to": v.price_millimes},
                "compareAtMillimes": {"from": old_compare, "to": v.compare_at_millimes},
            }, request)
        return Response(serialize_admin_variant(v))

    def delete(self, request, pk, variant_id):
        v = self._get(pk, variant_id)
        if v.order_items.exists() or v.movements.exists():
            raise ApiError("VARIANT_IN_USE", "Variante déjà commandée ou mouvementée : archivez-la au lieu de la supprimer.", 409)
        audit(request.user, "variant.deleted", v, {}, request)
        v.delete()
        return Response(status=204)


class AdminVariantArchiveView(APIView):
    permission_classes = [IsAdminRole]

    def post(self, request, pk):
        v = Variant.objects.filter(pk=pk).first()
        if v is None:
            raise not_found("Variante introuvable.")
        restore = request.data.get("restore") is True if isinstance(request.data, dict) else False
        if restore:
            v.archived_at = None
        elif v.archived_at is None:
            v.archived_at = timezone.now()
        v.save(update_fields=["archived_at"])
        audit(request.user, "variant.unarchived" if restore else "variant.archived", v, {}, request)
        return Response(serialize_admin_variant(v))


class StockAdjustSerializer(serializers.Serializer):
    delta = serializers.IntegerField(min_value=-100000, max_value=100000)
    reason = serializers.CharField(min_length=3, max_length=255)

    def validate_delta(self, value):
        if value == 0:
            raise serializers.ValidationError("La variation ne peut pas être nulle.")
        return value


class AdminVariantStockView(APIView):
    permission_classes = [IsAdminRole]

    def post(self, request, pk):
        ser = StockAdjustSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data
        with transaction.atomic():
            v = Variant.objects.select_for_update().filter(pk=pk).first()
            if v is None:
                raise not_found("Variante introuvable.")
            before = v.stock_on_hand
            if before + d["delta"] < v.stock_reserved:
                raise ApiError("STOCK_ADJUST_INVALID",
                               f"Ajustement impossible : le stock physique ({before + d['delta']}) deviendrait inférieur "
                               f"aux unités réservées par des commandes ({v.stock_reserved}).", 409)
            stock.adjust(v, d["delta"], request.user, d["reason"])
            audit(request.user, "stock.adjusted", v, {"delta": d["delta"], "reason": d["reason"],
                                                      "onHand": {"from": before, "to": v.stock_on_hand}}, request)
        return Response(serialize_admin_variant(v))


# ------------------------------------------------------------------ images

def _positioned(product):
    return list(product.images.order_by("sort", "pk"))


def _own_variant(product, value):
    if value in (None, ""):
        return None
    if not str(value).isdigit() or not product.variants.filter(pk=value).exists():
        raise ApiError("VALIDATION_ERROR", "Variante inconnue pour ce produit.", 400)
    return int(value)


class AdminProductImageView(APIView):
    permission_classes = [IsAdminRole]

    def post(self, request, pk):
        product = _get_product(pk)
        upload = request.FILES.get("file")
        if upload is None:
            raise ApiError("VALIDATION_ERROR", "Ajoutez une image (champ « file »).", 400)
        if upload.size > settings.AQUA_IMAGE_MAX_BYTES:
            raise ApiError("IMAGE_TOO_LARGE", f"Image trop lourde ({settings.AQUA_IMAGE_MAX_BYTES // (1024 * 1024)} Mo maximum).", 400)
        variant_id = _own_variant(product, request.data.get("variantId"))
        data = photos.optimise(upload.read())
        last = _positioned(product)[-1:]
        image = ProductImage(product=product, variant_id=variant_id, alt=(request.data.get("alt") or "")[:200],
                             sort=last[0].sort + 1 if last else 0)
        image.file.save(f"{uuid.uuid4().hex}.webp", ContentFile(data), save=True)
        audit(request.user, "product_image.added", product, {"imageId": image.pk}, request)
        return Response(serialize_image(image), status=201)


class ImagePatchSerializer(serializers.Serializer):
    alt = serializers.CharField(max_length=200, allow_blank=True, required=False)
    variantId = serializers.IntegerField(allow_null=True, required=False)
    position = serializers.IntegerField(min_value=0, required=False)


class AdminProductImageDetailView(APIView):
    permission_classes = [IsAdminRole]

    def _get(self, pk, image_id):
        image = ProductImage.objects.filter(pk=image_id, product_id=pk).first()
        if image is None:
            raise not_found("Image introuvable.")
        return image

    def patch(self, request, pk, image_id):
        """Texte alternatif, variante associée et place parmi les photos (0 = photo principale)."""
        image, product = self._get(pk, image_id), _get_product(pk)
        ser = ImagePatchSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data
        with transaction.atomic():
            if "alt" in d:
                image.alt = d["alt"]
            if "variantId" in d:
                image.variant_id = _own_variant(product, d["variantId"])
            image.save(update_fields=["alt", "variant"])
            if "position" in d:
                others = [i for i in _positioned(product) if i.pk != image.pk]
                others.insert(d["position"], image)
                for index, item in enumerate(others):
                    ProductImage.objects.filter(pk=item.pk).update(sort=index)
            audit(request.user, "product_image.updated", product, {"imageId": image.pk, **d}, request)
        return Response([serialize_image(i) for i in _positioned(product)])

    def delete(self, request, pk, image_id):
        image = self._get(pk, image_id)
        if image.file:
            image.file.delete(save=False)
        image.delete()
        audit(request.user, "product_image.deleted", _get_product(pk), {"imageId": image_id}, request)
        return Response(status=204)
