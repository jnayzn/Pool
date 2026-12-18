from django.conf import settings
from django.db import connection
from rest_framework.response import Response
from rest_framework.views import APIView

from ai.providers import ai_simulated
from payments.providers import online_payment_simulated

from .audit import serialize_audit
from .models import AuditLog
from .permissions import IsAdminRole
from .utils import demo_mode, paginate


class ConfigView(APIView):
    def get(self, request):
        return Response({
            "demoMode": demo_mode(),
            "environment": settings.AQUA_ENV,
            "aiSimulated": ai_simulated(),
            "onlinePaymentSimulated": online_payment_simulated(),
            "currency": "TND",
        })


class HealthView(APIView):
    def get(self, request):
        with connection.cursor() as cur:
            cur.execute("SELECT 1")
        return Response({"status": "ok"})


class AdminAuditView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        qs = AuditLog.objects.select_related("actor")
        action = request.query_params.get("action")
        if action:
            qs = qs.filter(action__startswith=action)
        target = request.query_params.get("targetType")
        if target:
            qs = qs.filter(target_type=target)
        return Response(paginate(request, qs, serialize_audit, page_size=50))
