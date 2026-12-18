import hmac
from datetime import date, datetime, time, timedelta

from django.conf import settings
from django.db.models import Count, F, Q, Sum
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from catalog.models import Variant
from core.audit import audit
from core.errors import ApiError, not_found
from core.permissions import IsAdminRole
from core.utils import paginate
from tryon.models import TryOnEvent

from . import services
from .models import Governorate, Order

SESSION_ID_RE = r"^[A-Za-z0-9_-]{8,64}$"


def serialize_governorate(g):
    return {"code": g.code, "name": g.name, "shippingFeeMillimes": g.shipping_fee_millimes, "leadTimeDays": g.lead_time_days}


class GovernorateListView(APIView):
    def get(self, request):
        return Response([serialize_governorate(g) for g in Governorate.objects.all()])


class ItemSerializer(serializers.Serializer):
    variantId = serializers.IntegerField(min_value=1)
    quantity = serializers.IntegerField(min_value=1, max_value=services.MAX_QTY)
    expectedUnitPriceMillimes = serializers.IntegerField(min_value=0, required=False, allow_null=True, default=None)


class QuoteSerializer(serializers.Serializer):
    items = ItemSerializer(many=True, allow_empty=False, max_length=50)
    governorateCode = serializers.CharField(max_length=3, required=False, allow_null=True, allow_blank=True, default=None)
    promoCode = serializers.CharField(max_length=40, required=False, allow_null=True, allow_blank=True, default=None)


class QuoteView(APIView):
    def post(self, request):
        ser = QuoteSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data
        return Response(services.quote_cart(d["items"], d["governorateCode"] or None, d["promoCode"] or None))


class CustomerSerializer(serializers.Serializer):
    fullName = serializers.CharField(min_length=2, max_length=120)
    phone = serializers.CharField(max_length=32)
    email = serializers.EmailField(required=False, allow_null=True, allow_blank=True, default=None)
    governorateCode = serializers.CharField(max_length=3)
    city = serializers.CharField(max_length=80)
    postalCode = serializers.RegexField(r"^\d{4}$", error_messages={"invalid": "Code postal à 4 chiffres attendu."})
    address = serializers.CharField(min_length=5, max_length=255)


class OrderItemSerializer(ItemSerializer):
    expectedUnitPriceMillimes = serializers.IntegerField(min_value=0)


class OrderCreateSerializer(serializers.Serializer):
    idempotencyKey = serializers.RegexField(r"^[A-Za-z0-9-]{16,64}$")
    items = OrderItemSerializer(many=True, allow_empty=False, max_length=50)
    customer = CustomerSerializer()
    promoCode = serializers.CharField(max_length=40, required=False, allow_null=True, allow_blank=True, default=None)
    paymentMethod = serializers.CharField(max_length=32, required=False, default="cod")
    expectedTotalMillimes = serializers.IntegerField(min_value=0)
    tryonSessionId = serializers.RegexField(SESSION_ID_RE, required=False, allow_null=True, default=None)


class OrderCreateView(APIView):
    def post(self, request):
        ser = OrderCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data
        order, created = services.place_order(d, request.user, d.get("tryonSessionId") or "")
        order = Order.objects.prefetch_related("items", "history").get(pk=order.pk)
        return Response({"order": services.serialize_order_public(order)}, status=201 if created else 200)


class OrderTrackView(APIView):
    def get(self, request, number):
        token = request.query_params.get("token", "")
        order = Order.objects.filter(number=number).prefetch_related("items", "history").first()
        # Comparaison à temps constant ; réponse identique que la commande existe ou non.
        expected = order.tracking_token if order else "x" * 43
        if not token or not hmac.compare_digest(expected.encode(), token.encode()) or order is None:
            raise not_found("Commande introuvable ou lien de suivi invalide.")
        return Response({"order": services.serialize_order_public(order)})


# ------------------------------------------------------------------ administration

class AdminOrderListView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        qs = Order.objects.all()
        st = request.query_params.get("status")
        if st:
            qs = qs.filter(status=st)
        q = (request.query_params.get("q") or "").strip()
        if q:
            qs = qs.filter(Q(number__icontains=q) | Q(full_name__icontains=q) | Q(phone__icontains=q) | Q(email__icontains=q))
        return Response(paginate(request, qs, services.serialize_order_admin, page_size=50))


def _get_order(pk):
    order = Order.objects.filter(pk=pk).prefetch_related("items", "history").first()
    if order is None:
        raise not_found("Commande introuvable.")
    return order


def _detail(pk):
    return services.serialize_order_admin(_get_order(pk), detail=True)


class AdminOrderDetailView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request, pk):
        return Response(_detail(pk))


class StatusSerializer(serializers.Serializer):
    to = serializers.CharField(max_length=20)
    reason = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")


class AdminOrderStatusView(APIView):
    permission_classes = [IsAdminRole]

    def post(self, request, pk):
        _get_order(pk)
        ser = StatusSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        services.change_status(pk, ser.validated_data["to"], ser.validated_data["reason"], request.user, request)
        return Response(_detail(pk))


class PaymentSerializer(serializers.Serializer):
    status = serializers.CharField(max_length=16)


class AdminOrderPaymentView(APIView):
    permission_classes = [IsAdminRole]

    def post(self, request, pk):
        _get_order(pk)
        ser = PaymentSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        services.change_payment_status(pk, ser.validated_data["status"], request.user, request)
        return Response(_detail(pk))


class InspectionSerializer(serializers.Serializer):
    restock = serializers.BooleanField()
    reason = serializers.CharField(max_length=255)


