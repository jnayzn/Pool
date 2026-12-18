# Inventaire des licences et des contenus

## Contenus livrés avec le projet

| Contenu | Origine | Statut |
|---|---|---|
| Nageur, 3 lunettes, 3 bonnets (`frontend/public/models/placeholders/*.glb`) | Générés par le code AQUA (`scripts/generate-placeholders.ts`) | Propriété du projet. **Temporaires**, à remplacer par des modèles sous licence commerciale |
| Illustrations produits (`frontend/public/demo/*.svg`) | Générées par `scripts/generate-demo-svgs.mjs` | Propriété du projet. Marquées « Illustration de démonstration », à remplacer par de vraies photos |
| Logo et favicon AQUA | Dessinés en SVG dans le code | À valider ou remplacer par la charte définitive |
| Environnement lumineux de la scène | Lightformers drei (aucun fichier HDR externe) | Aucune licence tierce |
| Police Manrope | `@fontsource-variable/manrope` | SIL Open Font License 1.1 |
| Textes (CGV, livraison, retours, confidentialité) | Rédigés comme textes **provisoires** | Validation juridique obligatoire avant ouverture |
| Catalogue, prix, stocks, tarifs de livraison | Données de démonstration (`backend/seed/demo_catalog.json`) | **Fictifs** |

## Contenus manquants (à fournir par le client)

- Buste de nageur réaliste (scan ou sculpture), licence d'usage commercial web incluse.
- Modèles 3D des produits réellement vendus, ou contrat Meshy/Tripo pour les générer.
- Photos produits.
- Logo final.
- Tarifs du transporteur par gouvernorat.
- Textes légaux validés.
- Coordonnées de la société.

## Dépendances logicielles principales

| Paquet | Licence |
|---|---|
| React, React DOM, react-router, Vite, TypeScript (Apache-2.0), Tailwind CSS, zustand | MIT |
| three.js, @react-three/fiber, @react-three/drei | MIT |
| GSAP | Standard « no charge » license (usage commercial gratuit, https://gsap.com/standard-license) |
| Django, Django REST framework | BSD-3-Clause |
| psycopg 3 | LGPL-3.0 (utilisé comme bibliothèque, sans modification) |
| gunicorn | MIT |
| Pillow | MIT-CMU |
| PostgreSQL | PostgreSQL License |
| Nginx (image nginx-unprivileged) | BSD-2-Clause |
| Playwright, Vitest (tests uniquement) | Apache-2.0 / MIT |

Liste exhaustive : `frontend/package-lock.json` et `backend/requirements.txt`. Commande : `npx license-checker --summary`.
