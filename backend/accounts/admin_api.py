from django.db.models import Count, Q
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from core.audit import audit
from core.errors import ApiError, not_found
from core.permissions import IsAdminRole
from core.utils import paginate

from .models import User


def serialize_customer(u):
    return {
        "id": u.pk, "email": u.email, "fullName": u.full_name, "phone": u.phone, "role": u.role,
        "isActive": u.is_active, "orderCount": getattr(u, "order_count", None),
        "dateJoined": u.date_joined.isoformat(), "lastLogin": u.last_login.isoformat() if u.last_login else None,
    }


class AdminCustomerListView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        qs = User.objects.annotate(order_count=Count("orders")).order_by("-date_joined")
        role = request.query_params.get("role")
        if role:
            qs = qs.filter(role=role)
        q = (request.query_params.get("q") or "").strip()
        if q:
            qs = qs.filter(Q(email__icontains=q) | Q(full_name__icontains=q) | Q(phone__icontains=q))
        return Response(paginate(request, qs, serialize_customer, page_size=50))


class CustomerUpdateSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=["customer", "admin"], required=False)
    isActive = serializers.BooleanField(required=False)


class AdminCustomerDetailView(APIView):
    permission_classes = [IsAdminRole]

    def _get(self, pk):
        u = User.objects.annotate(order_count=Count("orders")).filter(pk=pk).first()
        if u is None:
            raise not_found("Utilisateur introuvable.")
        return u

    def get(self, request, pk):
        return Response(serialize_customer(self._get(pk)))

    def patch(self, request, pk):
        u = self._get(pk)
        ser = CustomerUpdateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data
        if u.pk == request.user.pk and (d.get("role") == "customer" or d.get("isActive") is False):
            raise ApiError("SELF_LOCKOUT", "Vous ne pouvez pas retirer vos propres droits d'administration.", 409)
        if "role" in d and d["role"] != u.role:
            audit(request.user, "user.role_changed", u, {"from": u.role, "to": d["role"]}, request)
            u.role = d["role"]
        if "isActive" in d and d["isActive"] != u.is_active:
            audit(request.user, "user.active_changed", u, {"from": u.is_active, "to": d["isActive"]}, request)
            u.is_active = d["isActive"]
        u.save()
        return Response(serialize_customer(u))
