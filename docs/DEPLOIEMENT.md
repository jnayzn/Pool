# Déploiement (procédure — **non exécutée**)

> Aucune mise en production n'a été faite. La procédure ci-dessous ne doit être lancée **qu'avec l'autorisation écrite du responsable du projet**.

## Pré-requis

- Un serveur Linux avec Docker Engine ≥ 27 et le plugin Compose.
- Un nom de domaine et un certificat TLS : reverse proxy frontal (Caddy, Traefik ou Nginx) qui termine HTTPS et transmet vers le port 8080, avec les en-têtes `Host`, `X-Forwarded-For` et `X-Forwarded-Proto: https`. Sans ce dernier, le site redirige sans fin. Le port 8080 ne doit pas être joignable depuis Internet.
- Des sauvegardes PostgreSQL automatiques (pg_dump quotidien, rétention 30 jours, test de restauration).
- Un fichier `.env` **hors dépôt** (droits 600), créé à partir de `.env.example` :
  - `AQUA_ENV=production` et `AQUA_DEMO_MODE=0`. Le backend **refuse de démarrer** si le mode démo est actif en production.
  - `DJANGO_SECRET_KEY` : 50 caractères aléatoires ou plus, `python -c "import secrets;print(secrets.token_urlsafe(64))"`.
  - `POSTGRES_PASSWORD` : mot de passe fort et unique.
  - `DJANGO_ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS` (`https://…`).
  - `AQUA_TRUSTED_PROXY_COUNT=2` : votre proxy HTTPS et le Nginx du conteneur frontend. Avec une valeur trop basse, tous les clients partagent la même adresse IP pour la limite de tentatives de connexion.
  - `AQUA_AI_PROVIDER=simulation` et `AQUA_AI_ALLOW_SPEND=false`, sauf décision contraire.
- Contenus réels :
  - photos ;
  - modèles 3D sous licence ;
  - tarifs de livraison du transporteur ;
  - CGV, mentions légales et politique de confidentialité validées par un juriste ;
  - compte administrateur personnel (pas le compte démo).

## Mise en production

```bash
git checkout <tag-de-version>
docker compose -f docker-compose.prod.yml --env-file .env build
docker compose -f docker-compose.prod.yml --env-file .env run --rm backend python manage.py check --deploy
docker compose -f docker-compose.prod.yml --env-file .env up -d
docker compose -f docker-compose.prod.yml exec backend python manage.py createsuperuser
curl -fsS https://<domaine>/api/health
```

Contrôles après la mise en ligne :
- commande test (marquée « test » dans l'admin) ;
- cabine sur iPhone Safari et Android Chrome ;
- en-têtes de sécurité (HSTS activé au niveau du proxy TLS).

Une base neuve reçoit seulement les 24 gouvernorats (sans tarif), les catégories et les modèles 3D livrés : aucun produit ni prix fictif.

## Emporter les produits préparés en démonstration

Pour garder les articles saisis en local. Remplacez `aqua` par vos valeurs `POSTGRES_USER` et `POSTGRES_DB` côté serveur.

En local :

```bash
docker compose exec backend python manage.py createsuperuser   # votre compte, mot de passe fort
docker compose exec backend python manage.py retirer_demo      # archive les articles démo, supprime les comptes démo
docker compose exec -T db pg_dump -U aqua -Fc aqua > aqua.dump
docker compose cp backend:/data ./data-aqua                    # photos et modèles 3D
```

Sur le serveur, avec une base **vide** :

```bash
docker compose -f docker-compose.prod.yml --env-file .env up -d --wait db
docker compose -f docker-compose.prod.yml --env-file .env exec -T db pg_restore --no-owner -U aqua -d aqua < aqua.dump
docker compose -f docker-compose.prod.yml --env-file .env up -d
docker compose -f docker-compose.prod.yml --env-file .env cp ./data-aqua/. backend:/data
docker compose -f docker-compose.prod.yml --env-file .env exec -u 0 backend chown -R aqua:aqua /data
```

Ensuite, remplacer les tarifs de livraison de démonstration. Le dump contient des données personnelles si des commandes ont été passées : ne pas l'envoyer par e-mail et le supprimer après usage.

En production, le backend **refuse de démarrer** tant que les comptes de démonstration, au mot de passe public, existent dans la base.

## Retour arrière

1. Sauvegarder la base **avant** toute mise à jour : `docker compose exec db pg_dump -U aqua -Fc aqua > avant-<version>.dump`.
2. En cas d'échec, revenir au tag précédent : `git checkout <tag-precedent>`, puis `build` et `up -d`.
3. Si une migration a été appliquée et n'est pas réversible, restaurer le dump : `pg_restore --clean -d aqua avant-<version>.dump`, depuis le conteneur db.
4. Modèles 3D : utiliser « Restaurer » dans le Studio pour revenir à la version précédente. Aucune intervention serveur n'est nécessaire.
