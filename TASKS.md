# AQUA — suivi des tâches

Légende : [x] fait et vérifié · [~] fait, vérification sur appareil réel à faire · [ ] à faire

## Lot 1 — Prototype 3D
- [x] Nageur de référence : buste masculin adulte, peau mouillée, gouttelettes. **Modèle temporaire** généré en GLB.
- [x] Lunettes (Aero Pro, Vision Classic, Racer Miroir) et bonnets (Hydro, Dôme Pro, Confort Lycra) : objets indépendants posés sur des ancres.
- [x] Sangle calculée pour chaque bonnet (4 variantes par paire de lunettes), sans pénétration (12/12 cas contrôlés).
- [x] Rotation 360° réelle (aucune image plate), zoom molette/pincement/boutons, vues face/profil/dos/plongée, réinitialisation, plein écran (repli CSS sur iPhone).
- [x] Chargement « la dernière demande gagne », conservation de la sélection valide en cas d'erreur.
- [x] Repli sans WebGL : galerie, prix et achat conservés.
- [~] Fluidité ≥ 30 i/s sur mobile et poids ≤ 8 Mo / 6 s en 4G : poids mesuré (environ 5,2 Mo non compressés), fluidité non mesurable sans appareil réel.
- [ ] Remplacer le buste temporaire par un buste photoréaliste sous licence.

## Lot 2 — Cabine
- [x] 3 lunettes × 3 bonnets, couleurs, retrait, total dynamique, ajout groupé au panier.
- [x] Configuration enregistrée (compte client, ou appareil pour un invité).
- [x] Mobile : choix sous le nageur.
- [x] 9 combinaisons testées automatiquement (R02).

## Lot 3 — Boutique
- [x] Accueil, catalogue avec filtres dans l'URL, recherche, fiches produits.
- [x] Panier avec devis serveur et acceptation des changements de prix.
- [x] Commande invitée, paiement à la livraison, frais de port par gouvernorat, gouvernorat non desservi bloqué.
- [x] Contrôles serveur : prix, stock (verrous, contraintes CHECK), idempotence, pas de survente (R04, R05).
- [x] Suivi de commande par jeton, espace client (commandes, configurations, favoris, adresses).

## Lot 4 — Administration et AQUA 3D Studio
- [x] Administration sécurisée par rôle, contrôle côté serveur (R07) et journal d'audit.
- [x] Produits, variantes, stock motivé, images, catégories, marques, promotions, commandes, clients (lecture seule), livraison, IA (simulation).
- [x] Studio :
  - [x] import GLB contrôlé ;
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

## Lot 5 — Infrastructure
- [x] Docker Compose (PostgreSQL 17, Django/gunicorn, Nginx), migrations, données de démo.
- [x] Mode démo isolé : refusé en production, bandeau visible.
- [x] `.env.example` sans secret, gabarit de production.
- [x] README, guides (remplacement des modèles, ajout de produit, déploiement), inventaire des licences.

## Lot 6 — Vérification
- [x] Backend : 91 tests. Frontend : typage, 12 tests unitaires, build, tests de bout en bout (voir docs/RESULTATS_TESTS.md).
- [ ] Recette sur appareils réels : iPhone Safari, Android Chrome milieu de gamme, tablette.

## Lot 7 — Extensions (préparées, non activées)
- [~] Génération 3D par IA : **simulation** uniquement.
- [~] Paiement en ligne : **simulation** uniquement, en mode démo.
- [ ] Arabe/anglais, nageuse : voir docs/EXTENSIONS.md.

## Contenus à fournir
- Buste réaliste.
- Modèles 3D produits.
- Photos.
- Logo final.
- Tarifs transporteur.
- Textes légaux.
- Coordonnées de la société.
