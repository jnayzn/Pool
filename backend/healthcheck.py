"""Contrôle de santé du conteneur : se présente comme le proxy, avec une adresse autorisée et en HTTPS."""
import os
import sys
import urllib.request

host = os.environ.get("DJANGO_ALLOWED_HOSTS", "localhost").split(",")[0].strip().lstrip(".") or "localhost"
request = urllib.request.Request("http://127.0.0.1:8000/api/health",
                                 headers={"Host": "localhost" if host == "*" else host, "X-Forwarded-Proto": "https"})
sys.exit(0 if urllib.request.urlopen(request, timeout=4).status == 200 else 1)
