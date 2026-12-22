from django.conf import settings
from django.contrib import admin
from django.urls import include, path, re_path
from django.views.static import serve

from accounts import admin_api as accounts_admin
from accounts import views as accounts
from ai import views as ai
from catalog import admin_api as catalog_admin
from catalog import views as catalog
from core import views as core
from orders import views as orders
from tryon import views as tryon

admin_patterns = [
    path("stats", orders.AdminStatsView.as_view()),
    path("categories", catalog_admin.CategoryList.as_view()),
    path("categories/<int:pk>", catalog_admin.CategoryDetail.as_view()),
    path("brands", catalog_admin.BrandList.as_view()),
    path("brands/<int:pk>", catalog_admin.BrandDetail.as_view()),
    path("promotions", catalog_admin.PromotionList.as_view()),
    path("promotions/<int:pk>", catalog_admin.PromotionDetail.as_view()),
    path("products", catalog_admin.AdminProductListView.as_view()),
    path("products/<int:pk>", catalog_admin.AdminProductDetailView.as_view()),
    path("products/<int:pk>/variants", catalog_admin.AdminVariantListView.as_view()),
    path("products/<int:pk>/variants/<int:variant_id>", catalog_admin.AdminVariantDetailView.as_view()),
    path("products/<int:pk>/images", catalog_admin.AdminProductImageView.as_view()),
    path("products/<int:pk>/images/<int:image_id>", catalog_admin.AdminProductImageDetailView.as_view()),
    path("variants/<int:pk>/archive", catalog_admin.AdminVariantArchiveView.as_view()),
    path("variants/<int:pk>/stock", catalog_admin.AdminVariantStockView.as_view()),
    path("orders", orders.AdminOrderListView.as_view()),
    path("orders/<int:pk>", orders.AdminOrderDetailView.as_view()),
    path("orders/<int:pk>/status", orders.AdminOrderStatusView.as_view()),
    path("orders/<int:pk>/payment", orders.AdminOrderPaymentView.as_view()),
    path("orders/<int:pk>/return-inspection", orders.AdminOrderReturnInspectionView.as_view()),
    path("customers", accounts_admin.AdminCustomerListView.as_view()),
    path("customers/<int:pk>", accounts_admin.AdminCustomerDetailView.as_view()),
    path("governorates", orders.AdminGovernorateListView.as_view()),
    path("governorates/<str:code>", orders.AdminGovernorateView.as_view()),
    path("models", tryon.AdminModelListView.as_view()),
    path("models/<int:pk>", tryon.AdminModelDetailView.as_view()),
    path("models/<int:pk>/versions", tryon.AdminModelVersionUploadView.as_view()),
    path("models/<int:pk>/versions/duplicate", tryon.AdminModelVersionDuplicateView.as_view()),
    path("model-versions/<int:pk>", tryon.AdminModelVersionView.as_view()),
    path("model-versions/<int:pk>/publish", tryon.AdminModelVersionPublishView.as_view()),
    path("model-versions/<int:pk>/restore", tryon.AdminModelVersionPublishView.as_view(restore=True)),
    path("compatibility", tryon.AdminCompatibilityView.as_view()),
    path("ai/jobs", ai.AdminAiJobListView.as_view()),
    path("ai/jobs/<int:pk>", ai.AdminAiJobDetailView.as_view()),
    path("ai/jobs/<int:pk>/start", ai.AdminAiJobStartView.as_view()),
    path("ai/jobs/<int:pk>/validate", ai.AdminAiJobValidateView.as_view()),
    path("audit", core.AdminAuditView.as_view()),
]

api_patterns = [
    path("health", core.HealthView.as_view()),
    path("config", core.ConfigView.as_view()),
    path("auth/csrf", accounts.CsrfView.as_view()),
    path("auth/register", accounts.RegisterView.as_view()),
    path("auth/login", accounts.LoginView.as_view()),
    path("auth/logout", accounts.LogoutView.as_view()),
    path("auth/me", accounts.MeView.as_view()),
    path("categories", catalog.CategoryListView.as_view()),
    path("brands", catalog.BrandListView.as_view()),
    path("products", catalog.ProductListView.as_view()),
    path("products/<slug:slug>", catalog.ProductDetailView.as_view()),
    path("tryon/catalog", tryon.TryOnCatalogView.as_view()),
    path("tryon/events", tryon.TryOnEventView.as_view()),
    path("models/versions/<int:pk>/file", tryon.ModelVersionFileView.as_view()),
    path("governorates", orders.GovernorateListView.as_view()),
    path("cart/quote", orders.QuoteView.as_view()),
    path("orders", orders.OrderCreateView.as_view()),
    path("orders/track/<str:number>", orders.OrderTrackView.as_view()),
    path("account/addresses", accounts.AddressListView.as_view()),
    path("account/addresses/<int:pk>", accounts.AddressDetailView.as_view()),
    path("account/favorites", accounts.FavoriteListView.as_view()),
    path("account/favorites/<int:product_id>", accounts.FavoriteDetailView.as_view()),
    path("account/orders", accounts.AccountOrderListView.as_view()),
    path("account/orders/<str:number>", accounts.AccountOrderDetailView.as_view()),
    path("account/configurations", accounts.ConfigurationListView.as_view()),
    path("account/configurations/<int:pk>", accounts.ConfigurationDetailView.as_view()),
    path("admin/", include(admin_patterns)),
]

urlpatterns = [
    path("api/", include(api_patterns)),
    path("django-admin/", admin.site.urls),
]

if settings.AQUA_SERVE_FILES:
    urlpatterns += [
        re_path(r"^media/(?P<path>.*)$", serve, {"document_root": settings.MEDIA_ROOT}),
        re_path(r"^static/(?P<path>.*)$", serve, {"document_root": settings.STATIC_ROOT}),
    ]
