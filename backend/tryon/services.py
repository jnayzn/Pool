"""Versions de modèles 3D : création, publication, restauration, duplication."""
import hashlib
import os
from pathlib import Path

from django.conf import settings
from django.db import transaction
from django.db.models import Max
from django.utils import timezone

from core.audit import audit
from core.errors import ApiError

from .fitting import default_settings, validate_fitting_settings
from .glb import validate_glb
from .models import Model3D, ModelVersion


def private_root() -> Path:
    return Path(settings.AQUA_PRIVATE_MEDIA_ROOT)


def private_path(relative: str) -> Path:
    root = private_root().resolve()
    full = (root / relative).resolve()
    if root not in full.parents:
        raise ApiError("INVALID_PATH", "Chemin de fichier invalide.", 400)
    return full


def write_private_file(relative: str, data: bytes):
    """Écriture atomique, sans jamais écraser un fichier existant."""
    full = private_path(relative)
    full.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(full, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o640)
    with os.fdopen(fd, "wb") as fh:
        fh.write(data)


def _next_version_number(model):
    # Appelé sous verrou du modèle (select_for_update).
    current = model.versions.aggregate(m=Max("version"))["m"] or 0
    return current + 1


def base_settings_for(model):
    if model.published_version_id:
        return dict(model.published_version.settings)
    latest = model.versions.order_by("-version").first()
    if latest:
        return dict(latest.settings)
    return default_settings(model.slot)


@transaction.atomic
def create_glb_version(model_id, data: bytes, license_text, notes, user, request=None):
    report = validate_glb(data, settings.AQUA_GLB_MAX_BYTES, settings.AQUA_GLB_MAX_TRIANGLES)
    if not report.ok:
        raise ApiError("GLB_INVALID", "Le fichier GLB a été refusé. Corrigez les points listés puis réessayez.", 400, report.as_dict())
    if not (license_text or "").strip():
        raise ApiError("LICENSE_REQUIRED", "Indiquez la licence ou l'origine du modèle (obligatoire).", 400)
    model = Model3D.objects.select_for_update().get(pk=model_id)
    number = _next_version_number(model)
    digest = hashlib.sha256(data).hexdigest()
    relative = f"models/{model.pk}/v{number}-{digest[:16]}.glb"
    version = ModelVersion.objects.create(
        model=model, version=number, kind="glb", file_path=relative, sha256=digest, size=len(data),
        license=license_text.strip(), settings=base_settings_for(model), status=ModelVersion.STATUS_DRAFT,
        notes=notes or "", created_by=user if user.is_authenticated else None, stats=report.stats,
    )
    # Fichier écrit en dernier : si l'écriture échoue, la transaction est annulée.
    write_private_file(relative, data)
    audit(user, "model_version.created", version, {"sha256": digest, "size": len(data)}, request)
    return version, report


@transaction.atomic
def create_procedural_version(model, procedural_key, settings_data, user=None, notes="", status=ModelVersion.STATUS_DRAFT,
                              simulated=False, license_text="Modèle AQUA livré avec le site", stats=None):
    model = Model3D.objects.select_for_update().get(pk=model.pk)
    number = _next_version_number(model)
    version = ModelVersion.objects.create(
        model=model, version=number, kind="procedural", procedural_key=procedural_key, settings=settings_data,
        status=ModelVersion.STATUS_DRAFT, notes=notes, simulated=simulated, license=license_text,
        created_by=user if (user is not None and user.is_authenticated) else None, stats=stats or {},
    )
    if status == ModelVersion.STATUS_PUBLISHED:
        _publish(model, version)
    return version


def _publish(model, version):
    ModelVersion.objects.filter(model=model, status=ModelVersion.STATUS_PUBLISHED).exclude(pk=version.pk).update(
        status=ModelVersion.STATUS_ARCHIVED
    )
    version.status = ModelVersion.STATUS_PUBLISHED
    version.published_at = timezone.now()
    version.save(update_fields=["status", "published_at"])
    model.published_version = version
    model.kind = version.kind
    if version.kind == "procedural" and version.procedural_key and not model.procedural_key:
        model.procedural_key = version.procedural_key
    model.save(update_fields=["published_version", "kind", "procedural_key"])
    # Une génération IA validée dont le résultat est publié passe à « published ».
    from ai.models import AiJob

    AiJob.objects.filter(result_version=version, status="validated").update(status="published")


