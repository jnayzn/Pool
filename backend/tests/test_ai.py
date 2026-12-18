import io
import socket
from unittest import mock

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from PIL import Image
from rest_framework.test import APIClient

from ai.images import check_images
from ai.models import AiJob
from ai.providers import MeshyProvider, NotConfigured, SimulationProvider, TripoProvider, get_provider
from tryon.models import ModelVersion

from .factories import make_catalog, make_users

VIEWS = ["face", "dos", "gauche", "droite"]


def image_bytes(fmt="PNG", size=(512, 512)):
    buf = io.BytesIO()
    Image.new("RGB", size, (0, 150, 200)).save(buf, format=fmt)
    return buf.getvalue()


def no_network(*args, **kwargs):
    raise AssertionError("Appel réseau interdit pendant les tests")


@mock.patch.object(socket.socket, "connect", no_network)
class AiSimulationTests(TestCase):
    def setUp(self):
        self.c = make_catalog()
        self.admin, self.alice, _ = make_users()
        self.client = APIClient()
        self.client.force_authenticate(self.admin)

    def create_job(self, images=None, views=None):
        images = images if images is not None else [image_bytes(fmt) for fmt in ("PNG", "JPEG", "WEBP", "PNG")]
        views = views or VIEWS[: len(images)]
        files = [SimpleUploadedFile(f"photo{i}.bin", data) for i, data in enumerate(images)]
        return self.client.post("/api/admin/ai/jobs", {"modelId": self.c["gm"].pk, "images": files, "views": views},
                                format="multipart")

    def test_full_simulation_flow(self):
        r = self.create_job()
        self.assertEqual(r.status_code, 201, r.content)
        job = r.json()
        self.assertEqual(job["status"], "checked")
        self.assertTrue(job["simulated"])
        self.assertEqual(job["provider"], "simulation")
        self.assertEqual(len(job["images"]), 4)
        self.assertEqual(self.client.get(f"/api/admin/ai/jobs/{job['id']}").json()["status"], "checked")
        r = self.client.post(f"/api/admin/ai/jobs/{job['id']}/start")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["status"], "pending")
        self.assertTrue(r.json()["externalTaskId"].startswith("sim-"))
        progress = []
        for _ in range(10):
            d = self.client.get(f"/api/admin/ai/jobs/{job['id']}").json()
            progress.append(d["progress"])
            if d["status"] == "succeeded":
                break
        self.assertEqual(d["status"], "succeeded")
        self.assertEqual(progress, sorted(progress))
        version = ModelVersion.objects.get(pk=d["resultVersionId"])
        self.assertEqual(version.status, "draft")
        self.assertEqual(version.kind, "procedural")
        self.assertTrue(version.simulated)
        self.assertIn("SIMULATION", version.notes)
        self.assertEqual(version.procedural_key, "goggles:aero")
        # Validation puis publication de la version -> tâche « published ».
        self.assertEqual(self.client.post(f"/api/admin/ai/jobs/{job['id']}/validate").json()["status"], "validated")
        self.client.post(f"/api/admin/model-versions/{version.pk}/publish")
        self.assertEqual(AiJob.objects.get(pk=job["id"]).status, "published")

    def test_start_twice_refused(self):
        job = self.create_job().json()
        self.client.post(f"/api/admin/ai/jobs/{job['id']}/start")
        self.assertEqual(self.client.post(f"/api/admin/ai/jobs/{job['id']}/start").status_code, 409)

    def test_validate_before_success_refused(self):
        job = self.create_job().json()
        self.assertEqual(self.client.post(f"/api/admin/ai/jobs/{job['id']}/validate").status_code, 409)

    def test_image_checks(self):
        r = self.create_job(images=[image_bytes()] * 3)
        self.assertEqual(r.status_code, 400)
        self.assertEqual(r.json()["code"], "AI_IMAGES_INVALID")
        r = self.create_job(images=[image_bytes(size=(300, 600))] + [image_bytes()] * 3)
        self.assertEqual(r.status_code, 400)
        self.assertIn("Résolution", r.json()["details"]["checks"]["images"][0]["problems"][0])
        r = self.create_job(images=[b"GIF89a" + b"\x00" * 100] + [image_bytes()] * 3)
        self.assertEqual(r.status_code, 400)
        r = self.create_job(views=["face", "face", "dos", "inconnue"])
        self.assertEqual(r.status_code, 400)
        self.assertEqual(AiJob.objects.count(), 0)

    def test_customer_forbidden(self):
        self.client.force_authenticate(self.alice)
        self.assertEqual(self.create_job().status_code, 403)


class ProviderTests(TestCase):
    def test_remote_providers_not_configured_by_default(self):
        with self.assertRaises(NotConfigured):
            MeshyProvider()
        with self.assertRaises(NotConfigured):
            TripoProvider()

    @override_settings(AQUA_MESHY_API_KEY="cle-factice", AQUA_AI_ALLOW_SPEND=False)
    def test_key_without_spend_permission_is_refused(self):
        with self.assertRaises(NotConfigured):
            MeshyProvider()

    @override_settings(AQUA_AI_PROVIDER="meshy")
    def test_falls_back_to_simulation(self):
        self.assertIsInstance(get_provider(), SimulationProvider)
        self.assertTrue(APIClient().get("/api/config").json()["aiSimulated"])

    def test_check_images_pure(self):
        report, accepted = check_images([("a", image_bytes(), v) for v in VIEWS])
        self.assertTrue(report["ok"])
        self.assertEqual(len(accepted), 4)
