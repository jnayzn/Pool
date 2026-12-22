# Résultats des tests (22/12/2026)

Environnement de mesure : conteneur Linux de développement. Chromium (Playwright 1.63) avec **rendu WebGL logiciel SwiftShader**, sans GPU.
Les durées et images/s mesurées ici **ne représentent pas** un téléphone ou un ordinateur réel.

## 1. Résultats mesurés

| Suite | Commande | Résultat |
|---|---|---|
| API Django (PostgreSQL 17) | `manage.py test` | **105 tests, 0 échec** |
| Typage TypeScript | `npm run typecheck` (`tsc -b`) | **0 erreur** |
| Géométrie, sur les vrais fichiers GLB | `npm test` | **18/18** : 12 combinaisons sangle × bonnet sans pénétration (marge minimale 0,33 à 0,47 mm sur la surface touchée), bonnets enfoncés de 0,65 mm au plus dans la peau, lunettes sans contact anormal |
| Build de production | `npm run build` | réussi |
| Bout en bout, piles Docker de démonstration | `npx playwright test` | **13/13** (12 ordinateur 1440×900 + 1 mobile Pixel 7) |
| Débordement horizontal | 10 pages × 5 largeurs (320 à 1440 px) | **aucun** |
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
| Mes produits | Depuis l'administration : marque, article, deux variantes (dont une dupliquée), deux photos de téléphone couchées et lourdes, un fichier refusé, ordre des photos, mise en vente ; l'article apparaît sur l'accueil, en boutique et dans la cabine, s'ajoute au panier, puis s'archive par lot |
| Mobile | Choix sous le nageur ; zoom par pincement tactile (deux doigts, CDP) |
| Catalogue | Filtres conservés au retour depuis une fiche ; recherche vide → « Réinitialiser les filtres » |

### Essai avec un catalogue de commerçant (piles Docker séparées, 22/12/2026)
- 30 articles ajoutés, 13 articles de démonstration archivés depuis la liste : boutique sur 2 pages, menu et accueil sans trace de la démonstration, rien ne revient après redémarrage du serveur.
- Boutique neuve hors démonstration : pages accueil, boutique et cabine correctes sans aucun article.
- Transfert répété en local vers une pile `AQUA_ENV=production`, avec un proxy HTTPS simulé par ses en-têtes : 30 articles et leurs photos présents, compte de démonstration refusé, adresse IP du client correcte, conteneur « healthy ». **Aucune mise en ligne réelle.**

### Poids et temps (mesure locale, SwiftShader)
- Accueil : **0,80 Mo** transférés sur ordinateur, 0,73 Mo sur mobile, sans le moteur 3D. Boutique : 0,78 Mo.
- Ouverture de `/cabine` : **2,04 Mo transférés**, dont 1,36 Mo de modèles 3D. Équipements affichés 5,7 s après la navigation en rendu logiciel ; ce n'est **pas** une mesure 4G. Cible du cahier des charges : ≤ 8 Mo.
- Fichiers : nageur 942 Ko, bonnets 213 à 248 Ko, lunettes 188 à 215 Ko (géométrie compressée meshopt, textures WebP).
- 13 appels de dessin. Images/s sous SwiftShader : 2 à 3, **non représentatif** d'une carte graphique.

### Bogues trouvés par ces tests et par la relecture, corrigés
- La cabine proposait par défaut l'article classé premier par ordre alphabétique (Confort Lycra). Elle propose désormais l'ensemble de la maquette, Aero Pro + Hydro (ordre du catalogue).
- Une recherche sans résultat faisait planter la page catalogue (prix min/max `null`).
- La sangle changeait une image après le bonnet (visible sur un appareil lent). Les deux changent maintenant ensemble.
- L'import du Studio refusait les GLB compressés meshopt, dont ceux livrés avec le site. Il les accepte, et refuse Draco et KTX2 que la cabine ne sait pas lire.
- La fiche produit débordait à droite sur téléphone.
- L'accueil téléchargeait le moteur 3D (1 Mo) sans l'utiliser, à cause du découpage des fichiers JavaScript.
- L'accueil promettait la livraison dans les 24 gouvernorats, alors que Tataouine n'est pas desservie dans les données. Le texte ne le promet plus.
- La boutique n'affichait que les 24 premiers articles, sans page suivante.
- Les articles, photos et comptes de démonstration supprimés revenaient à chaque redémarrage.
- Sur téléphone, un nom long chevauchait le prix. Un article sans photo affichait un rectangle vide.
- Derrière un proxy HTTPS, le site de production se serait redirigé sans fin, le conteneur aurait été déclaré en panne, et tous les clients auraient partagé la même adresse IP pour la limite de connexion.
- L'alerte « modèle non chargé » disparaissait aussitôt, quand la dernière sélection valide se rechargeait.
- Sur un ordinateur sans accélération graphique, le bas de l'eau (accueil) et des vues 3D disparaissait dès que le bandeau du site les recouvrait en partie. Un test vérifie maintenant la vue 3D dans ce cas.
- Le nageur disparaissait le temps d'une image quand la cabine baissait sa qualité pour rester fluide.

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
- Recette visuelle du rendu par le client.

## 3. Contenus manquants

- Nageur : scan réel sous licence CC BY 3.0. La licence couvre le scan, pas une autorisation d'image de la personne : à vérifier avec un juriste avant une exploitation commerciale.
- Modèles 3D, photos et références des produits réellement vendus.
- Tarifs de livraison par gouvernorat. Les tarifs actuels sont fictifs : 8 DT, Tataouine non desservi.
- Textes légaux validés.
- Logo définitif.
- Coordonnées de la société.
- Contrats et clés : Meshy/Tripo (IA) et prestataire de paiement en ligne. Ces modules restent **en simulation**.
