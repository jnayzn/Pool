from django.contrib import admin

from .models import Governorate, Order, OrderItem, OrderStatusHistory, Promotion


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0
    can_delete = False
    readonly_fields = [f.name for f in OrderItem._meta.fields]


class HistoryInline(admin.TabularInline):
    model = OrderStatusHistory
    extra = 0
    can_delete = False
    readonly_fields = [f.name for f in OrderStatusHistory._meta.fields]


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ("number", "status", "payment_status", "total_millimes", "is_test", "created_at")
    list_filter = ("status", "payment_status", "is_test")
    search_fields = ("number", "full_name", "phone")
    inlines = [OrderItemInline, HistoryInline]
    # Les changements de statut passent par l'API (transactions + stock) : lecture seule ici.
    readonly_fields = [f.name for f in Order._meta.fields]


admin.site.register(Governorate)
admin.site.register(Promotion)
