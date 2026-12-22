import math
import unicodedata

from django.db.models import Exists, OuterRef, Prefetch
from rest_framework.response import Response
from rest_framework.views import APIView

from core.errors import not_found

from .models import Brand, Category, Product, Variant

PAGE_SIZE = 24


def _fold(text):
    text = unicodedata.normalize("NFKD", text or "")
    return "".join(c for c in text if not unicodedata.combining(c)).lower()


def active_variants_prefetch():
    return Prefetch(
        "variants",
        queryset=Variant.objects.active().select_related("model", "model__published_version").order_by("sort", "pk"),
        to_attr="active_variants",
    )


def public_products():
    has_active_variant = Variant.objects.filter(product=OuterRef("pk"), archived_at__isnull=True)
    return (
        Product.objects.filter(status=Product.STATUS_ACTIVE)
        .filter(Exists(has_active_variant))
        .select_related("category", "brand")
        .prefetch_related(active_variants_prefetch(), "images")
    )


def effective_try_on_ready(product, variants):
    return bool(
        product.try_on_ready
        and product.try_on_slot
        and any(v.model_id and v.model.published_version_id for v in variants)
    )


def product_card(p):
    variants = p.active_variants
    cheapest = min(variants, key=lambda v: (v.price_millimes, v.pk))
    colors = []
    seen = set()
    for v in variants:
        if v.color_name not in seen:
            seen.add(v.color_name)
            colors.append({"name": v.color_name, "hex": v.color_hex})
    images = sorted(p.images.all(), key=lambda i: (i.sort, i.pk))
    return {
        "id": p.pk,
        "slug": p.slug,
        "name": p.name,
        "shortDescription": p.short_description,
        "category": {"slug": p.category.slug, "name": p.category.name},
        "brand": {"slug": p.brand.slug, "name": p.brand.name},
        "priceFromMillimes": cheapest.price_millimes,
        "compareAtMillimes": cheapest.compare_at_millimes,
        "colors": colors,
        "image": images[0].url if images else None,
        "imageHover": images[1].url if len(images) > 1 else None,
        "tryOnReady": effective_try_on_ready(p, variants),
        "tryOnSlot": p.try_on_slot,
        "inStock": any(v.available > 0 for v in variants),
        # champs internes de filtrage (retirés de la réponse)
        "_sizes": sorted({v.size for v in variants if v.size}),
        "_created": p.created_at,
        "_sort": (p.category.sort, p.name),
        "_text": _fold(" ".join([p.name, p.short_description, p.description, p.brand.name, " ".join(p.tags or [])])),
        "_name": _fold(p.name),
    }


def serialize_variant(v):
    return {
        "id": v.pk,
        "sku": v.sku,
        "colorName": v.color_name,
        "colorHex": v.color_hex,
        "size": v.size or None,
        "priceMillimes": v.price_millimes,
        "compareAtMillimes": v.compare_at_millimes,
        "available": v.available,
        "modelId": v.model_id,
    }


def serialize_image(i):
    return {"id": i.pk, "url": i.url, "alt": i.alt, "variantId": i.variant_id, "sort": i.sort}


def product_detail(p, variants=None):
    variants = variants if variants is not None else list(p.variants.active().select_related("model"))
    active_ids = {v.pk for v in variants}
    images = [i for i in sorted(p.images.all(), key=lambda i: (i.sort, i.pk)) if i.variant_id is None or i.variant_id in active_ids]
    return {
        "id": p.pk,
        "slug": p.slug,
        "name": p.name,
        "shortDescription": p.short_description,
        "description": p.description,
        "material": p.material,
        "dimensions": p.dimensions,
        "care": p.care,
        "sizeGuide": p.size_guide,
        "status": p.status,
        "category": {"id": p.category_id, "slug": p.category.slug, "name": p.category.name},
        "brand": {"id": p.brand_id, "slug": p.brand.slug, "name": p.brand.name},
        "tryOnSlot": p.try_on_slot,
        "tryOnReady": effective_try_on_ready(p, variants) if variants else False,
        "tags": p.tags or [],
        "variants": [serialize_variant(v) for v in variants],
        "images": [serialize_image(i) for i in images],
    }


def _int_param(request, name):
    raw = request.query_params.get(name)
    if raw in (None, ""):
        return None
    try:
        return int(raw)
    except ValueError:
        return None


class CategoryListView(APIView):
    def get(self, request):
        counts, covers = {}, {}
        for p in public_products().order_by("-created_at", "-pk"):
            counts[p.category_id] = counts.get(p.category_id, 0) + 1
            photo = next((i.url for i in p.images.all()), None)
            if photo:
                covers.setdefault(p.category_id, photo)  # photo de l'article le plus récent
        return Response([
            {"id": c.pk, "slug": c.slug, "name": c.name, "sort": c.sort, "productCount": counts.get(c.pk, 0), "image": covers.get(c.pk)}
            for c in Category.objects.all()
        ])


