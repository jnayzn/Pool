# AQUA — backend (Django 5.2 + DRF)

API de la boutique AQUA (équipement de natation, Tunisie, prix en TND stockés en **millimes entiers**) et de la
cabine d'essayage 3D. Contrat d'API : [`../docs/API.md`](../docs/API.md) (section « Écarts backend » en fin de fichier).

## Pile

Python 3.13 · Django 5.2 LTS · Django REST framework 3.18 · PostgreSQL (psycopg 3) · Pillow · gunicorn.
Versions exactes : `requirements.txt`.

## Organisation

| App | Rôle |
|---|---|
| `aqua/` | réglages (tout vient de l'environnement), URL, contrôle d'environnement (`envcheck.py`), lanceur de tests |
| `core/` | format d'erreur, CSRF pour les anonymes, permission `IsAdminRole`, journal d'audit, montants, `/api/config`, commande `seed_demo` |
| `accounts/` | utilisateur personnalisé (connexion par e-mail, rôle `customer`/`admin`), adresses, favoris, limitation des connexions |
| `catalog/` | catégories, marques, produits, variantes (stock physique / réservé + contraintes CHECK), images, mouvements de stock |
| `orders/` | gouvernorats et frais de port, promotions, devis, commande transactionnelle, statuts, retours, statistiques |
| `tryon/` | nageur de référence, modèles 3D et versions, validation GLB (`glb.py`), réglages d'ajustement (`fitting.py`), compatibilités, configurations, événements d'essayage |
| `ai/` | tâches de génération 3D par IA, contrôle des photos, fournisseurs (simulation par défaut) |
| `payments/` | moyens de paiement (`cod` réel ; `online_simulated` en démo seulement) |
| `tests/` | suite de tests (PostgreSQL obligatoire) |

## Installation locale

```bash
cd backend
python3.13 -m venv .venv
.venv/bin/pip install -r requirements.txt

# PostgreSQL jetable pour le développement / les tests
docker run -d --name aqua-test-pg -e POSTGRES_PASSWORD=aqua -e POSTGRES_USER=aqua -e POSTGRES_DB=aqua \
  -p 5433:5432 postgres:17-alpine

export DATABASE_URL=postgres://aqua:aqua@localhost:5433/aqua
export AQUA_DEMO_MODE=1                       # démo : clé secrète de dev générée, comptes démo
export AQUA_PRIVATE_MEDIA_ROOT=$PWD/.data/private
.venv/bin/python manage.py migrate
.venv/bin/python manage.py seed_demo
.venv/bin/python manage.py runserver 8000
```

Administration Django : `/django-admin/` (compte admin démo). L'administration métier passe par `/api/admin/…`.

## Variables d'environnement

| Variable | Défaut | Rôle |
|---|---|---|
| `AQUA_ENV` | `development` | `development`, `staging` ou `production` |
| `AQUA_DEMO_MODE` | `0` | `1` = mode démonstration. **Refus de démarrer si `AQUA_ENV=production`** |
| `DJANGO_SECRET_KEY` | — | **obligatoire hors démo** ; en démo une clé de dev évidente est utilisée (interdite en production) |
| `DATABASE_URL` | `postgres://aqua:aqua@localhost:5432/aqua` | base PostgreSQL |
| `DJANGO_DEBUG` | `0` | forcé à `0` en production |
| `DJANGO_ALLOWED_HOSTS` | `localhost,127.0.0.1` | liste séparée par des virgules |
| `CSRF_TRUSTED_ORIGINS` | vide | ex. `https://boutique.example.tn,http://localhost:5173` |
| `AQUA_MEDIA_ROOT` | `backend/.data/media` (`/data/media` en conteneur) | images produits publiques, servies sous `/media/` |
| `AQUA_PRIVATE_MEDIA_ROOT` | `/data/private` | GLB et photos IA, **jamais servis directement** |
| `AQUA_SERVE_FILES` | `1` | Django sert `/media/` et `/static/` (sinon laisser Nginx le faire) |
| `DJANGO_STATIC_ROOT` | `backend/staticfiles` | cible de `collectstatic` |
| `AQUA_CACHE` | `locmem` (`database` en conteneur) | cache utilisé par la limitation des connexions ; `database` le partage entre workers gunicorn |
| `AQUA_LOGIN_MAX_FAILURES` / `AQUA_LOGIN_WINDOW_SECONDS` | `5` / `900` | limitation : 5 échecs / 15 min par IP + e-mail |
| `AQUA_TRUSTED_PROXY_COUNT` | `0` | nombre de proxys de confiance pour lire `X-Forwarded-For` (1 derrière Nginx) |
| `AQUA_SECURE_COOKIES`, `AQUA_SSL_REDIRECT`, `AQUA_BEHIND_TLS_PROXY` | vrais en production | cookies `Secure`, redirection HTTPS, en-tête `X-Forwarded-Proto` |
| `AQUA_HSTS_SECONDS` / `AQUA_HSTS_INCLUDE_SUBDOMAINS` / `AQUA_HSTS_PRELOAD` | `31536000` en prod / `0` / `0` | HSTS (sous-domaines et préchargement à activer seulement si tout le domaine est en HTTPS) |
| `AQUA_GLB_MAX_BYTES` / `AQUA_GLB_MAX_TRIANGLES` | 15 Mo / 300 000 | limites de téléversement GLB |
| `AQUA_IMAGE_MAX_BYTES` | 5 Mo | images produits |
| `AQUA_STOCK_ALERT_THRESHOLD` | `3` | seuil des alertes de stock |
| `AQUA_AI_PROVIDER` | `simulation` | `simulation`, `meshy` ou `tripo` (voir « Simulé ») |
| `AQUA_MESHY_API_KEY`, `AQUA_TRIPO_API_KEY`, `AQUA_AI_ALLOW_SPEND` | vides / `false` | requis tous deux pour qu'un fournisseur réel soit même instancié |
| `AQUA_DEMO_ADMIN_PASSWORD` / `AQUA_DEMO_CUSTOMER_PASSWORD` | `aqua-admin-demo` / `aqua-client-demo` | mots de passe des comptes démo (mode démo uniquement) |
| `GUNICORN_WORKERS`, `GUNICORN_TIMEOUT`, `GUNICORN_FORWARDED_ALLOW_IPS` | `3`, `60`, `127.0.0.1` | conteneur |

## Commandes

```bash
python manage.py migrate
python manage.py seed_demo [--reset-passwords]   # refuse hors AQUA_DEMO_MODE=1 ; idempotent (ne crée que le manquant)
python manage.py createsuperuser                  # admin hors démo (rôle admin + accès /django-admin/)
python manage.py check --deploy                   # avec AQUA_ENV=production et une vraie clé
```

## Tests

PostgreSQL est **obligatoire** (le lanceur refuse SQLite : `select_for_update`, contraintes, concurrence).

```bash
cd backend
DATABASE_URL=postgres://aqua:aqua@localhost:5433/aqua DJANGO_SECRET_KEY=test-only-secret \
  .venv/bin/python manage.py test
```

Couvert : montants (recette 89 + 35 = 124 DT, + 8 DT = 132 DT ; retrait du bonnet → 89 DT), prix/total falsifiés
refusés, double soumission idempotente (même commande, aucune ligne en double, y compris en concurrence), dernière
unité commandée par 2 et 4 clients simultanés (threads, `TransactionTestCase`), livraison indisponible, transitions de
statut, annulation appelée deux fois → une seule libération (garde-fou + contraintes en base), contrôle de retour et
remise en stock, archivage d'une variante sans altérer les commandes, permissions (401/403/404 sans fuite, suivi
invité avec mauvais jeton), CSRF anonyme, limitation des connexions, GLB brouillon non téléchargeable publiquement,
validateur GLB (GLB minimal construit avec `struct`, mauvaise signature, URI externe, longueur tronquée, triangles…),
publication/restauration avec réglages, flux IA simulé sans réseau (socket bloquée), refus du mode démo en production,
statistiques hors commandes de test, `seed_demo`.

