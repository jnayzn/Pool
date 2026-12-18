from rest_framework.response import Response
from rest_framework.views import APIView

from core.errors import ApiError, not_found
from core.permissions import IsAdminRole

from . import services
from .images import MAX_IMAGE_BYTES
from .models import AiJob


class AdminAiJobListView(APIView):
    """POST multipart : `modelId`, `images` (4 à 8 fichiers), `views` (une vue par image, même ordre),
    `proceduralKey` optionnel (placeholder réutilisé par la simulation)."""

    permission_classes = [IsAdminRole]

    def get(self, request):
        qs = AiJob.objects.all()
        model_id = request.query_params.get("modelId")
        if model_id:
            qs = qs.filter(model_id=model_id)
        return Response([services.serialize_job(j) for j in qs[:100]])

    def post(self, request):
        try:
            model_id = int(request.data.get("modelId"))
        except (TypeError, ValueError):
            raise ApiError("VALIDATION_ERROR", "modelId entier attendu.", 400)
        uploads = request.FILES.getlist("images")
        views = request.data.getlist("views") if hasattr(request.data, "getlist") else []
        files = []
        for i, f in enumerate(uploads):
            data = f.read(MAX_IMAGE_BYTES + 1)  # au-delà : refus « trop lourde » par le contrôle
            files.append((f.name, data, views[i] if i < len(views) else ""))
        job = services.create_job(model_id, files, request.data.get("proceduralKey") or None, request.user, request)
        return Response(services.serialize_job(job), status=201)


def _job(pk):
    if not AiJob.objects.filter(pk=pk).exists():
        raise not_found("Tâche introuvable.")


class AdminAiJobDetailView(APIView):
    """Chaque consultation fait avancer la simulation (aucun appel réseau)."""

    permission_classes = [IsAdminRole]

    def get(self, request, pk):
        _job(pk)
        return Response(services.serialize_job(services.poll_job(pk)))


class AdminAiJobStartView(APIView):
    permission_classes = [IsAdminRole]

    def post(self, request, pk):
        _job(pk)
        return Response(services.serialize_job(services.start_job(pk, request.user, request)))


class AdminAiJobValidateView(APIView):
    permission_classes = [IsAdminRole]

    def post(self, request, pk):
        _job(pk)
        return Response(services.serialize_job(services.validate_job(pk, request.user, request)))
