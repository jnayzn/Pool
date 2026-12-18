# Déploiement (procédure — **non exécutée**)

> Aucune mise en production n'a été faite. La procédure ci-dessous ne doit être lancée **qu'avec l'autorisation écrite du responsable du projet**.

## Pré-requis

- Un serveur Linux avec Docker Engine ≥ 27 et le plugin Compose.
- Un nom de domaine et un certificat TLS : reverse proxy frontal (Caddy, Traefik ou Nginx) qui termine HTTPS et transmet vers le port 8080.
- Des sauvegardes PostgreSQL automatiques (pg_dump quotidien, rétention 30 jours, test de restauration).
- Un fichier `.env` **hors dépôt** (droits 600), créé à partir de `.env.example` :
  - `AQUA_ENV=production` et `AQUA_DEMO_MODE=0`. Le backend **refuse de démarrer** si le mode démo est actif en production.
  - `DJANGO_SECRET_KEY` : 50 caractères aléatoires ou plus, `python -c "import secrets;print(secrets.token_urlsafe(64))"`.
  - `POSTGRES_PASSWORD` : mot de passe fort et unique.
  - `DJANGO_ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS` (`https://…`).
  - `AQUA_TRUSTED_PROXY_COUNT=1` derrière un seul proxy.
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

## Retour arrière

1. Sauvegarder la base **avant** toute mise à jour : `docker compose exec db pg_dump -U aqua -Fc aqua > avant-<version>.dump`.
2. En cas d'échec, revenir au tag précédent : `git checkout <tag-precedent>`, puis `build` et `up -d`.
3. Si une migration a été appliquée et n'est pas réversible, restaurer le dump : `pg_restore --clean -d aqua avant-<version>.dump`, depuis le conteneur db.
4. Modèles 3D : utiliser « Restaurer » dans le Studio pour revenir à la version précédente. Aucune intervention serveur n'est nécessaire.