@transaction.atomic
def publish_version(version_id, user, request=None, restore=False):
    version = ModelVersion.objects.select_related("model").get(pk=version_id)
    model = Model3D.objects.select_for_update().get(pk=version.model_id)
    version = ModelVersion.objects.select_for_update().get(pk=version_id)
    expected = ModelVersion.STATUS_ARCHIVED if restore else ModelVersion.STATUS_DRAFT
    if version.status != expected:
        if restore:
            raise ApiError("NOT_RESTORABLE", "Seule une ancienne version (archivée) peut être restaurée.", 409)
        raise ApiError("NOT_A_DRAFT", "Seul un brouillon peut être publié. Pour une ancienne version, utilisez « Restaurer ».", 409)
    # Les réglages voyagent avec la version : on les revalide avant publication.
    validate_fitting_settings(version.settings)
    if version.kind == "glb" and not private_path(version.file_path).exists():
        raise ApiError("FILE_MISSING", "Le fichier GLB de cette version est introuvable sur le stockage privé.", 409)
    previous = model.published_version_id
    _publish(model, version)
    audit(user, "model_version.restored" if restore else "model_version.published", version,
          {"model": model.pk, "version": version.version, "previousVersionId": previous}, request,
          label=f"{model.name} v{version.version}")
    return version


@transaction.atomic
def update_draft(version_id, settings_data, notes, user, request=None):
    version = ModelVersion.objects.select_for_update().get(pk=version_id)
    if version.status != ModelVersion.STATUS_DRAFT:
        raise ApiError("NOT_A_DRAFT", "Les réglages d'une version publiée ou archivée sont figés : dupliquez-la en brouillon.", 409)
    changes = {}
    if settings_data is not None:
        new = validate_fitting_settings(settings_data)
        changes["settings"] = {"from": version.settings, "to": new}
        version.settings = new
    if notes is not None:
        version.notes = notes
    version.save()
    if changes:
        audit(user, "model_version.settings_changed", version, changes, request)
    return version


@transaction.atomic
def duplicate_version(model_id, from_version_id, user, request=None):
    model = Model3D.objects.select_for_update().get(pk=model_id)
    try:
        source = model.versions.get(pk=from_version_id)
    except ModelVersion.DoesNotExist:
        raise ApiError("NOT_FOUND", "Version source introuvable pour ce modèle.", 404)
    number = _next_version_number(model)
    version = ModelVersion.objects.create(
        model=model, version=number, kind=source.kind, procedural_key=source.procedural_key,
        file_path=source.file_path, sha256=source.sha256, size=source.size, license=source.license,
        settings=dict(source.settings), status=ModelVersion.STATUS_DRAFT, simulated=source.simulated,
        notes=f"Copie de la v{source.version}", stats=dict(source.stats),
        created_by=user if user.is_authenticated else None,
    )
    audit(user, "model_version.duplicated", version, {"fromVersionId": source.pk}, request)
    return version


def version_file_url(version):
    return f"/api/models/versions/{version.pk}/file" if version.kind == "glb" and version.file_path else None


def serialize_version(v, admin=False):
    data = {
        "id": v.pk,
        "version": v.version,
        "kind": v.kind,
        "fileUrl": version_file_url(v),
        "settings": v.settings,
    }
    if admin:
        data.update({
            "modelId": v.model_id,
            "status": v.status,
            "proceduralKey": v.procedural_key,
            "sha256": v.sha256 or None,
            "size": v.size,
            "license": v.license,
            "notes": v.notes,
            "simulated": v.simulated,
            "stats": v.stats,
            "createdBy": v.created_by.email if v.created_by_id else None,
            "createdAt": v.created_at.isoformat(),
            "publishedAt": v.published_at.isoformat() if v.published_at else None,
        })
    return data
