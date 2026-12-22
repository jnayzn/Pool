"""Photos envoyées par le commerçant : redressées, réduites, converties en WebP et débarrassées de leurs métadonnées."""
import io

from PIL import Image, ImageCms, ImageOps

from ai.images import sniff_image
from core.errors import ApiError

FORMATS = {"image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WEBP"}
MAX_SIDE = 1600
MAX_PIXELS = 64_000_000  # photo de 50 Mpx acceptée, image « bombe » refusée avant décodage


def _to_srgb(img):
    """Les téléphones enregistrent souvent en Display P3 : sans conversion, les couleurs du produit changent."""
    mode = "RGBA" if img.mode in ("RGBA", "LA", "PA") or "transparency" in img.info else "RGB"
    profile = img.info.get("icc_profile")
    if profile and img.mode in ("RGB", "CMYK"):
        try:
            return ImageCms.profileToProfile(img, ImageCms.ImageCmsProfile(io.BytesIO(profile)), ImageCms.createProfile("sRGB"),
                                             outputMode="RGB")
        except ImageCms.PyCMSError:
            pass
    return img.convert(mode)


def optimise(data: bytes) -> bytes:
    mime = sniff_image(data)
    if mime is None:
        raise ApiError("IMAGE_INVALID", "Format refusé : JPEG, PNG ou WebP uniquement. Une photo iPhone en HEIC doit d'abord être exportée en JPEG.", 400)
    try:
        with Image.open(io.BytesIO(data)) as img:
            if img.format != FORMATS[mime]:
                raise ValueError("format incohérent")
            if img.width * img.height > MAX_PIXELS:
                raise ApiError("IMAGE_TOO_LARGE", "Image trop grande : 64 millions de pixels maximum.", 400)
            img.draft("RGB", (MAX_SIDE * 2, MAX_SIDE * 2))  # JPEG : décodage réduit, plus rapide
            out = _to_srgb(ImageOps.exif_transpose(img))
            out.thumbnail((MAX_SIDE, MAX_SIDE), Image.Resampling.LANCZOS)
            buffer = io.BytesIO()
            out.save(buffer, "WEBP", quality=84, method=4, exif=b"", icc_profile=b"")
    except ApiError:
        raise
    except Exception:
        raise ApiError("IMAGE_INVALID", "Image corrompue ou extension trompeuse.", 400)
    return buffer.getvalue()
