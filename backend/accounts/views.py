import hashlib

from django.conf import settings
from django.contrib.auth import authenticate, login, logout, password_validation
from django.core.cache import cache
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from catalog.models import Product, Variant
from core.errors import ApiError, not_found
from core.permissions import IsAuthenticatedUser
from core.utils import client_ip
from orders.models import Governorate, Order
from orders.services import STATUS_LABELS, normalize_phone, serialize_order_public
from tryon.models import SavedConfiguration

from .models import Address, Favorite, User


def serialize_user(u):
    return {"id": u.pk, "email": u.email, "fullName": u.full_name, "phone": u.phone, "role": u.role}


@method_decorator(ensure_csrf_cookie, name="dispatch")
class CsrfView(APIView):
    def get(self, request):
        return Response({"ok": True})


class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(max_length=128, trim_whitespace=False)
    fullName = serializers.CharField(max_length=120)
    phone = serializers.CharField(max_length=32, required=False, allow_blank=True, default="")


class RegisterView(APIView):
    def post(self, request):
        ser = RegisterSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data
        email = d["email"].strip().lower()
        phone = ""
        if d["phone"]:
            phone = normalize_phone(d["phone"])
            if phone is None:
                raise ApiError("VALIDATION_ERROR", "Numéro de téléphone invalide.", 400,
                               {"fields": {"phone": ["Format attendu : +216 XX XXX XXX ou 8 chiffres."]}})
        candidate = User(email=email, full_name=d["fullName"])
        try:
            password_validation.validate_password(d["password"], candidate)
        except DjangoValidationError as exc:
            raise ApiError("VALIDATION_ERROR", "Mot de passe trop faible.", 400, {"fields": {"password": list(exc.messages)}})
        if User.objects.filter(email__iexact=email).exists():
            raise ApiError("EMAIL_TAKEN", "Un compte existe déjà avec cette adresse e-mail.", 409)
        try:
            # Le rôle n'est JAMAIS lu depuis la requête : toujours « customer ».
            user = User.objects.create_user(email=email, password=d["password"], full_name=d["fullName"].strip(),
                                            phone=phone, role=User.ROLE_CUSTOMER)
        except IntegrityError:
            raise ApiError("EMAIL_TAKEN", "Un compte existe déjà avec cette adresse e-mail.", 409)
        login(request, user, backend="django.contrib.auth.backends.ModelBackend")
        return Response(serialize_user(user), status=201)


class LoginSerializer(serializers.Serializer):
    email = serializers.CharField(max_length=254)
    password = serializers.CharField(max_length=128, trim_whitespace=False)


def _login_key(request, email):
    raw = f"{client_ip(request)}|{email.strip().lower()}"
    return "login-fail:" + hashlib.sha256(raw.encode()).hexdigest()


class LoginView(APIView):
    """Connexion limitée : AQUA_LOGIN_MAX_FAILURES échecs par fenêtre AQUA_LOGIN_WINDOW_SECONDS, par IP + e-mail."""

    def post(self, request):
        ser = LoginSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        email = ser.validated_data["email"].strip().lower()
        key = _login_key(request, email)
        failures = cache.get(key, 0)
        if failures >= settings.AQUA_LOGIN_MAX_FAILURES:
            minutes = settings.AQUA_LOGIN_WINDOW_SECONDS // 60
            raise ApiError("LOGIN_RATE_LIMITED",
                           f"Trop de tentatives de connexion. Réessayez dans {minutes} minutes.", 429,
                           {"retryAfterSeconds": settings.AQUA_LOGIN_WINDOW_SECONDS})
        user = authenticate(request, email=email, password=ser.validated_data["password"])
        if user is None or not user.is_active:
            if cache.add(key, 1, settings.AQUA_LOGIN_WINDOW_SECONDS) is False:
                try:
                    cache.incr(key)
                except ValueError:
                    cache.set(key, 1, settings.AQUA_LOGIN_WINDOW_SECONDS)
            raise ApiError("INVALID_CREDENTIALS", "E-mail ou mot de passe incorrect.", 400)
        cache.delete(key)
        login(request, user)
        return Response(serialize_user(user))


