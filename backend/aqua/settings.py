"""Réglages Django du backend AQUA.

Toute la configuration vient des variables d'environnement (voir README.md).
"""
import os
from pathlib import Path

import dj_database_url

from .envcheck import env_bool, validate_environment

BASE_DIR = Path(__file__).resolve().parent.parent

AQUA_ENV = os.environ.get("AQUA_ENV", "development").strip().lower()
AQUA_DEMO_MODE = env_bool(os.environ.get("AQUA_DEMO_MODE"))
_secret = os.environ.get("DJANGO_SECRET_KEY", "").strip()
validate_environment(AQUA_ENV, AQUA_DEMO_MODE, _secret)
IS_PRODUCTION = AQUA_ENV == "production"

SECRET_KEY = _secret or "dev-insecure-demo-only-key-ne-pas-utiliser-en-production-0123456789"
DEBUG = env_bool(os.environ.get("DJANGO_DEBUG"), default=False)
if IS_PRODUCTION:
    DEBUG = False

ALLOWED_HOSTS = [h.strip() for h in os.environ.get("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1").split(",") if h.strip()]
CSRF_TRUSTED_ORIGINS = [o.strip() for o in os.environ.get("CSRF_TRUSTED_ORIGINS", "").split(",") if o.strip()]

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "core",
    "accounts",
    "catalog",
    "tryon",
    "orders",
    "payments",
    "ai",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "aqua.urls"
TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]
WSGI_APPLICATION = "aqua.wsgi.application"

DATABASES = {
    "default": dj_database_url.parse(
        os.environ.get("DATABASE_URL", "postgres://aqua:aqua@localhost:5432/aqua"),
        conn_max_age=int(os.environ.get("DB_CONN_MAX_AGE", "60")),
    )
}

AUTH_USER_MODEL = "accounts.User"
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 8}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "fr"
TIME_ZONE = "Africa/Tunis"
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATIC_ROOT = Path(os.environ.get("DJANGO_STATIC_ROOT", BASE_DIR / "staticfiles"))
MEDIA_URL = "/media/"
MEDIA_ROOT = Path(os.environ.get("AQUA_MEDIA_ROOT", BASE_DIR / ".data" / "media"))
# Stockage privé (GLB, photos IA) : jamais servi directement, uniquement via des vues contrôlées.
AQUA_PRIVATE_MEDIA_ROOT = Path(os.environ.get("AQUA_PRIVATE_MEDIA_ROOT", "/data/private"))
# Sert /media/ et /static/ par Django (acceptable à faible trafic ; sinon laisser Nginx les servir).
AQUA_SERVE_FILES = env_bool(os.environ.get("AQUA_SERVE_FILES"), default=True)

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

_cache_kind = os.environ.get("AQUA_CACHE", "locmem").strip().lower()
if _cache_kind == "database":
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.db.DatabaseCache", "LOCATION": "aqua_cache"}}
else:
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "aqua"}}

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["core.auth.CsrfEnforcedSessionAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.AllowAny"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": [
        "rest_framework.parsers.JSONParser",
        "rest_framework.parsers.MultiPartParser",
        "rest_framework.parsers.FormParser",
    ],
    "EXCEPTION_HANDLER": "core.errors.api_exception_handler",
    "UNAUTHENTICATED_USER": "django.contrib.auth.models.AnonymousUser",
}

# --- Sécurité des cookies / HTTPS ---
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_HTTPONLY = False  # le frontend lit csrftoken pour l'en-tête X-CSRFToken
_secure_default = IS_PRODUCTION
SESSION_COOKIE_SECURE = env_bool(os.environ.get("AQUA_SECURE_COOKIES"), default=_secure_default)
CSRF_COOKIE_SECURE = SESSION_COOKIE_SECURE
if env_bool(os.environ.get("AQUA_BEHIND_TLS_PROXY"), default=IS_PRODUCTION):
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_SSL_REDIRECT = env_bool(os.environ.get("AQUA_SSL_REDIRECT"), default=IS_PRODUCTION)
SECURE_REDIRECT_EXEMPT = [r"^api/health$"]
SECURE_HSTS_SECONDS = int(os.environ.get("AQUA_HSTS_SECONDS", "31536000" if IS_PRODUCTION else "0"))
SECURE_HSTS_INCLUDE_SUBDOMAINS = env_bool(os.environ.get("AQUA_HSTS_INCLUDE_SUBDOMAINS"), default=False)
SECURE_HSTS_PRELOAD = env_bool(os.environ.get("AQUA_HSTS_PRELOAD"), default=False)
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "same-origin"
X_FRAME_OPTIONS = "DENY"

# --- Règles métier configurables ---
AQUA_LOGIN_MAX_FAILURES = int(os.environ.get("AQUA_LOGIN_MAX_FAILURES", "5"))
AQUA_LOGIN_WINDOW_SECONDS = int(os.environ.get("AQUA_LOGIN_WINDOW_SECONDS", "900"))
# Nombre de proxys de confiance devant Django (pour lire X-Forwarded-For). 0 = REMOTE_ADDR.
AQUA_TRUSTED_PROXY_COUNT = int(os.environ.get("AQUA_TRUSTED_PROXY_COUNT", "0"))
AQUA_GLB_MAX_BYTES = int(os.environ.get("AQUA_GLB_MAX_BYTES", str(15 * 1024 * 1024)))
AQUA_GLB_MAX_TRIANGLES = int(os.environ.get("AQUA_GLB_MAX_TRIANGLES", "300000"))
AQUA_IMAGE_MAX_BYTES = int(os.environ.get("AQUA_IMAGE_MAX_BYTES", str(15 * 1024 * 1024)))
AQUA_STOCK_ALERT_THRESHOLD = int(os.environ.get("AQUA_STOCK_ALERT_THRESHOLD", "3"))
AQUA_AI_PROVIDER = os.environ.get("AQUA_AI_PROVIDER", "simulation").strip().lower()
AQUA_AI_ALLOW_SPEND = env_bool(os.environ.get("AQUA_AI_ALLOW_SPEND"), default=False)
AQUA_MESHY_API_KEY = os.environ.get("AQUA_MESHY_API_KEY", "")
AQUA_TRIPO_API_KEY = os.environ.get("AQUA_TRIPO_API_KEY", "")
AQUA_DEMO_ADMIN_PASSWORD = os.environ.get("AQUA_DEMO_ADMIN_PASSWORD", "")
AQUA_DEMO_CUSTOMER_PASSWORD = os.environ.get("AQUA_DEMO_CUSTOMER_PASSWORD", "")

FILE_UPLOAD_MAX_MEMORY_SIZE = 2 * 1024 * 1024
DATA_UPLOAD_MAX_MEMORY_SIZE = 2 * 1024 * 1024

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": os.environ.get("DJANGO_LOG_LEVEL", "INFO")},
}
TEST_RUNNER = "aqua.test_runner.AquaTestRunner"
