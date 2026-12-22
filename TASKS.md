# AQUA — suivi des tâches

Légende : [x] fait et vérifié · [~] fait, vérification sur appareil réel à faire · [ ] à faire

## Lot 1 — Prototype 3D
- [x] Nageur de référence : homme adulte réaliste, issu d'un scan 3D réel (Lee Perry-Smith, **CC BY 3.0**, crédit obligatoire), peau mouillée. Il remplace le premier mannequin, archivé dans `assets3d/archive-prototype/`.
- [x] Lunettes (Aero Pro, Vision Classic, Racer Miroir) et bonnets (Hydro, Dôme Pro, Confort Lycra) : modelés sous Blender (`assets3d/`), objets indépendants posés sur des ancres.
- [x] Sangle calculée pour chaque bonnet (4 variantes par paire de lunettes), sans pénétration (12/12 cas contrôlés sur les vrais fichiers GLB).
- [x] Rotation 360° réelle (aucune image plate), zoom molette/pincement/boutons, vues face/profil/dos/plongée, réinitialisation, plein écran (repli CSS sur iPhone).
- [x] Chargement « la dernière demande gagne », conservation de la sélection valide en cas d'erreur.
- [x] Repli sans WebGL : galerie, prix et achat conservés.
- [~] Fluidité ≥ 30 i/s sur mobile et poids ≤ 8 Mo / 6 s en 4G : poids des sept modèles : 2,2 Mo ; équipements simplifiés à 25 000–47 000 triangles. Fluidité non mesurable sans appareil réel.

## Lot 2 — Cabine
- [x] 3 lunettes × 3 bonnets, couleurs, retrait, total dynamique, ajout groupé au panier.
- [x] Configuration enregistrée (compte client, ou appareil pour un invité).
- [x] Mobile : choix sous le nageur.
- [x] 9 combinaisons testées automatiquement (R02).

## Lot 3 — Boutique
- [x] Charte graphique refaite d'après la maquette : accueil, boutique, fiche, cabine, panier, commande, compte, administration.
- [x] Photos produits et photos portées : images de synthèse calculées sous Blender à partir des mêmes modèles que la cabine.
- [x] Accueil, catalogue avec filtres dans l'URL, recherche, fiches produits.
- [x] Panier avec devis serveur et acceptation des changements de prix.
- [x] Commande invitée, paiement à la livraison, frais de port par gouvernorat, gouvernorat non desservi bloqué.
- [x] Contrôles serveur : prix, stock (verrous, contraintes CHECK), idempotence, pas de survente (R04, R05).
- [x] Suivi de commande par jeton, espace client (commandes, configurations, favoris, adresses).

## Lot 4 — Administration et AQUA 3D Studio
- [x] Administration sécurisée par rôle, contrôle côté serveur (R07) et journal d'audit.
- [x] Produits, variantes, stock motivé, images, catégories, marques, promotions, commandes, clients (lecture seule), livraison, IA (simulation).
- [x] Studio :
  - [x] import GLB contrôlé (compression meshopt acceptée, Draco et KTX2 refusés avec explication) ;
  - [x] gizmo ;
  - [x] ancre, position, rotation, échelle ;
  - [x] matériaux par slot ;
  - [x] annuler/rétablir ;
  - [x] analyse des pénétrations ;
  - [x] compatibilités ;
  - [x] versions : enregistrer, dupliquer, publier, restaurer (R06) ;
  - [x] aperçu téléphone.
- [ ] Suppression de variante depuis l'interface (archivage seulement aujourd'hui).
- [ ] Édition des clients depuis l'administration.

### Vos propres produits
- [x] Accueil, menu, boutique et pied de page construits d'après le catalogue réel : plus aucun article ni catégorie fixé dans le code.
- [x] Pagination de la boutique (au-delà de 24 articles).
- [x] Photos : plusieurs à la fois, redressées, réduites, sans métadonnées, ordonnées, liées à une couleur.
- [x] Variantes : duplication pour les tailles. Liste des produits : archiver ou mettre en vente par lot.
- [x] Démonstration chargée une seule fois ; retrait en un clic, ou `retirer_demo` avant un passage en production.
- [x] Boutique neuve hors démonstration : gouvernorats sans tarif, catégories, modèles 3D livrés, aucun produit fictif.
- [ ] Import par lot depuis un tableur (CSV) : non demandé, possible si le catalogue est long.

## Lot 5 — Infrastructure
- [x] Docker Compose (PostgreSQL 17, Django/gunicorn, Nginx), migrations, données de démo.
- [x] Mode démo isolé : refusé en production, bandeau visible.
- [x] `.env.example` sans secret, gabarit de production.
- [x] README, guides (remplacement des modèles, ajout de produit, déploiement), inventaire des licences.

## Lot 6 — Vérification
- [x] Backend, typage, tests de géométrie, build et tests de bout en bout : voir docs/RESULTATS_TESTS.md.
- [ ] Recette sur appareils réels : iPhone Safari, Android Chrome milieu de gamme, tablette.

## Lot 7 — Extensions (préparées, non activées)
- [~] Génération 3D par IA : **simulation** uniquement.
- [~] Paiement en ligne : **simulation** uniquement, en mode démo.
- [ ] Arabe/anglais, nageuse : voir docs/EXTENSIONS.md.

## Contenus à fournir
- Modèles 3D et photos des produits réellement vendus (les articles actuels sont fictifs).
- Logo final.
- Tarifs transporteur.
- Textes légaux.
- Coordonnées de la société.
- Décision sur le nageur : garder le scan CC BY 3.0 avec son crédit, ou acheter un modèle avec autorisation d'image écrite avant une exploitation commerciale.