class LogoutView(APIView):
    def post(self, request):
        logout(request)
        return Response(status=204)


class MeView(APIView):
    permission_classes = [IsAuthenticatedUser]

    def get(self, request):
        return Response(serialize_user(request.user))


# ------------------------------------------------------------------ adresses

class AddressSerializer(serializers.Serializer):
    label = serializers.CharField(max_length=60, required=False, allow_blank=True, default="")
    fullName = serializers.CharField(max_length=120)
    phone = serializers.CharField(max_length=32)
    governorateCode = serializers.CharField(max_length=3)
    city = serializers.CharField(max_length=80)
    postalCode = serializers.RegexField(r"^\d{4}$")
    address = serializers.CharField(max_length=255)
    isDefault = serializers.BooleanField(required=False, default=False)

    def validate_phone(self, value):
        phone = normalize_phone(value)
        if phone is None:
            raise serializers.ValidationError("Format attendu : +216 XX XXX XXX ou 8 chiffres.")
        return phone

    def validate_governorateCode(self, value):
        gov = Governorate.objects.filter(code=value.upper()).first()
        if gov is None:
            raise serializers.ValidationError("Gouvernorat inconnu.")
        return gov


def serialize_address(a):
    return {
        "id": a.pk, "label": a.label, "fullName": a.full_name, "phone": a.phone, "governorateCode": a.governorate_id,
        "governorateName": a.governorate.name, "city": a.city, "postalCode": a.postal_code, "address": a.address,
        "isDefault": a.is_default,
    }


def _apply_address(addr, d):
    mapping = {"label": "label", "fullName": "full_name", "phone": "phone", "governorateCode": "governorate",
               "city": "city", "postalCode": "postal_code", "address": "address", "isDefault": "is_default"}
    for src, dst in mapping.items():
        if src in d:
            setattr(addr, dst, d[src])


class AddressListView(APIView):
    permission_classes = [IsAuthenticatedUser]

    def get(self, request):
        return Response([serialize_address(a) for a in request.user.addresses.select_related("governorate")])

    def post(self, request):
        ser = AddressSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        if request.user.addresses.count() >= 20:
            raise ApiError("LIMIT_REACHED", "20 adresses maximum.", 400)
        addr = Address(user=request.user)
        _apply_address(addr, ser.validated_data)
        if addr.is_default:
            request.user.addresses.update(is_default=False)
        addr.save()
        return Response(serialize_address(addr), status=201)


