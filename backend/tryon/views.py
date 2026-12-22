from django.db import transaction
from django.http import FileResponse
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from catalog.models import Product, Variant
from core.audit import audit
from core.errors import ApiError, not_found
from core.permissions import IsAdminRole

from . import services
from .models import Compatibility, Model3D, ModelVersion, Swimmer, TryOnEvent

SESSION_ID_RE = r"^[A-Za-z0-9_-]{8,64}$"


def _is_admin(request):
    return request.user.is_authenticated and getattr(request.user, "role", None) == "admin"


def compatibility_matrix(goggles_ids=None, cap_ids=None):
    goggles = Model3D.objects.filter(slot="goggles")
    caps = Model3D.objects.filter(slot="cap")
    if goggles_ids is not None:
        goggles = goggles.filter(pk__in=goggles_ids)
    if cap_ids is not None:
        caps = caps.filter(pk__in=cap_ids)
    rows = {(c.goggles_model_id, c.cap_model_id): c for c in Compatibility.objects.all()}
    out = []
    for g in goggles.order_by("pk"):
        for c in caps.order_by("pk"):
            row = rows.get((g.pk, c.pk))
            out.append({
                "gogglesModelId": g.pk,
                "capModelId": c.pk,
                "status": row.status if row else "validated",
                "note": row.note if row else "",
            })
    return out


class TryOnCatalogView(APIView):
    def get(self, request):
        variants = (
            Variant.objects.active()
            .filter(product__status=Product.STATUS_ACTIVE, product__try_on_ready=True,
                    model__isnull=False, model__published_version__isnull=False)
            .select_related("product", "model", "model__published_version")
            .prefetch_related("images", "product__images")
            .order_by("product__pk", "sort", "pk")  # ordre de création : le premier article est celui proposé par défaut en cabine
        )
        items = {}
        for v in variants:
            key = (v.product_id, v.model_id)
            if key not in items:
                model = v.model
                version = model.published_version
                items[key] = {
                    "productId": v.product_id,
                    "productSlug": v.product.slug,
                    "productName": v.product.name,
                    "slot": model.slot,
                    "modelId": model.pk,
                    "modelName": model.name,
                    "version": services.serialize_version(version),
                    "proceduralKey": (version.procedural_key or model.procedural_key) if version.kind == "procedural" else None,
                    "placeholder": version.kind == "procedural",
                    "variants": [],
                    "thumbnail": None,
                }
            own = [i.url for i in v.images.all()] or [i.url for i in v.product.images.all()]
            items[key]["variants"].append({
                "image": own[0] if own else None,
                "imageHover": own[1] if len(own) > 1 else None,
                "id": v.pk, "sku": v.sku, "colorName": v.color_name, "colorHex": v.color_hex,
                "priceMillimes": v.price_millimes, "compareAtMillimes": v.compare_at_millimes, "available": v.available,
            })
        for item in items.values():
            item["thumbnail"] = item["variants"][0]["image"]
        goggles = [i for i in items.values() if i["slot"] == "goggles"]
        caps = [i for i in items.values() if i["slot"] == "cap"]
        swimmer = Swimmer.objects.order_by("pk").first()
        return Response({
            "swimmerId": swimmer.pk if swimmer else "nageur-reference",
            "goggles": goggles,
            "caps": caps,
            "compatibility": compatibility_matrix({i["modelId"] for i in goggles}, {i["modelId"] for i in caps}),
        })


class TryOnEventSerializer(serializers.Serializer):
    sessionId = serializers.RegexField(SESSION_ID_RE)
    variantId = serializers.IntegerField()
    kind = serializers.ChoiceField(choices=["view", "select"])


class TryOnEventView(APIView):
    def post(self, request):
        ser = TryOnEventSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data
        variant = Variant.objects.active().filter(pk=d["variantId"]).first()
        if variant is None:
            raise ApiError("VALIDATION_ERROR", "Variante inconnue.", 400, {"fields": {"variantId": ["Variante inconnue."]}})
        TryOnEvent.objects.create(session_id=d["sessionId"], variant=variant, kind=d["kind"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class ModelVersionFileView(APIView):
    """GLB : version publiée = public ; brouillon / archivée = administrateurs uniquement (404 sinon)."""

    def get(self, request, pk):
        version = ModelVersion.objects.filter(pk=pk).first()
        if version is None or version.kind != "glb" or not version.file_path:
            raise not_found("Fichier introuvable.")
        if version.status != ModelVersion.STATUS_PUBLISHED and not _is_admin(request):
            raise not_found("Fichier introuvable.")
        path = services.private_path(version.file_path)
        if not path.exists():
            raise not_found("Fichier introuvable.")
        response = FileResponse(open(path, "rb"), content_type="model/gltf-binary")
        response["Content-Disposition"] = f'inline; filename="modele-{version.model_id}-v{version.version}.glb"'
        response["X-Content-Type-Options"] = "nosniff"
        if version.status == ModelVersion.STATUS_PUBLISHED:
            response["Cache-Control"] = "public, max-age=86400, immutable"
            response["ETag"] = f'"{version.sha256}"'
        else:
            response["Cache-Control"] = "private, no-store"
        return response


# ------------------------------------------------------------------ administration

def serialize_model(m, with_versions=False):
    data = {
        "id": m.pk,
        "name": m.name,
        "slot": m.slot,
        "kind": m.kind,
        "proceduralKey": m.procedural_key,
        "publishedVersion": services.serialize_version(m.published_version, admin=True) if m.published_version_id else None,
        "versionCount": m.versions.count(),
        "variantCount": m.variants.count(),
        "createdAt": m.created_at.isoformat(),
    }
    if with_versions:
        data["versions"] = [services.serialize_version(v, admin=True)
                            for v in m.versions.select_related("created_by").order_by("-version")]
    return data


class ModelCreateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=160)
    slot = serializers.ChoiceField(choices=["goggles", "cap"])


class AdminModelListView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        return Response([serialize_model(m) for m in Model3D.objects.select_related("published_version").all()])

    def post(self, request):
        ser = ModelCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        m = Model3D.objects.create(name=ser.validated_data["name"], slot=ser.validated_data["slot"], kind="glb")
        audit(request.user, "model.created", m, {"slot": m.slot}, request)
        return Response(serialize_model(m, with_versions=True), status=201)


def _get_model(pk):
    m = Model3D.objects.select_related("published_version").filter(pk=pk).first()
    if m is None:
        raise not_found("Modèle 3D introuvable.")
    return m


class AdminModelDetailView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request, pk):
        return Response(serialize_model(_get_model(pk), with_versions=True))


