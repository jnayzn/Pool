"""Validation d'un fichier glTF binaire (GLB 2.0) — Python pur, sans dépendance.

Contrôles :
- taille maximale ;
- en-tête : magie ``glTF``, version 2, longueur déclarée == taille du fichier ;
- découpage en blocs (chunks) : premier bloc JSON obligatoire, puis BIN optionnel ;
- JSON lisible, ``asset.version`` 2.x ;
- AUCUNE ressource externe : tout ``uri`` de buffer/image doit être absent (données dans le
  bloc BIN) ou une URI ``data:`` ;
- comptages (meshes, primitives, matériaux, textures, images) et estimation des triangles
  (indices/3, sinon POSITION/3 ; bandes et éventails : n-2) ;
- refus au-delà d'un nombre de triangles configurable ;
- types MIME des images embarquées ;
- compressions : meshopt acceptée, Draco et KTX2 refusées (la cabine n'a pas leur décodeur).

Les messages d'erreur sont en français et indiquent quoi corriger.
"""
from __future__ import annotations

import json
import struct
from dataclasses import dataclass, field

GLB_MAGIC = b"glTF"
CHUNK_JSON = 0x4E4F534A
CHUNK_BIN = 0x004E4942
ALLOWED_IMAGE_MIME = {"image/png", "image/jpeg", "image/webp"}
MESHOPT = "EXT_meshopt_compression"
# Extensions « requises » que la cabine sait lire (GLTFLoader + décodeur meshopt)
SUPPORTED_EXTENSIONS = {MESHOPT, "KHR_mesh_quantization", "EXT_texture_webp", "KHR_texture_transform", "KHR_materials_unlit"}
# Compressions qui exigent un décodeur que la cabine n'embarque pas : le modèle ne s'afficherait pas
UNSUPPORTED_COMPRESSIONS = {
    "KHR_draco_mesh_compression": "compression Draco",
    "KHR_texture_basisu": "textures KTX2/Basis",
}
MAX_DECODED_BYTES = 128 * 1024 * 1024


@dataclass
class GlbReport:
    ok: bool = True
    errors: list = field(default_factory=list)
    warnings: list = field(default_factory=list)
    stats: dict = field(default_factory=dict)

    def error(self, message):
        self.ok = False
        self.errors.append(message)

    def as_dict(self):
        return {"ok": self.ok, "errors": self.errors, "warnings": self.warnings, "stats": self.stats}


def _mb(n):
    return f"{n / (1024 * 1024):.1f} Mo"


def _data_uri_mime(uri):
    # data:image/png;base64,....
    head = uri[5:].split(",", 1)[0]
    return head.split(";", 1)[0] or "application/octet-stream"


