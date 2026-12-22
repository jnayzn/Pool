#!/bin/sh
# Démarrage du backend AQUA : attente de PostgreSQL, migrations, données démo éventuelles, gunicorn.
set -eu

echo "[aqua] Attente de la base de données…"
python - <<'PY'
import os, sys, time
import psycopg
url = os.environ.get("DATABASE_URL", "")
for attempt in range(60):
    try:
        psycopg.connect(url, connect_timeout=3).close()
        print("[aqua] Base de données disponible.")
        sys.exit(0)
    except Exception as exc:  # noqa: BLE001
        print(f"[aqua] Base indisponible ({attempt + 1}/60) : {exc.__class__.__name__}")
        time.sleep(2)
sys.exit("[aqua] Abandon : base de données injoignable.")
PY

python manage.py migrate --noinput
if [ "${AQUA_CACHE:-locmem}" = "database" ]; then
    python manage.py createcachetable
fi

case "${AQUA_DEMO_MODE:-0}" in
    1|true|TRUE|yes|on)
        echo "[aqua] Mode démonstration : données fictives, chargées une seule fois."
        python manage.py seed_demo
        ;;
    *)
        # Au démarrage du serveur seulement : une commande de maintenance (retirer_demo…) doit toujours pouvoir passer.
        if [ "$#" -eq 0 ]; then python manage.py init_boutique; fi
        ;;
esac

if [ "$#" -gt 0 ]; then
    exec "$@"
fi
exec gunicorn aqua.wsgi:application \
    --bind 0.0.0.0:8000 \
    --workers "${GUNICORN_WORKERS:-3}" \
    --timeout "${GUNICORN_TIMEOUT:-60}" \
    --access-logfile - \
    --forwarded-allow-ips "${GUNICORN_FORWARDED_ALLOW_IPS:-127.0.0.1}"