## Comptes de démonstration (mode démo uniquement)

| Rôle | E-mail | Mot de passe par défaut |
|---|---|---|
| Administrateur | `admin@aqua.demo` | `aqua-admin-demo` (ou `AQUA_DEMO_ADMIN_PASSWORD`) |
| Client | `client@aqua.demo` | `aqua-client-demo` (ou `AQUA_DEMO_CUSTOMER_PASSWORD`) |

Code promo démo : `BIENVENUE10` (10 % dès 100 DT). Tarif fictif 8 DT partout sauf Tataouine (aucun tarif → commande
bloquée avec message explicatif).

## Docker

```bash
docker build -t aqua-backend backend
# Derrière un proxy d'entreprise à CA privée :
#   docker build --secret id=extra_ca,src=ca.crt -t aqua-backend backend
```

Image `python:3.13-slim`, utilisateur non root `aqua`, `collectstatic` au build, volume `/data` (`media`, `private`).
`entrypoint.sh` : attente de PostgreSQL → `migrate` → `createcachetable` (si `AQUA_CACHE=database`) → `seed_demo` si
`AQUA_DEMO_MODE=1` → `gunicorn` sur le port 8000. Sonde : `GET /api/health`.

## Ce qui est simulé ou incomplet (à lire avant toute mise en ligne)

- **Données de démonstration** : produits, prix, marques et frais de port sont **fictifs**.
- **Modèles 3D** : les 6 modèles livrés avec le site ont `kind = procedural` : leur fichier GLB est servi par le frontend
  (`/models/aqua/`), pas par l'API. Ils illustrent des produits fictifs, d'où `placeholder: true` dans l'API.
- **Génération 3D par IA** : seul `SimulationProvider` fonctionne. Il fait avancer une progression factice (+25 % à
  chaque consultation ou toutes les 2 s) et, à la fin, crée un **brouillon** réutilisant un modèle livré avec
  le site, explicitement marqué « SIMULATION » (`simulated = true`). **Aucun modèle n'est généré, aucune photo n'est
  envoyée.** `MeshyProvider` et `TripoProvider` ne sont que des **squelettes** : ils lèvent `NotConfigured` sans clé API
  et `AQUA_AI_ALLOW_SPEND=true`, et même configurés leurs appels HTTP sont des `TODO` non implémentés (documentation
  officielle non vérifiée depuis l'environnement de développement). Si un fournisseur réel est demandé sans être
  configuré, l'application se replie sur la simulation (`/api/config` → `aiSimulated: true`).
- **Paiement en ligne** : `online_simulated` n'existe qu'en mode démo, ne contacte aucun prestataire et ne débite rien
  (référence `SIMULATION-…`). Seul le paiement à la livraison est réel.
- **Commandes de démo** : marquées `is_test` ; **les statistiques les excluent** par défaut (`includeTests=1` pour les
  voir).
- Pas d'envoi d'e-mail/SMS (confirmation, suivi) ; le jeton de suivi est renvoyé dans la réponse de commande.
- La limitation des connexions repose sur le cache Django : en `locmem` elle est propre à chaque processus (utiliser
  `AQUA_CACHE=database` avec plusieurs workers, ce que fait l'image Docker).
- Le filtrage du catalogue public se fait en Python après chargement des produits actifs : adapté à quelques centaines
  de produits, à revoir au-delà.
