# Résultats des tests — 18/12/2026

Environnement de mesure : conteneur Linux de développement. Chromium (Playwright 1.63) avec **rendu WebGL logiciel SwiftShader**, sans GPU.
Les durées et images/s mesurées ici **ne représentent pas** un téléphone ou un ordinateur réel.

## 1. Résultats mesurés

| Suite | Commande | Résultat |
|---|---|---|
| API Django (PostgreSQL 17) | `manage.py test` | **91 tests, 0 échec** |
| Typage TypeScript | `npm run typecheck` (`tsc -b`) | **0 erreur** |
| Unitaires interface (sangle × bonnets) | `npm test` | **12/12** : 3 lunettes × (3 bonnets + sans bonnet), 0 pénétration, marge min. 0,30 à 0,45 mm, sangle à plus de 12 mm de hauteur à l'arrière |
| Build de production | `npm run build` | réussi |
| Bout en bout, pile Docker (`localhost:8080`) | `npx playwright test` | **11/11** (10 ordinateur 1440×900 + 1 mobile Pixel 7) |
| Pile Docker | `docker compose up` | db et backend « healthy », `/api/health` OK |

### Scénarios de recette (cahier des charges)

| N° | Vérifié automatiquement |
|---|---|
| R01 | Ouverture de la cabine depuis la fiche Aero Pro ; rotation à la souris (l'azimut change) ; vue de dos à 180° ± 10° avec la sangle `strap__cap-hydro` ; zoom par bouton ; réinitialisation à la vue initiale |
| R02 | Les **9 combinaisons** lunettes × bonnets : fichiers chargés exacts, sangle adaptée au bonnet, caméra conservée (profil 90°) ; retrait du bonnet → sangle `strap__none`. Captures : `frontend/test-results/r02-*.png` |
| R03 | Réseau ralenti (2,5 s par fichier) : quatre choix rapides → seul le dernier s'affiche. Fichier absent (404) → alerte, dernière sélection valide conservée, achat toujours possible |
| R04 | Cabine 89 + 35 = **124 DT** → panier 2 lignes → retrait du bonnet = 89 DT ; commande Tunis : 124 + 8 = **132 DT**, double-clic = une seule commande, statut « Reçue » ; Tataouine bloqué ; prix falsifié via l'API → **409 PRICE_CHANGED** |
| R05 | Dernière unité commandée par deux clients en même temps → **une 201 et une 409**, stock disponible 0 ; même clé d'idempotence envoyée deux fois → **même numéro de commande** (201 + 200) |
| R06 | Studio : fichier non GLB refusé ; GLB valide importé (licence obligatoire), décalé de 1,5 mm, enregistré, analysé, publié → `/api/tryon/catalog` renvoie exactement ces réglages et le fichier est servi ; restauration de la version précédente avec ses réglages |
| R07 | Client connecté : publication de modèle et liste des commandes admin → **403** ; commande d'un tiers → **404** (suivi avec mauvais jeton, espace client) sans fuite de données |
| Secours | `?no3d=1` (WebGL indisponible) : galerie, total 124 DT, ajout au panier |
| Mobile | Choix sous le nageur ; zoom par pincement tactile (deux doigts, CDP) |
| Catalogue | Filtres conservés au retour depuis une fiche ; recherche vide → « Réinitialiser les filtres » |

### Poids et temps (mesure locale, SwiftShader)
- Ouverture de `/cabine` : **3,2 Mo transférés** (gzip), dont 2,6 Mo de modèles 3D. Non compressés : nageur 3,97 Mo, bonnet 0,74 Mo, lunettes 0,33 à 0,40 Mo. Cible : ≤ 8 Mo.
- Équipements affichés **2,1 s** après la navigation, en réseau local. Ce n'est **pas** une mesure 4G.
- 19 appels de dessin. Images/s sous SwiftShader : environ 7, **non représentatif**.

### Bogues trouvés par ces tests et corrigés
- La cabine proposait par défaut l'article classé premier par ordre alphabétique (Confort Lycra). Elle propose désormais l'ensemble de la maquette, Aero Pro + Hydro (ordre du catalogue).
- Une recherche sans résultat faisait planter la page catalogue (prix min/max `null`).
- L'alerte « modèle non chargé » disparaissait aussitôt, quand la dernière sélection valide se rechargeait.

## 2. Tests restant à faire sur appareils réels

- iPhone (Safari iOS 17+) :
  - rotation au doigt et pincement ;
  - plein écran (repli CSS) ;
  - mémoire ;
  - perte de contexte WebGL ;
  - autorotation coupée si « réduire les animations » est activé.
- Android milieu de gamme (Chrome) : **≥ 30 images/s** pendant la rotation, échauffement, mode qualité réduite automatique.
- Réseau 4G réel ou simulé sur appareil : premier affichage du nageur **≤ 6 s**.
- Tablette, ordinateur portable avec GPU intégré.
- Lecteur d'écran (VoiceOver, TalkBack) sur la cabine, le panier et la commande.
- Recette visuelle du rendu par le client : le buste temporaire **n'est pas photoréaliste**.

## 3. Contenus manquants

- Buste de nageur réaliste sous licence. L'actuel est procédural : visage stylisé, signalé par la pastille « Modèles 3D temporaires ».
- Modèles 3D, photos et références des produits réellement vendus.
- Tarifs de livraison par gouvernorat. Les tarifs actuels sont fictifs : 8 DT, Tataouine non desservi.
- Textes légaux validés.
- Logo définitif.
- Coordonnées de la société.
- Contrats et clés : Meshy/Tripo (IA) et prestataire de paiement en ligne. Ces modules restent **en simulation**.
