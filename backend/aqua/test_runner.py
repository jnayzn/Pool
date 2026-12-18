import shutil
import tempfile

from django.test.runner import DiscoverRunner
from django.test.utils import override_settings


class AquaTestRunner(DiscoverRunner):
    """Isole les stockages de fichiers et le cache pendant les tests ; impose PostgreSQL."""

    def setup_test_environment(self, **kwargs):
        super().setup_test_environment(**kwargs)
        import logging

        logging.getLogger("django.request").setLevel(logging.ERROR)  # 4xx attendus : pas de bruit
        self._tmp = tempfile.mkdtemp(prefix="aqua-tests-")
        self._override = override_settings(
            AQUA_PRIVATE_MEDIA_ROOT=f"{self._tmp}/private",
            MEDIA_ROOT=f"{self._tmp}/media",
            AQUA_DEMO_MODE=False,
            AQUA_AI_PROVIDER="simulation",
        )
        self._override.enable()

    def teardown_test_environment(self, **kwargs):
        self._override.disable()
        shutil.rmtree(self._tmp, ignore_errors=True)
        super().teardown_test_environment(**kwargs)

    def setup_databases(self, **kwargs):
        from django.db import connection

        if connection.vendor != "postgresql":
            raise RuntimeError("Les tests AQUA exigent PostgreSQL (select_for_update, contraintes). Définissez DATABASE_URL.")
        return super().setup_databases(**kwargs)
