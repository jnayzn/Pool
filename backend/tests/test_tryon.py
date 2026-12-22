import base64
import struct
from pathlib import Path

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase, TestCase, override_settings
from rest_framework.test import APIClient

from tryon.glb import build_glb, validate_glb
from catalog.models import ProductImage
from tryon.models import ModelVersion

from .factories import make_catalog, make_users


def minimal_gltf(triangles=1, uri=None, image=None):
    """Un triangle (3 sommets float32) + éventuellement une image."""
    positions = struct.pack("<9f", 0, 0, 0, 1, 0, 0, 0, 1, 0)
    buf = {"byteLength": len(positions)}
    if uri is not None:
        buf["uri"] = uri
    gltf = {
        "asset": {"version": "2.0"},
        "buffers": [buf],
        "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": len(positions)}],
        "accessors": [{"bufferView": 0, "componentType": 5126, "count": 3 * triangles, "type": "VEC3",
                       "min": [0, 0, 0], "max": [1, 1, 0]}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0}, "material": 0}]}],
        "materials": [{"name": "frame"}],
        "nodes": [{"mesh": 0}],
        "scenes": [{"nodes": [0]}],
    }
    if image is not None:
        gltf["images"] = [image]
        gltf["textures"] = [{"source": 0}]
    return gltf, positions


def minimal_glb(**kw):
    gltf, positions = minimal_gltf(**kw)
    return build_glb(gltf, positions if "uri" not in gltf["buffers"][0] else None)


class GlbValidatorTests(SimpleTestCase):
    def test_valid_minimal(self):
        report = validate_glb(minimal_glb())
        self.assertTrue(report.ok, report.errors)
        self.assertEqual(report.stats["triangles"], 1)
        self.assertEqual(report.stats["meshes"], 1)
        self.assertEqual(report.stats["primitives"], 1)
        self.assertEqual(report.stats["materials"], 1)
        self.assertTrue(report.stats["hasBinChunk"])

    def test_meshopt_accepted(self):
        gltf, positions = minimal_gltf()
        ext = "EXT_meshopt_compression"
        gltf["extensionsRequired"] = [ext, "KHR_mesh_quantization"]
        gltf["buffers"].append({"byteLength": 4096, "extensions": {ext: {"fallback": True}}})
        report = validate_glb(build_glb(gltf, positions))
        self.assertTrue(report.ok, report.errors)
        self.assertEqual(report.warnings, [])
        # Une taille décompressée démesurée est refusée, un second buffer ordinaire aussi
        gltf["buffers"][1]["byteLength"] = 10**10
        self.assertFalse(validate_glb(build_glb(gltf, positions)).ok)
        gltf["buffers"][1] = {"byteLength": 36}
        self.assertFalse(validate_glb(build_glb(gltf, positions)).ok)

    def test_site_model_accepted(self):
        path = Path(__file__).resolve().parents[2] / "frontend/public/models/aqua/goggles-racer.glb"
        if not path.exists():
            self.skipTest("frontend absent (image Docker du backend)")
        report = validate_glb(path.read_bytes())
        self.assertTrue(report.ok, report.errors)
        self.assertGreater(report.stats["triangles"], 1000)

    def test_unsupported_compression_refused(self):
        gltf, positions = minimal_gltf()
        gltf["extensionsRequired"] = ["KHR_draco_mesh_compression"]
        report = validate_glb(build_glb(gltf, positions))
        self.assertFalse(report.ok)
        self.assertIn("Draco", report.errors[0])

    def test_bad_magic(self):
        data = bytearray(minimal_glb())
        data[0:4] = b"GLTX"
        report = validate_glb(bytes(data))
        self.assertFalse(report.ok)
        self.assertIn("glTF", report.errors[0])

    def test_version_1_refused(self):
        data = bytearray(minimal_glb())
        data[4:8] = struct.pack("<I", 1)
        self.assertFalse(validate_glb(bytes(data)).ok)

    def test_truncated(self):
        data = minimal_glb()
        report = validate_glb(data[:-8])
        self.assertFalse(report.ok)
        self.assertIn("tronqué", report.errors[0])

    def test_trailing_garbage(self):
        self.assertFalse(validate_glb(minimal_glb() + b"\x00\x00\x00\x00").ok)

    def test_external_buffer_uri_refused(self):
        report = validate_glb(minimal_glb(uri="https://exemple.invalid/mesh.bin"))
        self.assertFalse(report.ok)
        self.assertTrue(any("externe" in e for e in report.errors))

    def test_external_image_uri_refused(self):
        report = validate_glb(minimal_glb(image={"uri": "texture.png"}))
        self.assertFalse(report.ok)
        self.assertTrue(any("texture externe" in e for e in report.errors))

    def test_data_uri_allowed_and_mime_reported(self):
        png = "data:image/png;base64," + base64.b64encode(b"\x89PNG\r\n\x1a\n").decode()
        gltf, positions = minimal_gltf(image={"uri": png})
        gltf["buffers"][0]["uri"] = "data:application/octet-stream;base64," + base64.b64encode(positions).decode()
        report = validate_glb(build_glb(gltf))
        self.assertTrue(report.ok, report.errors)
        self.assertEqual(report.stats["imageMimeTypes"], ["image/png"])
        self.assertEqual(report.stats["textures"], 1)

    def test_triangle_limit(self):
        report = validate_glb(minimal_glb(triangles=1000), max_triangles=999)
        self.assertFalse(report.ok)
        self.assertIn("triangles", report.errors[-1])

    def test_indices_count_used(self):
        gltf, positions = minimal_gltf()
        gltf["accessors"].append({"bufferView": 0, "componentType": 5123, "count": 600, "type": "SCALAR"})
        gltf["meshes"][0]["primitives"][0]["indices"] = 1
        self.assertEqual(validate_glb(build_glb(gltf, positions)).stats["triangles"], 200)

    def test_size_limit(self):
        report = validate_glb(minimal_glb(), max_bytes=10)
        self.assertFalse(report.ok)
        self.assertIn("volumineux", report.errors[0])

    def test_json_chunk_must_be_first(self):
        data = struct.pack("<4sII", b"glTF", 2, 12 + 8 + 4) + struct.pack("<II", 4, 0x004E4942) + b"\x00" * 4
        self.assertFalse(validate_glb(data).ok)

    def test_garbage_json(self):
        body = b"{not json}  "
        data = struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(body)) + struct.pack("<II", len(body), 0x4E4F534A) + body
        report = validate_glb(data)
        self.assertFalse(report.ok)
        self.assertIn("JSON", report.errors[0])