class BrandListView(APIView):
    def get(self, request):
        return Response([{"id": b.pk, "slug": b.slug, "name": b.name} for b in Brand.objects.all()])


class ProductListView(APIView):
    def get(self, request):
        qp = request.query_params
        qs = public_products()
        category = qp.get("category")
        if category:
            qs = qs.filter(category__slug=category)
        cards = [product_card(p) for p in qs]
        q = _fold(qp.get("q", "").strip())
        if q:
            terms = q.split()
            cards = [c for c in cards if all(t in c["_text"] for t in terms)]

        # Facettes calculées avant les filtres marque / couleur / taille / prix / stock.
        facet_base = list(cards)

        brands = [b for b in (qp.get("brand") or "").split(",") if b]
        if brands:
            cards = [c for c in cards if c["brand"]["slug"] in brands]
        min_price, max_price = _int_param(request, "minPrice"), _int_param(request, "maxPrice")
        if min_price is not None:
            cards = [c for c in cards if c["priceFromMillimes"] >= min_price]
        if max_price is not None:
            cards = [c for c in cards if c["priceFromMillimes"] <= max_price]
        size = qp.get("size")
        if size:
            cards = [c for c in cards if size in c["_sizes"]]
        color = _fold(qp.get("color", ""))
        if color:
            cards = [c for c in cards if any(_fold(col["name"]) == color for col in c["colors"])]
        if qp.get("inStock") == "1":
            cards = [c for c in cards if c["inStock"]]
        if qp.get("tryon") == "1":
            cards = [c for c in cards if c["tryOnReady"]]

        sort = qp.get("sort", "pertinence")
        if sort == "prix_asc":
            cards.sort(key=lambda c: (c["priceFromMillimes"], c["name"]))
        elif sort == "prix_desc":
            cards.sort(key=lambda c: (-c["priceFromMillimes"], c["name"]))
        elif sort == "nouveautes":
            cards.sort(key=lambda c: (c["_created"], c["id"]), reverse=True)
        elif q:
            cards.sort(key=lambda c: (0 if c["_name"].startswith(q) else 1 if q in c["_name"] else 2, c["_sort"]))
        else:
            cards.sort(key=lambda c: c["_sort"])

        brand_counts, color_counts, sizes, prices = {}, {}, set(), []
        for c in facet_base:
            key = (c["brand"]["slug"], c["brand"]["name"])
            brand_counts[key] = brand_counts.get(key, 0) + 1
            for col in c["colors"]:
                entry = color_counts.setdefault(col["name"], {"name": col["name"], "hex": col["hex"], "count": 0})
                entry["count"] += 1
            sizes.update(c["_sizes"])
            prices.append(c["priceFromMillimes"])

        count = len(cards)
        try:
            page = max(1, int(qp.get("page", "1")))
        except ValueError:
            page = 1
        page_count = max(1, math.ceil(count / PAGE_SIZE))
        page = min(page, page_count)  # ancienne adresse après retrait d'articles : dernière page plutôt que page vide
        start = (page - 1) * PAGE_SIZE
        results = []
        for c in cards[start:start + PAGE_SIZE]:
            results.append({k: v for k, v in c.items() if not k.startswith("_")})
        return Response({
            "count": count,
            "page": page,
            "pageSize": PAGE_SIZE,
            "pageCount": page_count,
            "results": results,
            "facets": {
                "brands": [{"slug": s, "name": n, "count": k} for (s, n), k in sorted(brand_counts.items(), key=lambda x: x[0][1])],
                "colors": sorted(color_counts.values(), key=lambda x: x["name"]),
                "sizes": sorted(sizes),
                "price": {"min": min(prices), "max": max(prices)} if prices else {"min": None, "max": None},
            },
        })


class ProductDetailView(APIView):
    def get(self, request, slug):
        is_admin = request.user.is_authenticated and getattr(request.user, "role", None) == "admin"
        qs = Product.objects.select_related("category", "brand").prefetch_related("images")
        if not is_admin:
            qs = qs.filter(status=Product.STATUS_ACTIVE)
        product = qs.filter(slug=slug).first()
        if product is None:
            raise not_found("Produit introuvable.")
        variants = list(product.variants.active().select_related("model", "model__published_version"))
        if not variants and not is_admin:
            raise not_found("Produit introuvable.")
        return Response(product_detail(product, variants))

