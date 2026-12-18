from django.conf import settings as django_settings
from django.db import models
from django.db.models import Q

SLOT_CHOICES = [("goggles", "Lunettes"), ("cap", "Bonnet")]
KIND_CHOICES = [("procedural", "Procédural (placeholder)"), ("glb", "Fichier GLB")]


class Swimmer(models.Model):
    id = models.CharField(max_length=64, primary_key=True)
    name = models.CharField(max_length=160)

    def __str__(self):
        return self.name


class Model3D(models.Model):
    name = models.CharField(max_length=160)
    slot = models.CharField(max_length=16, choices=SLOT_CHOICES)
    kind = models.CharField(max_length=16, choices=KIND_CHOICES, default="glb")
    procedural_key = models.CharField(max_length=64, null=True, blank=True, unique=True)
    published_version = models.ForeignKey(
        "ModelVersion", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["slot", "name"]
        verbose_name = "modèle 3D"

    def __str__(self):
        return self.name


class ModelVersion(models.Model):
    STATUS_DRAFT = "draft"
    STATUS_PUBLISHED = "published"
    STATUS_ARCHIVED = "archived"
    STATUS_CHOICES = [(STATUS_DRAFT, "Brouillon"), (STATUS_PUBLISHED, "Publiée"), (STATUS_ARCHIVED, "Archivée")]

    model = models.ForeignKey(Model3D, on_delete=models.CASCADE, related_name="versions")
    version = models.PositiveIntegerField()
    kind = models.CharField(max_length=16, choices=KIND_CHOICES)
    procedural_key = models.CharField(max_length=64, null=True, blank=True)
    # Chemin relatif dans AQUA_PRIVATE_MEDIA_ROOT (jamais servi directement).
    file_path = models.CharField(max_length=300, blank=True)
    sha256 = models.CharField(max_length=64, blank=True)
    size = models.PositiveIntegerField(default=0)
    license = models.TextField(blank=True)
    settings = models.JSONField(default=dict)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default=STATUS_DRAFT, db_index=True)
    notes = models.TextField(blank=True)
    simulated = models.BooleanField(default=False)
    stats = models.JSONField(default=dict, blank=True)
    created_by = models.ForeignKey(django_settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    published_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["model", "-version"]
        constraints = [
            models.UniqueConstraint(fields=["model", "version"], name="model_version_unique"),
            # Une seule version publiée par modèle.
            models.UniqueConstraint(fields=["model"], condition=Q(status="published"), name="model_single_published_version"),
            models.CheckConstraint(condition=Q(status__in=["draft", "published", "archived"]), name="model_version_status_valid"),
            models.CheckConstraint(
                condition=Q(kind="procedural") | ~Q(file_path=""), name="model_version_glb_has_file"
            ),
        ]

    def __str__(self):
        return f"{self.model.name} v{self.version}"


class Compatibility(models.Model):
    STATUS_CHOICES = [("validated", "Validée"), ("disabled", "Désactivée")]

    goggles_model = models.ForeignKey(Model3D, on_delete=models.CASCADE, related_name="+", limit_choices_to={"slot": "goggles"})
    cap_model = models.ForeignKey(Model3D, on_delete=models.CASCADE, related_name="+", limit_choices_to={"slot": "cap"})
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="validated")
    note = models.CharField(max_length=255, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["goggles_model", "cap_model"], name="compatibility_pair_unique")]


class SavedConfiguration(models.Model):
    user = models.ForeignKey(django_settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="configurations")
    name = models.CharField(max_length=80)
    goggles_variant = models.ForeignKey("catalog.Variant", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    cap_variant = models.ForeignKey("catalog.Variant", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class TryOnEvent(models.Model):
    KIND_CHOICES = [("view", "Vue"), ("select", "Sélection")]

    session_id = models.CharField(max_length=64, db_index=True)
    variant = models.ForeignKey("catalog.Variant", on_delete=models.CASCADE, related_name="tryon_events")
    kind = models.CharField(max_length=10, choices=KIND_CHOICES)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]