class AddressDetailView(APIView):
    permission_classes = [IsAuthenticatedUser]

    def _get(self, request, pk):
        addr = request.user.addresses.select_related("governorate").filter(pk=pk).first()
        if addr is None:
            raise not_found("Adresse introuvable.")
        return addr

    def patch(self, request, pk):
        addr = self._get(request, pk)
        ser = AddressSerializer(data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        _apply_address(addr, ser.validated_data)
        if ser.validated_data.get("isDefault"):
            request.user.addresses.exclude(pk=addr.pk).update(is_default=False)
        addr.save()
        return Response(serialize_address(addr))

    def delete(self, request, pk):
        self._get(request, pk).delete()
        return Response(status=204)


# ------------------------------------------------------------------ favoris

class FavoriteListView(APIView):
    permission_classes = [IsAuthenticatedUser]

    def get(self, request):
        favs = request.user.favorites.select_related("product", "product__category", "product__brand")
        out = []
        for f in favs:
            p = f.product
            variants = list(p.variants.active())
            out.append({
                "productId": p.pk, "slug": p.slug, "name": p.name,
                "available": p.status == Product.STATUS_ACTIVE and bool(variants),
                "priceFromMillimes": min((v.price_millimes for v in variants), default=None),
                "image": (p.images.order_by("sort", "pk").first().url if p.images.exists() else None),
                "addedAt": f.created_at.isoformat(),
            })
        return Response(out)

    def post(self, request):
        pid = request.data.get("productId") if isinstance(request.data, dict) else None
        if not isinstance(pid, int) or isinstance(pid, bool):
            raise ApiError("VALIDATION_ERROR", "productId entier attendu.", 400)
        product = Product.objects.filter(pk=pid, status=Product.STATUS_ACTIVE).first()
        if product is None:
            raise not_found("Produit introuvable.")
        Favorite.objects.get_or_create(user=request.user, product=product)
        return Response({"productId": product.pk}, status=201)


class FavoriteDetailView(APIView):
    permission_classes = [IsAuthenticatedUser]

    def delete(self, request, product_id):
        request.user.favorites.filter(product_id=product_id).delete()
        return Response(status=204)


# ------------------------------------------------------------------ commandes du client

class AccountOrderListView(APIView):
    permission_classes = [IsAuthenticatedUser]

    def get(self, request):
        orders = Order.objects.filter(user=request.user).prefetch_related("items")
        return Response([
            {"number": o.number, "status": o.status, "statusLabel": STATUS_LABELS[o.status], "paymentStatus": o.payment_status,
             "totalMillimes": o.total_millimes, "itemCount": sum(i.quantity for i in o.items.all()),
             "createdAt": o.created_at.isoformat()}
            for o in orders
        ])


class AccountOrderDetailView(APIView):
    permission_classes = [IsAuthenticatedUser]

    def get(self, request, number):
        # Filtré par propriétaire : la commande d'un autre client renvoie 404 (aucune fuite).
        order = Order.objects.filter(user=request.user, number=number).prefetch_related("items", "history").first()
        if order is None:
            raise not_found("Commande introuvable.")
        return Response(serialize_order_public(order))


# ------------------------------------------------------------------ configurations enregistrées

def _variant_state(v):
    if v is None:
        return None
    active = v.archived_at is None and v.product.status == Product.STATUS_ACTIVE
    return {
        "variantId": v.pk, "sku": v.sku, "productName": v.product.name, "productSlug": v.product.slug,
        "colorName": v.color_name, "colorHex": v.color_hex, "priceMillimes": v.price_millimes,
        "available": v.available if active else 0, "active": active,
    }


def serialize_configuration(c):
    return {
        "id": c.pk, "name": c.name,
        "goggles": _variant_state(c.goggles_variant),
        "cap": _variant_state(c.cap_variant),
        "createdAt": c.created_at.isoformat(),
    }


class ConfigurationSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=80)
    gogglesVariantId = serializers.IntegerField(required=False, allow_null=True, default=None)
    capVariantId = serializers.IntegerField(required=False, allow_null=True, default=None)


class ConfigurationListView(APIView):
    permission_classes = [IsAuthenticatedUser]

    def get(self, request):
        qs = request.user.configurations.select_related("goggles_variant__product", "cap_variant__product")
        return Response([serialize_configuration(c) for c in qs])

    def post(self, request):
        ser = ConfigurationSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data
        if not d["gogglesVariantId"] and not d["capVariantId"]:
            raise ApiError("VALIDATION_ERROR", "Choisissez au moins des lunettes ou un bonnet.", 400)

        def pick(vid, slot):
            if not vid:
                return None
            v = Variant.objects.active().select_related("product").filter(
                pk=vid, product__status=Product.STATUS_ACTIVE, product__try_on_slot=slot).first()
            if v is None:
                raise ApiError("VALIDATION_ERROR", "Variante inconnue ou incompatible avec cet emplacement.", 400)
            return v

        if request.user.configurations.count() >= 50:
            raise ApiError("LIMIT_REACHED", "50 configurations maximum.", 400)
        c = SavedConfiguration.objects.create(
            user=request.user, name=d["name"], goggles_variant=pick(d["gogglesVariantId"], "goggles"),
            cap_variant=pick(d["capVariantId"], "cap"),
        )
        return Response(serialize_configuration(c), status=201)


class ConfigurationDetailView(APIView):
    permission_classes = [IsAuthenticatedUser]

    def delete(self, request, pk):
        deleted, _ = request.user.configurations.filter(pk=pk).delete()
        if not deleted:
            raise not_found("Configuration introuvable.")
        return Response(status=204)
