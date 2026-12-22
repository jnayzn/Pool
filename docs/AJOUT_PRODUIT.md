# Ajouter vos produits

Tout se fait dans l'administration, sans toucher au code. L'accueil, le menu, la boutique, les filtres et le pied de page se mettent à jour seuls : une catégorie sans article en vente n'est pas affichée, et vos articles les plus récents passent devant sur l'accueil.

## Un article simple (maillot, palmes, serviette…)

1. **Marques** et **Catégories** : créez celles qui vous manquent. L'« ordre d'affichage » d'une catégorie fixe sa place dans la boutique ; les quatre premières qui ont une photo apparaissent sur l'accueil.
2. **Produits → Nouveau produit** : nom, catégorie, marque, descriptions. L'article est créé en brouillon, invisible des clients.
3. **Variantes** : une par couleur et par taille, avec
   - une référence unique (`SKU`, ex. `MOI-MAI-NOI-M`) ;
   - un prix en dinars (ex. `89,500`), un prix barré facultatif ;
   - un stock initial.

   Pour les autres tailles, utilisez **Dupliquer** : la couleur, le prix et le modèle 3D sont repris, il reste à changer la taille et la référence. Le stock se modifie ensuite par « Ajuster le stock », et chaque mouvement est inscrit au journal.
4. **Photos** : choisissez-en plusieurs d'un coup, ou déposez-les dans la zone.
   - JPEG, PNG ou WebP, 15 Mo chacune. Une photo iPhone au format HEIC doit être exportée en JPEG.
   - Le site les redresse, les réduit à 1600 px, les convertit en WebP et efface leurs métadonnées (dont la position GPS).
   - La première est la photo principale, la deuxième apparaît au survol. Les flèches changent l'ordre.
   - Liez une photo à sa **couleur** : elle s'affiche alors quand le client choisit cette couleur, quelle que soit la taille.
   - Des photos carrées, sur un fond clair et uni, donnent le meilleur résultat (le site recadre au carré).
5. **Mettre en vente**.

## Des lunettes ou un bonnet essayables en 3D

La cabine a besoin d'une forme 3D ; une photo ne suffit pas. Deux possibilités :

| | Forme livrée avec le site | Votre propre modèle 3D |
|---|---|---|
| Ce que voit le client | une forme **proche**, à la couleur de la variante, avec le logo AQUA | votre article |
| Ce qu'il faut | rien de plus | un fichier GLB (fournisseur, graphiste 3D) |
| Où | liste « Modèle 3D » de la variante | **AQUA 3D Studio**, voir `REMPLACEMENT_MODELES.md` |

Avec une forme livrée, ne présentez pas l'aperçu comme l'article exact. Si la différence est trop grande, ne cochez pas « Prêt pour la cabine » : l'article reste en vente normalement.

1. Dans la fiche, choisissez l'**emplacement d'essayage** (lunettes ou bonnet) et enregistrez.
2. Associez un **modèle 3D** à chaque variante.
3. Cochez **« Prêt pour la cabine »**, enregistrez, puis contrôlez dans `/cabine` : face, profil, dos (sangle), total, ajout au panier.
4. Si deux articles ne vont pas ensemble, déclarez-le dans **3D Studio → Compatibilités**. Par défaut, tout est compatible.

Vos lunettes prêtes pour la cabine apparaissent aussi sur l'accueil, dans « Voyez l'ensemble porté ».

## Retirer les articles de démonstration

**Produits** affiche un bandeau « articles de démonstration en vente » : sélectionnez-les en un clic, puis **Archiver**. Ils disparaissent de la boutique et de la cabine, et vous pouvez les remettre en vente plus tard.

La démonstration n'est chargée **qu'une fois** par base : ce que vous supprimez ou archivez ne revient pas au redémarrage. Pour recharger volontairement ce qui manque :

```bash
docker compose exec backend python manage.py seed_demo --force
```

La même liste sert à archiver ou à remettre en vente plusieurs de vos articles à la fois.

## Frais de livraison

**Livraison** : pour chaque gouvernorat, indiquez le tarif, le délai et l'activation. Un gouvernorat sans tarif bloque la commande avec un message explicite. Les tarifs de démonstration (8 DT partout, Tataouine non desservi) **sont fictifs** : remplacez-les par ceux de votre transporteur.

## Ne pas perdre vos produits

Vos articles sont dans la base, vos photos dans le volume `backend-data`. `docker compose down` les conserve ; `docker compose down -v` **efface tout**. Sauvegarde et passage sur le vrai serveur : `DEPLOIEMENT.md`.
