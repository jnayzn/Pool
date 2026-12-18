from django.contrib import admin

from .models import Brand, Category, Product, ProductImage, StockMovement, Variant


class VariantInline(admin.TabularInline):
    model = Variant
    extra = 0
    readonly_fields = ("stock_on_hand", "stock_reserved")


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ("name", "slug", "status", "category", "brand", "try_on_ready")
    list_filter = ("status", "category", "brand")
    search_fields = ("name", "slug")
    inlines = [VariantInline]


@admin.register(StockMovement)
class StockMovementAdmin(admin.ModelAdmin):
    list_display = ("created_at", "variant", "kind", "on_hand_delta", "reserved_delta", "order")
    list_filter = ("kind",)

    def has_change_permission(self, request, obj=None):
        return False


admin.site.register(Category)
admin.site.register(Brand)
admin.site.register(ProductImage)
