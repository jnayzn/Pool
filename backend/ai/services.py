from django.db import transaction
from django.utils import timezone

from core.audit import audit
from core.errors import ApiError
from tryon.models import Model3D
from tryon.services import base_settings_for, create_procedural_version, write_private_file

from .images import EXTENSIONS, check_images
from .models import AiJob
from .providers import get_provider


def create_job(model_id, files, procedural_key, user, request=None):
    model = Model3D.objects.filter(pk=model_id).first()
    if model is None:
        raise ApiError("NOT_FOUND", "Modèle 3D introuvable.", 404)
    report, accepted = check_images(files)
    if not report["ok"]:
        raise ApiError("AI_IMAGES_INVALID", "Les photos ne permettent pas de lancer une génération. Corrigez les points listés.",
                       400, {"checks": report})
    key = procedural_key or model.procedural_key or ("goggles:aero" if model.slot == "goggles" else "cap:hydro")
    if not key.startswith(model.slot + ":"):
        raise ApiError("VALIDATION_ERROR", "La clé procédurale doit correspondre à l'emplacement du modèle.", 400)
    provider = get_provider()
    with transaction.atomic():
        job = AiJob.objects.create(model=model, status="uploaded", provider=provider.name, simulated=provider.simulated,
                                   procedural_key=key, created_by=user)
        stored = []
        for img in accepted:
            rel = f"ai/{job.pk}/{img['index']:02d}-{img['view']}-{img['sha256'][:12]}.{EXTENSIONS[img['mime']]}"
            write_private_file(rel, img["data"])
            stored.append({k: img[k] for k in ("view", "mime", "width", "height", "size", "sha256")} | {"path": rel})
        job.images = stored
        job.checks = report
        job.status = "checked"
        job.save()
        audit(user, "ai_job.created", job, {"provider": provider.name, "simulated": provider.simulated}, request)
    return job


def start_job(job_id, user, request=None):
    with transaction.atomic():
        job = AiJob.objects.select_for_update().get(pk=job_id)
        if job.status != "checked":
            raise ApiError("INVALID_STATE", "Seule une tâche dont les photos sont contrôlées peut être lancée.", 409)
        provider = get_provider()
        job.provider = provider.name
        job.simulated = provider.simulated
        job.external_task_id = provider.start(job)
        job.status = "pending"
        job.started_at = timezone.now()
        job.poll_count = 0
        job.save()
        audit(user, "ai_job.started", job, {"provider": provider.name}, request)
    return job


def poll_job(job_id):
    with transaction.atomic():
        job = AiJob.objects.select_for_update().get(pk=job_id)
        if job.status not in ("pending", "running"):
            return job
        provider = get_provider()
        if provider.name != job.provider:
            job.status = "failed"
            job.error = "Le fournisseur configuré a changé pendant la génération."
            job.save()
            return job
        job.poll_count += 1
        result = provider.poll(job)
        job.progress = result.progress
        if result.status == "succeeded":
            settings_data = base_settings_for(job.model)
            version = create_procedural_version(
                job.model, job.procedural_key, settings_data, user=job.created_by,
                notes=(f"SIMULATION — aucun modèle 3D réel n'a été généré (tâche IA n°{job.pk}). "
                       f"Modèle livré avec le site « {job.procedural_key} » réutilisé."),
                simulated=True, license_text="Simulation — aucun fichier généré",
                stats={"simulation": True, "aiJobId": job.pk},
            )
            job.result_version = version
            job.status = "succeeded"
        elif result.status == "failed":
            job.status = "failed"
            job.error = result.error
        else:
            job.status = "running"
        job.save()
    return job


def validate_job(job_id, user, request=None):
    with transaction.atomic():
        job = AiJob.objects.select_for_update().get(pk=job_id)
        if job.status != "succeeded":
            raise ApiError("INVALID_STATE", "Seule une génération terminée peut être validée.", 409)
        job.status = "validated"
        job.save()
        audit(user, "ai_job.validated", job, {"resultVersionId": job.result_version_id}, request)
    return job


def serialize_job(job):
    return {
        "id": job.pk,
        "modelId": job.model_id,
        "status": job.status,
        "progress": job.progress,
        "provider": job.provider,
        "simulated": job.simulated,
        "proceduralKey": job.procedural_key or None,
        "externalTaskId": job.external_task_id,
        "images": [{k: i.get(k) for k in ("view", "mime", "width", "height", "size", "sha256")} for i in job.images],
        "checks": job.checks,
        "error": job.error or None,
        "resultVersionId": job.result_version_id,
        "notice": ("Mode simulation : aucune photo n'est envoyée à un service externe et aucun modèle réel n'est produit."
                   if job.simulated else None),
        "createdAt": job.created_at.isoformat(),
        "updatedAt": job.updated_at.isoformat(),
    }
