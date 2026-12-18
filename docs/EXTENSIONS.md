# Extensions préparées (non activées)

## Arabe et anglais

Tous les textes sont aujourd'hui en français, directement dans les composants.
Pour ajouter des langues :
1. Extraire les chaînes dans `frontend/src/i18n/fr.json`, avec `react-i18next` ou un équivalent.
2. Ajouter `ar.json` et `en.json`.
3. Pour l'arabe, poser `dir="rtl"` sur `<html>` et remplacer les marges gauche/droite par les propriétés logiques de Tailwind (`ms-`, `me-`, `ps-`, `pe-`).
4. Côté API, les messages d'erreur ont un `code` stable : l'interface peut les traduire sans changer le backend.
5. Les prix restent en DT ; le format numérique dépend de la langue (`Intl.NumberFormat("ar-TN")`).

## Nageuse

La cabine charge le nageur depuis `SWIMMER_URL`. Une nageuse exige :
- un second buste respectant les mêmes conventions et ancres (`REMPLACEMENT_MODELES.md`) ;
- un sélecteur dans la cabine ;
- des sangles **recalculées** pour ce crâne : les équipements doivent avoir des nœuds de sangle propres à chaque buste, ou bien des réglages d'ajustement par buste.

Le modèle de données `Swimmer` côté backend prévoit déjà plusieurs nageurs.

## Paiement en ligne

Seul le **paiement à la livraison** est réel. Le moyen `online_simulated` n'existe qu'en mode démo et n'encaisse rien.
L'intégration d'un prestataire tunisien (par ex. Konnect, Flouci, ClicToPay) demande :
- un contrat ;
- des clés côté serveur ;
- un webhook signé, avec contrôle du montant en millimes et idempotence ;
- l'accord du responsable.

## Génération 3D par IA (Meshy / Tripo)

Le module est opérationnel **en simulation uniquement**. Il permet de suivre une tâche, de contrôler les photos et de produire un modèle simulé.
Pour un vrai prestataire, il faut :
- `AQUA_AI_PROVIDER=meshy|tripo` ;
- la clé dans l'environnement serveur ;
- `AQUA_AI_ALLOW_SPEND=true`.

Tant que ces conditions ne sont pas réunies, aucun appel payant n'est possible. Un modèle généré par IA doit ensuite passer par le Studio (ajustement, analyse des pénétrations, publication manuelle).
