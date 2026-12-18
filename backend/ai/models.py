from django.conf import settings
from django.db import models
from django.db.models import Q


class AiJob(models.Model):
    STATUS_CHOICES = [
        ("uploaded", "Photos reçues"),
        ("checked", "Photos contrôlées"),
        ("pending", "En file d'attente"),
        ("running", "En cours"),
        ("succeeded", "Terminé"),
        ("failed", "Échec"),
        ("validated", "Validé par un administrateur"),
        ("published", "Publié"),
    ]

    model = models.ForeignKey("tryon.Model3D", on_delete=models.CASCADE, related_name="ai_jobs")
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="uploaded", db_index=True)
    progress = models.PositiveSmallIntegerField(default=0)
    # [{"path","view","mime","width","height","size","sha256"}] — fichiers en stockage privé.
    images = models.JSONField(default=list)
    checks = models.JSONField(default=dict)
    external_task_id = models.CharField(max_length=128, unique=True, null=True, blank=True)
    provider = models.CharField(max_length=32)
    simulated = models.BooleanField(default=True)
    procedural_key = models.CharField(max_length=64, blank=True)
    error = models.TextField(blank=True)
    poll_count = models.PositiveIntegerField(default=0)
    result_version = models.ForeignKey("tryon.ModelVersion", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    started_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(condition=Q(progress__lte=100), name="ai_job_progress_lte_100"),
        ]