def validate_glb(data: bytes, max_bytes: int = 15 * 1024 * 1024, max_triangles: int = 300_000) -> GlbReport:
    report = GlbReport()
    size = len(data)
    report.stats["sizeBytes"] = size

    if size > max_bytes:
        report.error(
            f"Fichier trop volumineux : {_mb(size)} pour un maximum de {_mb(max_bytes)}. "
            "Réduisez les textures (1024 px suffisent) ou compressez la géométrie avant export."
        )
        return report
    if size < 12:
        report.error("Fichier vide ou tronqué : l'en-tête GLB (12 octets) est incomplet. Réexportez le modèle au format .glb.")
        return report

    magic, version, declared_length = struct.unpack_from("<4sII", data, 0)
    if magic != GLB_MAGIC:
        report.error(
            "Ce n'est pas un fichier GLB (signature « glTF » absente). Exportez le modèle en glTF binaire (.glb), "
            "pas en .gltf + .bin, .fbx ou .obj."
        )
        return report
    if version != 2:
        report.error(f"Version GLB {version} non prise en charge : seule la version 2 est acceptée. Réexportez en glTF 2.0.")
        return report
    if declared_length != size:
        if declared_length > size:
            report.error(
                f"Fichier tronqué : l'en-tête annonce {declared_length} octets mais le fichier en contient {size}. "
                "Le téléversement ou l'export a probablement été interrompu ; réessayez."
            )
        else:
            report.error(
                f"Longueur incohérente : l'en-tête annonce {declared_length} octets mais le fichier en contient {size} "
                "(données en trop à la fin). Réexportez le modèle."
            )
        return report

    # --- Blocs ---
    offset = 12
    chunks = []
    while offset < size:
        if offset + 8 > size:
            report.error("En-tête de bloc incomplet en fin de fichier. Réexportez le modèle.")
            return report
        chunk_length, chunk_type = struct.unpack_from("<II", data, offset)
        start = offset + 8
        end = start + chunk_length
        if end > size:
            report.error(
                f"Bloc n°{len(chunks) + 1} tronqué : {chunk_length} octets annoncés, {size - start} disponibles. Réexportez le modèle."
            )
            return report
        if chunk_length % 4 != 0:
            report.warnings.append(f"Bloc n°{len(chunks) + 1} non aligné sur 4 octets (toléré).")
        chunks.append((chunk_type, data[start:end]))
        offset = end

    if not chunks or chunks[0][0] != CHUNK_JSON:
        report.error("Le premier bloc doit être le bloc JSON du glTF. Fichier non conforme : réexportez-le.")
        return report
    bin_chunk = None
    for index, (ctype, payload) in enumerate(chunks[1:], start=2):
        if ctype == CHUNK_BIN:
            if index != 2 or bin_chunk is not None:
                report.error("Le bloc binaire (BIN) doit suivre immédiatement le bloc JSON et être unique.")
                return report
            bin_chunk = payload
        elif ctype == CHUNK_JSON:
            report.error("Plusieurs blocs JSON trouvés : fichier non conforme.")
            return report
        else:
            report.warnings.append(f"Bloc de type inconnu 0x{ctype:08X} ignoré.")

    try:
        gltf = json.loads(chunks[0][1].rstrip(b" \x00").decode("utf-8"))
    except (UnicodeDecodeError, ValueError):
        report.error("Le bloc JSON est illisible (UTF-8/JSON invalide). Réexportez le modèle.")
        return report
    if not isinstance(gltf, dict):
        report.error("Le bloc JSON doit être un objet glTF.")
        return report

    asset = gltf.get("asset")
    asset_version = str(asset.get("version", "")) if isinstance(asset, dict) else ""
    if not asset_version.startswith("2"):
        report.error(f"asset.version vaut « {asset_version or 'absente'} » : seul glTF 2.0 est accepté.")

    def as_list(key):
        value = gltf.get(key, [])
        if not isinstance(value, list):
            report.error(f"La propriété « {key} » doit être une liste.")
            return []
        return value

    buffers = as_list("buffers")
    images = as_list("images")
    meshes = as_list("meshes")
    materials = as_list("materials")
    textures = as_list("textures")
    accessors = as_list("accessors")

    # --- Ressources externes interdites ---
    for i, buf in enumerate(buffers):
        if not isinstance(buf, dict):
            report.error(f"buffers[{i}] invalide.")
            continue
        uri = buf.get("uri")
        if uri is not None and not (isinstance(uri, str) and uri.startswith("data:")):
            report.error(
                f"buffers[{i}] référence une ressource externe (« {str(uri)[:80]} »). Les fichiers externes sont interdits : "
                "exportez en .glb avec toutes les données embarquées."
            )
        if uri is None:
            meshopt = (buf.get("extensions") or {}).get(MESHOPT) if isinstance(buf.get("extensions"), dict) else None
            if i != 0 and isinstance(meshopt, dict) and meshopt.get("fallback") is True:
                # Buffer « de secours » de la compression meshopt : volontairement vide, il annonce la taille décompressée
                if not isinstance(buf.get("byteLength"), int) or not 0 <= buf["byteLength"] <= MAX_DECODED_BYTES:
                    report.error(f"buffers[{i}] : taille décompressée invalide ou supérieure à {_mb(MAX_DECODED_BYTES)}.")
            elif i != 0:
                report.error(f"buffers[{i}] sans URI : seul le premier buffer peut pointer vers le bloc BIN.")
            elif bin_chunk is None:
                report.error("buffers[0] attend un bloc BIN, absent du fichier. Réexportez le modèle.")
            elif isinstance(buf.get("byteLength"), int) and buf["byteLength"] > len(bin_chunk):
                report.error(
                    f"buffers[0] annonce {buf['byteLength']} octets mais le bloc BIN n'en contient que {len(bin_chunk)}. Fichier tronqué."
                )

    image_mimes = []
    for i, img in enumerate(images):
        if not isinstance(img, dict):
            report.error(f"images[{i}] invalide.")
            continue
        uri = img.get("uri")
        if uri is not None:
            if not (isinstance(uri, str) and uri.startswith("data:")):
                report.error(
                    f"images[{i}] référence une texture externe (« {str(uri)[:80]} »). Embarquez les textures dans le .glb."
                )
                continue
            mime = _data_uri_mime(uri)
        else:
            mime = img.get("mimeType") or "inconnu"
            if "bufferView" not in img:
                report.error(f"images[{i}] n'a ni bufferView ni URI : texture manquante.")
        image_mimes.append(mime)
        if mime not in ALLOWED_IMAGE_MIME:
            report.warnings.append(f"images[{i}] au format {mime} : préférez PNG, JPEG ou WebP.")

    # --- Géométrie ---
    def accessor_count(idx, where):
        if not isinstance(idx, int) or idx < 0 or idx >= len(accessors) or not isinstance(accessors[idx], dict):
            report.error(f"{where} référence un accessor inexistant ({idx}).")
            return None
        count = accessors[idx].get("count")
        if not isinstance(count, int) or count < 0:
            report.error(f"accessors[{idx}].count invalide.")
            return None
        return count

    primitive_count = 0
    triangles = 0
    bbox_min = [None, None, None]
    bbox_max = [None, None, None]
    for mi, mesh in enumerate(meshes):
        prims = mesh.get("primitives", []) if isinstance(mesh, dict) else []
        if not isinstance(prims, list):
            report.error(f"meshes[{mi}].primitives invalide.")
            continue
        for pi, prim in enumerate(prims):
            primitive_count += 1
            if not isinstance(prim, dict):
                report.error(f"meshes[{mi}].primitives[{pi}] invalide.")
                continue
            mode = prim.get("mode", 4)
            attrs = prim.get("attributes") if isinstance(prim.get("attributes"), dict) else {}
            where = f"meshes[{mi}].primitives[{pi}]"
            if "indices" in prim:
                n = accessor_count(prim["indices"], where + ".indices")
            elif "POSITION" in attrs:
                n = accessor_count(attrs["POSITION"], where + ".POSITION")
            else:
                report.error(f"{where} n'a pas d'attribut POSITION.")
                n = None
            pos_idx = attrs.get("POSITION")
            if isinstance(pos_idx, int) and 0 <= pos_idx < len(accessors) and isinstance(accessors[pos_idx], dict):
                acc = accessors[pos_idx]
                # Coordonnées quantifiées : min/max ne sont pas en mètres, on ne les affiche pas
                if acc.get("componentType") == 5126 and isinstance(acc.get("min"), list) and isinstance(acc.get("max"), list) and len(acc["min"]) == 3 == len(acc["max"]):
                    for k in range(3):
                        lo, hi = acc["min"][k], acc["max"][k]
                        if isinstance(lo, (int, float)) and isinstance(hi, (int, float)):
                            bbox_min[k] = lo if bbox_min[k] is None else min(bbox_min[k], lo)
                            bbox_max[k] = hi if bbox_max[k] is None else max(bbox_max[k], hi)
            if n is None:
                continue
            if mode == 4:
                triangles += n // 3
            elif mode in (5, 6):
                triangles += max(0, n - 2)
            # points (0) et lignes (1, 2, 3) : aucun triangle

    report.stats.update(
        {
            "meshes": len(meshes),
            "primitives": primitive_count,
            "materials": len(materials),
            "textures": len(textures),
            "images": len(images),
            "imageMimeTypes": image_mimes,
            "triangles": triangles,
            "hasBinChunk": bin_chunk is not None,
            "extensionsUsed": gltf.get("extensionsUsed", []) if isinstance(gltf.get("extensionsUsed"), list) else [],
            "extensionsRequired": gltf.get("extensionsRequired", []) if isinstance(gltf.get("extensionsRequired"), list) else [],
            "boundingBox": {"min": bbox_min, "max": bbox_max} if None not in bbox_min + bbox_max else None,
        }
    )
    if not meshes:
        report.error("Le fichier ne contient aucun maillage (meshes vide). Vérifiez la sélection à l'export.")
    if triangles > max_triangles:
        report.error(
            f"Modèle trop détaillé : environ {triangles} triangles pour un maximum de {max_triangles}. "
            "Simplifiez le maillage (modificateur Decimate dans Blender par exemple)."
        )
    for ext in report.stats["extensionsRequired"]:
        if isinstance(ext, str) and ext in UNSUPPORTED_COMPRESSIONS:
            report.error(
                f"{UNSUPPORTED_COMPRESSIONS[ext]} ({ext}) non prise en charge par la cabine. "
                "Réexportez sans cette compression, ou avec la compression meshopt et des textures WebP."
            )
        elif ext not in SUPPORTED_EXTENSIONS:
            report.warnings.append(f"Extension requise « {ext} » : vérifiez qu'elle est prise en charge par la cabine.")
    return report


def build_glb(gltf: dict, bin_payload: bytes | None = None) -> bytes:
    """Assemble un GLB (utilitaire de test et d'outillage)."""
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    json_bytes += b" " * ((4 - len(json_bytes) % 4) % 4)
    out = struct.pack("<II", len(json_bytes), CHUNK_JSON) + json_bytes
    if bin_payload is not None:
        bin_payload += b"\x00" * ((4 - len(bin_payload) % 4) % 4)
        out += struct.pack("<II", len(bin_payload), CHUNK_BIN) + bin_payload
    return struct.pack("<4sII", GLB_MAGIC, 2, 12 + len(out)) + out
