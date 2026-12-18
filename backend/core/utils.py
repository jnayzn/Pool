import math

from django.conf import settings


def demo_mode() -> bool:
    return bool(getattr(settings, "AQUA_DEMO_MODE", False))


def client_ip(request) -> str:
    count = getattr(settings, "AQUA_TRUSTED_PROXY_COUNT", 0)
    if count > 0:
        forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
        parts = [p.strip() for p in forwarded.split(",") if p.strip()]
        if len(parts) >= count:
            return parts[-count]
    return request.META.get("REMOTE_ADDR", "") or "inconnu"


def paginate(request, queryset, serialize, page_size=50):
    try:
        page = max(1, int(request.query_params.get("page", "1")))
    except ValueError:
        page = 1
    count = queryset.count() if hasattr(queryset, "count") and not isinstance(queryset, list) else len(queryset)
    start = (page - 1) * page_size
    items = list(queryset[start:start + page_size])
    return {
        "count": count,
        "page": page,
        "pageSize": page_size,
        "pageCount": max(1, math.ceil(count / page_size)),
        "results": [serialize(i) for i in items],
    }


def iso(dt):
    return dt.isoformat() if dt else None