class AdminOrderReturnInspectionView(APIView):
    permission_classes = [IsAdminRole]

    def post(self, request, pk):
        _get_order(pk)
        ser = InspectionSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        services.inspect_return(pk, ser.validated_data["restock"], ser.validated_data["reason"], request.user, request)
        return Response(_detail(pk))


class GovernorateUpdateSerializer(serializers.Serializer):
    shippingFeeMillimes = serializers.IntegerField(min_value=0, max_value=1_000_000, allow_null=True, required=False)
    leadTimeDays = serializers.CharField(max_length=20, allow_blank=True, required=False)


class AdminGovernorateListView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        return Response([serialize_governorate(g) for g in Governorate.objects.all()])


class AdminGovernorateView(APIView):
    permission_classes = [IsAdminRole]

    def _get(self, code):
        g = Governorate.objects.filter(code=code.upper()).first()
        if g is None:
            raise not_found("Gouvernorat introuvable.")
        return g

    def get(self, request, code):
        return Response(serialize_governorate(self._get(code)))

    def patch(self, request, code):
        g = self._get(code)
        ser = GovernorateUpdateSerializer(data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data
        changes = {}
        if "shippingFeeMillimes" in d and d["shippingFeeMillimes"] != g.shipping_fee_millimes:
            changes["shippingFeeMillimes"] = {"from": g.shipping_fee_millimes, "to": d["shippingFeeMillimes"]}
            g.shipping_fee_millimes = d["shippingFeeMillimes"]
        if "leadTimeDays" in d and d["leadTimeDays"] != g.lead_time_days:
            changes["leadTimeDays"] = {"from": g.lead_time_days, "to": d["leadTimeDays"]}
            g.lead_time_days = d["leadTimeDays"]
        g.save()
        if changes:
            audit(request.user, "governorate.updated", g, changes, request)
        return Response(serialize_governorate(g))


def _parse_day(raw, default):
    if not raw:
        return default
    try:
        return date.fromisoformat(raw)
    except ValueError:
        raise ApiError("VALIDATION_ERROR", "Date au format AAAA-MM-JJ attendue.", 400)


class AdminStatsView(APIView):
    """Indicateurs. Les commandes de test (`is_test`, créées en mode démo) sont EXCLUES par défaut ;
    `includeTests=1` permet de les inclure (utile pour une démonstration)."""

    permission_classes = [IsAdminRole]

    def get(self, request):
        today = timezone.localdate()
        day_from = _parse_day(request.query_params.get("from"), today - timedelta(days=29))
        day_to = _parse_day(request.query_params.get("to"), today)
        if day_from > day_to:
            raise ApiError("VALIDATION_ERROR", "La date de début doit précéder la date de fin.", 400)
        tz = timezone.get_current_timezone()
        start = timezone.make_aware(datetime.combine(day_from, time.min), tz)
        end = timezone.make_aware(datetime.combine(day_to + timedelta(days=1), time.min), tz)
        include_tests = request.query_params.get("includeTests") == "1"

        orders = Order.objects.all() if include_tests else Order.objects.filter(is_test=False)
        in_range = orders.filter(created_at__gte=start, created_at__lt=end)
        pending = orders.filter(status__in=[Order.RECUE, Order.CONFIRMEE, Order.EN_PREPARATION]).count()
        collected = in_range.filter(payment_status=Order.PAY_COLLECTED).aggregate(n=Count("pk"), total=Sum("total_millimes"))
        by_status = dict(in_range.values_list("status").annotate(n=Count("pk")))

        threshold = settings.AQUA_STOCK_ALERT_THRESHOLD
        low = (
            Variant.objects.active().filter(product__status="active")
            .annotate(avail=F("stock_on_hand") - F("stock_reserved"))
            .filter(avail__lte=threshold).select_related("product").order_by("avail", "sku")[:50]
        )

        events = TryOnEvent.objects.filter(created_at__gte=start, created_at__lt=end)
        top = (
            events.values("variant_id", "variant__sku", "variant__product__name")
            .annotate(sessions=Count("session_id", distinct=True), events=Count("pk"))
            .order_by("-sessions", "variant__sku")[:10]
        )
        session_ids = set(events.values_list("session_id", flat=True).distinct())
        converted = set(
            orders.filter(tryon_session_id__in=session_ids, created_at__gte=start)
            .values_list("tryon_session_id", flat=True).distinct()
        ) if session_ids else set()
        n_sessions = len(session_ids)
        return Response({
            "from": day_from.isoformat(),
            "to": day_to.isoformat(),
            "testOrdersExcluded": not include_tests,
            "pendingOrders": pending,
            "ordersInPeriod": in_range.count(),
            "ordersByStatus": by_status,
            "collectedSalesMillimes": collected["total"] or 0,
            "collectedOrders": collected["n"],
            "stockAlertThreshold": threshold,
            "stockAlerts": [
                {"variantId": v.pk, "sku": v.sku, "productName": v.product.name, "label": v.label,
                 "available": max(0, v.avail), "onHand": v.stock_on_hand, "reserved": v.stock_reserved}
                for v in low
            ],
            "topTriedVariants": [
                {"variantId": t["variant_id"], "sku": t["variant__sku"], "productName": t["variant__product__name"],
                 "sessions": t["sessions"], "events": t["events"]}
                for t in top
            ],
            "tryOnSessions": n_sessions,
            "tryOnSessionsWithOrder": len(converted),
            "tryOnConversionRate": round(len(converted) / n_sessions, 4) if n_sessions else None,
        })
