FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    DJANGO_STATIC_ROOT=/app/staticfiles \
    AQUA_MEDIA_ROOT=/data/media \
    AQUA_PRIVATE_MEDIA_ROOT=/data/private \
    AQUA_CACHE=database

WORKDIR /app

RUN groupadd --system --gid 10001 aqua \
    && useradd --system --uid 10001 --gid aqua --home-dir /app --shell /usr/sbin/nologin aqua

COPY requirements.txt .
# CA supplémentaire optionnelle (proxy d'entreprise) : `--secret id=extra_ca,src=ca.crt`.
# Le secret n'est jamais écrit dans une couche de l'image.
RUN --mount=type=secret,id=extra_ca,required=false \
    if [ -s /run/secrets/extra_ca ]; then export PIP_CERT=/run/secrets/extra_ca; fi; \
    pip install -r requirements.txt

COPY --chown=aqua:aqua . .

# collectstatic n'a besoin ni de la base ni d'une vraie clé : clé factice limitée à cette étape.
RUN DJANGO_SECRET_KEY=build-only-collectstatic-key python manage.py collectstatic --noinput \
    && mkdir -p /data/media /data/private \
    && chown aqua:aqua /app && chown -R aqua:aqua /data /app/staticfiles \
    && chmod +x /app/entrypoint.sh

USER aqua
VOLUME ["/data"]
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=4).status == 200 else 1)"

ENTRYPOINT ["/app/entrypoint.sh"]
