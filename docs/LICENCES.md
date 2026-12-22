# Inventaire des licences et des contenus

## Contenus livrés avec le projet

| Contenu | Origine | Statut |
|---|---|---|
| Nageur (`frontend/public/models/aqua/swimmer.glb`) et photos « porté » | Scan « Infinite, 3D Head Scan » de **Lee Perry-Smith** (Infinite-Realities), copie dans `assets3d/sources/lee-perry-smith/` | **Creative Commons Attribution 3.0**. Usage commercial autorisé, **mention de l'auteur obligatoire** (voir ci-dessous) |
| 3 lunettes, 3 bonnets (`frontend/public/models/aqua/*.glb`) | Modelés par le code de `assets3d/` | Propriété du projet. Ils illustrent des produits fictifs |
| Photos produits et accueil (`frontend/public/images/`) | Images de synthèse calculées avec Blender (`assets3d/render_products.py`) | Propriété du projet, sauf la tête du nageur (CC BY 3.0). À remplacer par les photos des articles réellement vendus |
| Décor du bassin, vagues, caustiques (`bassin.webp`, `eau-normale.webp`, `caustiques.webp`) | Calculés par `assets3d/make_textures.py` et `render_env.py` | Propriété du projet |
| Ancien prototype (`assets3d/archive-prototype/`) | Généré par le code AQUA | Propriété du projet. Archivé, non servi par le site |
| Logo et favicon AQUA | Dessinés en SVG dans le code | À valider ou remplacer par la charte définitive |
| Environnement lumineux de la scène | Panorama du bassin ci-dessus et Lightformers drei | Aucune licence tierce |
| Police Manrope | `@fontsource-variable/manrope` | SIL Open Font License 1.1 |
| Textes (CGV, livraison, retours, confidentialité) | Rédigés comme textes **provisoires** | Validation juridique obligatoire avant ouverture |
| Catalogue, prix, stocks, tarifs de livraison | Données de démonstration (`backend/seed/demo_catalog.json`) | **Fictifs** |

## Obligation liée au scan du nageur (CC BY 3.0)

La licence demande de citer l'auteur, de donner un lien vers la licence et de signaler les modifications.
- La mention est affichée sur la page publique `/infos/modeles-3d`, liée depuis le pied de page (« Cabine 3D et crédits »). **Ne pas la retirer tant que ce scan est utilisé**, y compris dans les photos.
- Modifications faites : traits du visage retouchés (joues, mâchoire, menton), couleur de peau corrigée, relief converti en textures, maillage compressé, oreilles rabattables sous le bonnet.
- La licence porte sur le droit d'auteur. Le visage provient d'une personne réelle : pour une campagne publicitaire, faire vérifier le **droit à l'image** ou commander un buste avec autorisation du modèle.

## Contenus manquants (à fournir par le client)

- Autorisation écrite du modèle, ou buste commandé, si la boutique veut lever la réserve sur le droit à l'image.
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
| three-mesh-bvh | MIT |
| glTF-Transform, meshoptimizer, sharp (outils, non livrés au navigateur sauf le décodeur meshopt) | MIT / Apache-2.0 |
| Blender (atelier seulement, non livré) | GPL ; les images et modèles produits n'y sont pas soumis |
| Django, Django REST framework | BSD-3-Clause |
| psycopg 3 | LGPL-3.0 (utilisé comme bibliothèque, sans modification) |
| gunicorn | MIT |
| Pillow | MIT-CMU |
| PostgreSQL | PostgreSQL License |
| Nginx (image nginx-unprivileged) | BSD-2-Clause |
| Playwright, Vitest (tests uniquement) | Apache-2.0 / MIT |

Liste exhaustive : `frontend/package-lock.json` et `backend/requirements.txt`. Commande : `npx license-checker --summary`.