class AdminModelVersionUploadView(APIView):
    permission_classes = [IsAdminRole]

    def post(self, request, pk):
        _get_model(pk)
        upload = request.FILES.get("file")
        if upload is None:
            raise ApiError("VALIDATION_ERROR", "Ajoutez un fichier .glb (champ « file »).", 400)
        from django.conf import settings

        if upload.size > settings.AQUA_GLB_MAX_BYTES:
            raise ApiError("GLB_INVALID", "Le fichier GLB a été refusé.", 400, {
                "ok": False, "warnings": [], "stats": {"sizeBytes": upload.size},
                "errors": [f"Fichier trop volumineux : {upload.size / 1048576:.1f} Mo pour un maximum de "
                           f"{settings.AQUA_GLB_MAX_BYTES / 1048576:.1f} Mo."],
            })
        data = upload.read()
        version, report = services.create_glb_version(
            pk, data, request.data.get("license", ""), request.data.get("notes", ""), request.user, request
        )
        return Response({"version": services.serialize_version(version, admin=True), "report": report.as_dict()}, status=201)


class DuplicateSerializer(serializers.Serializer):
    fromVersionId = serializers.IntegerField()


class AdminModelVersionDuplicateView(APIView):
    permission_classes = [IsAdminRole]

    def post(self, request, pk):
        _get_model(pk)
        ser = DuplicateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        version = services.duplicate_version(pk, ser.validated_data["fromVersionId"], request.user, request)
        return Response(services.serialize_version(version, admin=True), status=201)


def _get_version(pk):
    v = ModelVersion.objects.select_related("model", "created_by").filter(pk=pk).first()
    if v is None:
        raise not_found("Version introuvable.")
    return v


class AdminModelVersionView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request, pk):
        return Response(services.serialize_version(_get_version(pk), admin=True))

    def patch(self, request, pk):
        _get_version(pk)
        if not isinstance(request.data, dict):
            raise ApiError("VALIDATION_ERROR", "Objet JSON attendu.", 400)
        notes = request.data.get("notes")
        if notes is not None and not isinstance(notes, str):
            raise ApiError("VALIDATION_ERROR", "Notes invalides.", 400)
        version = services.update_draft(pk, request.data.get("settings"), notes, request.user, request)
        return Response(services.serialize_version(version, admin=True))


class AdminModelVersionPublishView(APIView):
    permission_classes = [IsAdminRole]
    restore = False

    def post(self, request, pk):
        _get_version(pk)
        version = services.publish_version(pk, request.user, request, restore=self.restore)
        return Response(services.serialize_version(version, admin=True))


class CompatibilityRowSerializer(serializers.Serializer):
    gogglesModelId = serializers.IntegerField()
    capModelId = serializers.IntegerField()
    status = serializers.ChoiceField(choices=["validated", "disabled"])
    note = serializers.CharField(max_length=255, allow_blank=True, required=False, default="")


class AdminCompatibilityView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        return Response(compatibility_matrix())

    def put(self, request):
        ser = CompatibilityRowSerializer(data=request.data, many=True)
        ser.is_valid(raise_exception=True)
        with transaction.atomic():
            for row in ser.validated_data:
                g = Model3D.objects.filter(pk=row["gogglesModelId"], slot="goggles").first()
                c = Model3D.objects.filter(pk=row["capModelId"], slot="cap").first()
                if g is None or c is None:
                    raise ApiError("VALIDATION_ERROR", "Paire de modèles invalide (lunettes × bonnet attendus).", 400,
                                   {"row": {"gogglesModelId": row["gogglesModelId"], "capModelId": row["capModelId"]}})
                obj, _ = Compatibility.objects.update_or_create(
                    goggles_model=g, cap_model=c, defaults={"status": row["status"], "note": row["note"]}
                )
            if ser.validated_data:
                audit(request.user, "compatibility.updated", obj,
                      {"rows": [dict(r) for r in ser.validated_data]}, request, label="Compatibilités")
        return Response(compatibility_matrix())

