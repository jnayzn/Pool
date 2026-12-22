# Ajouter un produit

## Produit simple (maillot, palmes, accessoire)

1. **Administration → Produits → Nouveau produit**.
2. Remplir les champs :
   - nom, catégorie, marque ;
   - description courte et longue, matière, entretien, guide des tailles ;
   - statut `brouillon` tant que les photos manquent.
3. **Variantes**. Chaque variante a :
   - une référence unique (`SKU`, ex. `AQ-MAI-ELAN-NOI-M`) ;
   - une couleur (nom + code hexadécimal) ;
   - une taille ;
   - un prix en dinars (3 décimales, ex. `89,000`) ;
   - un prix barré facultatif ;
   - un stock initial.

   Le stock se modifie ensuite **uniquement par ajustement motivé** (bouton « Ajuster le stock »). Chaque ajustement est inscrit au journal.
4. **Images** : JPEG, PNG ou WebP, 5 Mo maximum ; la première image est l'image principale, la deuxième apparaît au survol dans la boutique ; renseigner le texte alternatif. Préférer des photos **carrées**, 1000 px au moins, avec un fond clair homogène comme les photos de démonstration.
5. Passer le statut à **En vente**. Le produit apparaît dans la boutique, la recherche et les filtres.

## Lunettes ou bonnet essayables en cabine 3D

En plus des étapes ci-dessus :

1. Créer ou importer le modèle 3D dans **3D Studio** (voir `REMPLACEMENT_MODELES.md`), puis l'ajuster et le publier.
2. Dans la fiche produit (admin), choisir l'**emplacement d'essayage** (lunettes ou bonnet), associer le modèle 3D, puis cocher **« Prêt pour la cabine »**.
3. Pour chaque couleur de variante, vérifier la teinte appliquée au slot teinté (aperçu dans le Studio).
4. Dans **3D Studio → Compatibilités**, déclarer les associations lunettes × bonnet si une combinaison doit être interdite (par défaut, tout est compatible).
5. Contrôler dans `/cabine` :
   - la combinaison avec chacun des bonnets ;
   - la vue de dos (passage de la sangle) ;
   - le total ;
   - l'ajout groupé au panier.

## Frais de livraison

**Administration → Livraison**. Pour chaque gouvernorat, indiquer le tarif (en millimes), le délai et l'activation.
Un gouvernorat sans tarif bloque la commande avec un message explicite. Les tarifs de démonstration (8 DT partout, Tataouine non desservi) **sont fictifs** et doivent être remplacés par les tarifs du transporteur.
