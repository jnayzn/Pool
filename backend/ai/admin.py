from django.contrib import admin

from .models import AiJob


@admin.register(AiJob)
class AiJobAdmin(admin.ModelAdmin):
    list_display = ("id", "model", "provider", "simulated", "status", "progress", "created_at")
    list_filter = ("status", "provider", "simulated")