class ModelVersionApiTests(TestCase):
    def setUp(self):
        self.c = make_catalog()
        self.admin, self.alice, _ = make_users()
        self.client = APIClient()
        self.client.force_authenticate(self.admin)

    def upload(self, data=None, license_text="CC-BY 4.0 — AQUA"):
        f = SimpleUploadedFile("lunettes.glb", data or minimal_glb(), content_type="model/gltf-binary")
        return self.client.post(f"/api/admin/models/{self.c['gm'].pk}/versions", {"file": f, "license": license_text,
                                                                                  "notes": "v test"}, format="multipart")

    def test_upload_creates_draft_and_draft_file_is_private(self):
        r = self.upload()
        self.assertEqual(r.status_code, 201, r.content)
        v = r.json()["version"]
        self.assertEqual(v["status"], "draft")
        self.assertEqual(v["version"], 2)
        self.assertEqual(len(v["sha256"]), 64)
        url = v["fileUrl"]
        self.assertEqual(self.client.get(url).status_code, 200)  # admin
        anon = APIClient()
        self.assertEqual(anon.get(url).status_code, 404)
        customer = APIClient()
        customer.force_authenticate(self.alice)
        self.assertEqual(customer.get(url).status_code, 404)
        # Publication -> téléchargement public.
        self.assertEqual(self.client.post(f"/api/admin/model-versions/{v['id']}/publish").status_code, 200)
        r = anon.get(url)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(b"".join(r.streaming_content)[:4], b"glTF")
        item = anon.get("/api/tryon/catalog").json()["goggles"][0]
        self.assertEqual(item["version"]["kind"], "glb")
        self.assertFalse(item["placeholder"])
        self.assertIsNone(item["proceduralKey"])

    def test_upload_rejected_with_report(self):
        r = self.upload(b"not a glb at all")
        self.assertEqual(r.status_code, 400)
        self.assertEqual(r.json()["code"], "GLB_INVALID")
        self.assertTrue(r.json()["details"]["errors"])
        self.assertEqual(ModelVersion.objects.filter(kind="glb").count(), 0)
        self.assertEqual(self.upload(license_text="").json()["code"], "LICENSE_REQUIRED")

    @override_settings(AQUA_GLB_MAX_BYTES=50)
    def test_upload_size_limit(self):
        self.assertEqual(self.upload().status_code, 400)

    def test_customer_cannot_upload(self):
        self.client.force_authenticate(self.alice)
        self.assertEqual(self.upload().status_code, 403)

    def test_settings_patch_only_on_draft_and_validated(self):
        published = self.c["gm"].published_version
        r = self.client.patch(f"/api/admin/model-versions/{published.pk}", {"settings": published.settings}, format="json")
        self.assertEqual(r.status_code, 409)
        draft = self.client.post(f"/api/admin/models/{self.c['gm'].pk}/versions/duplicate",
                                 {"fromVersionId": published.pk}, format="json").json()
        self.assertEqual(draft["status"], "draft")
        self.assertEqual(draft["settings"], published.settings)
        good = dict(published.settings, scale=1.2, position=[0, 0.01, 0.02])
        r = self.client.patch(f"/api/admin/model-versions/{draft['id']}", {"settings": good}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["settings"]["scale"], 1.2)
        for bad in (
            dict(good, scale=20),
            dict(good, anchor="pieds"),
            dict(good, position=[0, 0]),
            dict(good, position=[0, True, 0]),
            dict(good, materials={"frame": {"color": "bleu"}}),
            dict(good, materials={"frame": {"opacity": 2}}),
            dict(good, tintSlot="inexistant"),
            dict(good, extra=1),
        ):
            r = self.client.patch(f"/api/admin/model-versions/{draft['id']}", {"settings": bad}, format="json")
            self.assertEqual(r.status_code, 400, bad)

    def test_publish_then_restore_brings_back_settings(self):
        gm = self.c["gm"]
        v1 = gm.published_version
        v1_settings = dict(v1.settings)
        draft = self.client.post(f"/api/admin/models/{gm.pk}/versions/duplicate", {"fromVersionId": v1.pk}, format="json").json()
        new_settings = dict(v1_settings, scale=1.5, rotationDeg=[5, 0, 0])
        self.client.patch(f"/api/admin/model-versions/{draft['id']}", {"settings": new_settings}, format="json")
        self.assertEqual(self.client.post(f"/api/admin/model-versions/{draft['id']}/publish").status_code, 200)
        anon = APIClient()
        item = anon.get("/api/tryon/catalog").json()["goggles"][0]
        self.assertEqual(item["version"]["id"], draft["id"])
        self.assertEqual(item["version"]["settings"]["scale"], 1.5)
        v1.refresh_from_db()
        self.assertEqual(v1.status, "archived")
        # Republier un brouillon déjà publié ou « publier » une archive : refusé.
        self.assertEqual(self.client.post(f"/api/admin/model-versions/{v1.pk}/publish").status_code, 409)
        self.assertEqual(self.client.post(f"/api/admin/model-versions/{v1.pk}/restore").status_code, 200)
        item = anon.get("/api/tryon/catalog").json()["goggles"][0]
        self.assertEqual(item["version"]["id"], v1.pk)
        self.assertEqual(item["version"]["settings"], v1_settings)
        self.assertEqual(ModelVersion.objects.filter(model=gm, status="published").count(), 1)
        actions = [e["action"] for e in self.client.get("/api/admin/audit?action=model_version").json()["results"]]
        self.assertIn("model_version.restored", actions)
        self.assertIn("model_version.published", actions)

    def test_tryon_catalog_shape(self):
        d = APIClient().get("/api/tryon/catalog").json()
        self.assertEqual(d["swimmerId"], "nageur-reference")
        item = d["goggles"][0]
        self.assertTrue(item["placeholder"])
        self.assertEqual(item["proceduralKey"], "goggles:aero")
        self.assertIsNone(item["thumbnail"])  # aucune photo dans ce jeu d'essai
        ProductImage.objects.create(product=self.c["gv"].product, variant=self.c["gv"], external_url="/images/produits/x.webp")
        item = APIClient().get("/api/tryon/catalog").json()["goggles"][0]
        self.assertEqual(item["variants"][0]["image"], "/images/produits/x.webp")
        self.assertEqual(item["thumbnail"], "/images/produits/x.webp")
        self.assertEqual(item["variants"][0]["available"], 10)
        self.assertEqual(d["compatibility"][0]["status"], "validated")

    def test_tryon_events(self):
        anon = APIClient()
        r = anon.post("/api/tryon/events", {"sessionId": "sess-abcdef12", "variantId": self.c["gv"].pk, "kind": "view"},
                      format="json")
        self.assertEqual(r.status_code, 204)
        r = anon.post("/api/tryon/events", {"sessionId": "x", "variantId": self.c["gv"].pk, "kind": "view"}, format="json")
        self.assertEqual(r.status_code, 400)

    def test_compatibility_put(self):
        r = self.client.put("/api/admin/compatibility", [
            {"gogglesModelId": self.c["gm"].pk, "capModelId": self.c["cm"].pk, "status": "disabled", "note": "Sangle gênée"}],
            format="json")
        self.assertEqual(r.status_code, 200, r.content)
        d = APIClient().get("/api/tryon/catalog").json()
        self.assertEqual(d["compatibility"][0]["status"], "disabled")
        r = self.client.put("/api/admin/compatibility", [
            {"gogglesModelId": self.c["cm"].pk, "capModelId": self.c["gm"].pk, "status": "disabled"}], format="json")
        self.assertEqual(r.status_code, 400)
