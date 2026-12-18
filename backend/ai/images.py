"""Contrôle des photos fournies pour une génération 3D par IA."""
import hashlib
import io

from PIL import Image, UnidentifiedImageError

VIEWS = ["face", "dos", "gauche", "droite", "dessus", "dessous", "45"]
MIN_IMAGES = 4
MAX_IMAGES = 8
MIN_SIDE = 512
MAX_IMAGE_BYTES = 10 * 1024 * 1024


def sniff_image(data: bytes):
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


PIL_FORMATS = {"image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WEBP"}
EXTENSIONS = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}


def check_images(files):
    """files : liste de (nom, octets, vue). Retourne (rapport, images_acceptées)."""
    errors = []
    items = []
    accepted = []
    if not MIN_IMAGES <= len(files) <= MAX_IMAGES:
        errors.append(f"Fournissez entre {MIN_IMAGES} et {MAX_IMAGES} photos (reçu : {len(files)}).")
    seen_views = set()
    for index, (name, data, view) in enumerate(files, start=1):
        problems = []
        mime = sniff_image(data)
        width = height = None
        if view not in VIEWS:
            problems.append(f"Vue « {view or 'absente'} » inconnue : choisissez parmi {', '.join(VIEWS)}.")
        elif view in seen_views:
            problems.append(f"La vue « {view} » est fournie plusieurs fois.")
        seen_views.add(view)
        if len(data) > MAX_IMAGE_BYTES:
            problems.append("Photo trop lourde (10 Mo maximum).")
        if mime is None:
            problems.append("Format non reconnu : seules les photos JPEG, PNG ou WebP sont acceptées.")
        else:
            try:
                with Image.open(io.BytesIO(data)) as img:
                    if img.format != PIL_FORMATS[mime]:
                        raise UnidentifiedImageError("format incohérent")
                    width, height = img.size
                    img.verify()
            except Exception:
                problems.append("Fichier image corrompu ou incohérent avec son extension.")
            else:
                if min(width, height) < MIN_SIDE:
                    problems.append(f"Résolution insuffisante ({width}×{height}) : au moins {MIN_SIDE} px de côté.")
        item = {"index": index, "name": name, "view": view, "mime": mime, "width": width, "height": height,
                "size": len(data), "ok": not problems, "problems": problems}
        items.append(item)
        if not problems:
            accepted.append({**item, "sha256": hashlib.sha256(data).hexdigest(), "data": data})
    if "face" not in seen_views:
        errors.append("Ajoutez au moins une vue de face (« face »).")
    ok = not errors and all(i["ok"] for i in items)
    return {"ok": ok, "errors": errors, "images": items}, accepted
