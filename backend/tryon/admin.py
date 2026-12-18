from django.contrib import admin

from .models import Compatibility, Model3D, ModelVersion, SavedConfiguration, Swimmer, TryOnEvent


@admin.register(ModelVersion)
class ModelVersionAdmin(admin.ModelAdmin):
    list_display = ("model", "version", "kind", "status", "simulated", "created_at")
    list_filter = ("status", "kind", "simulated")
    # Publication / restauration via l'API (audit + règles) uniquement.
    readonly_fields = ("status", "published_at", "sha256", "size", "file_path")


admin.site.register(Swimmer)
admin.site.register(Model3D)
admin.site.register(Compatibility)
admin.site.register(SavedConfiguration)
admin.site.register(TryOnEvent)
