# AQUA — boutique de natation avec cabine d'essayage 3D

Boutique en ligne en français pour la Tunisie, avec des prix en dinars (DT). Une **cabine 3D** permet d'essayer lunettes et bonnets sur un nageur réaliste (scan 3D), en rotation libre sur 360°.

| Partie | Technologie |
|---|---|
| Interface | React 19 + Vite 8 + TypeScript, Tailwind 4, three.js / React Three Fiber |
| API | Django 5.2 LTS + Django REST framework |
| Base | PostgreSQL 17 |
| Modèles et photos | Blender 5.3 en Python (`assets3d/`), non nécessaire pour lancer le site |
| Exécution | Docker Compose (db, backend gunicorn, frontend Nginx) |

> **Mode démonstration**
> - Catalogue, prix, stocks, frais de port, et textes légaux sont **fictifs ou provisoires**.
> - Les photos de la boutique sont des **images de synthèse** de produits fictifs, à remplacer par les photos des articles réellement vendus.
> - Paiement à la livraison seulement. Le paiement en ligne et la génération 3D par IA restent **simulés** : aucun prestataire n'est configuré et aucune clé n'est fournie.
> - Aucune mise en production n'a été faite.

## Démarrer en local (démo, sans aucune clé externe)

```bash
docker compose up -d --build
# puis ouvrir http://localhost:8080
```

Au premier démarrage, le backend :
- attend PostgreSQL ;
- applique les migrations ;
- charge les données de démonstration (`seed_demo`) parce que `AQUA_DEMO_MODE=1`. Une seule fois : ce que vous supprimez ne revient pas. Pour vendre vos propres articles, voir `docs/AJOUT_PRODUIT.md`.

| Compte démo | Mot de passe |
|---|---|
| `admin@aqua.demo` (administration, 3D Studio) | `aqua-admin-demo` |
| `client@aqua.demo` | `aqua-client-demo` |

Ces comptes n'existent qu'en mode démo. Le mode démo est **refusé** si `AQUA_ENV=production`.

Pages principales :
- `/` accueil ;
- `/boutique` catalogue et filtres ;
- `/produit/lunettes-aero-pro` ;
- `/cabine` cabine 3D ;
- `/panier` ;
- `/commande` paiement à la livraison ;
- `/suivi` ;
- `/compte` ;
- `/admin`, dont `/admin/studio` pour l'AQUA 3D Studio.

## Développement sans Docker

```bash
# Base jetable
docker run -d --name aqua-dev-pg -e POSTGRES_USER=aqua -e POSTGRES_PASSWORD=aqua -e POSTGRES_DB=aqua -p 5433:5432 postgres:17-alpine
# API (voir backend/README.md)
cd backend && python3.13 -m venv .venv && .venv/bin/pip install -r requirements.txt
DATABASE_URL=postgres://aqua:aqua@localhost:5433/aqua AQUA_DEMO_MODE=1 .venv/bin/python manage.py migrate
DATABASE_URL=postgres://aqua:aqua@localhost:5433/aqua AQUA_DEMO_MODE=1 .venv/bin/python manage.py seed_demo
DATABASE_URL=postgres://aqua:aqua@localhost:5433/aqua AQUA_DEMO_MODE=1 .venv/bin/python manage.py runserver 8000
# Interface (Node ≥ 22.22)
cd frontend && npm ci && npm run dev      # http://localhost:5173, /api relayé vers :8000
```

## Configuration

`.env.example` liste toutes les variables, **sans aucun secret**. Le fichier `.env` réel n'est jamais versionné.
La procédure de production (non exécutée) est décrite dans [docs/DEPLOIEMENT.md](docs/DEPLOIEMENT.md).

## Tests

```bash
# API : 91 tests (PostgreSQL requis)
cd backend && DATABASE_URL=postgres://aqua:aqua@localhost:5433/aqua DJANGO_SECRET_KEY=test-only-secret .venv/bin/python manage.py test
# Interface : types, tests unitaires (sangles et bonnets sur les vrais fichiers GLB), build
cd frontend && npm run typecheck && npm test && npm run build
# Bout en bout (scénarios R01 à R07 du cahier des charges) sur la pile Docker lancée
cd frontend && npx playwright test --trace off
```

Résultats mesurés et tests restant à faire : [docs/RESULTATS_TESTS.md](docs/RESULTATS_TESTS.md).

## Documentation

- [docs/API.md](docs/API.md) : contrat d'API.
- [docs/REMPLACEMENT_MODELES.md](docs/REMPLACEMENT_MODELES.md) : remplacer ou refaire les modèles 3D et les photos (conventions, Studio, atelier Blender).
- [docs/AJOUT_PRODUIT.md](docs/AJOUT_PRODUIT.md) : ajouter un produit, rendre un produit essayable en 3D.
- [docs/DEPLOIEMENT.md](docs/DEPLOIEMENT.md) : mise en production et retour arrière.
- [docs/LICENCES.md](docs/LICENCES.md) : inventaire des licences et des contenus.
- [docs/EXTENSIONS.md](docs/EXTENSIONS.md) : arabe/anglais, nageuse, paiement en ligne, IA.
- [TASKS.md](TASKS.md) : avancement.

## Structure

```
backend/   API Django (apps aqua, core, accounts, catalog, orders, tryon, ai, payments, tests)
frontend/  Interface React, scène 3D (src/three), optimisation des GLB (scripts/)
assets3d/  Atelier Blender : nageur, lunettes, bonnets, articles, photos ; archive du premier prototype
docs/      Guides
docker-compose.yml       démo locale (mode démo, mots de passe de démo locaux uniquement)
docker-compose.prod.yml  gabarit de production (variables obligatoires, mode démo coupé)
```
