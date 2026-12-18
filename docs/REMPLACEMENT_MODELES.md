# Remplacer les modèles 3D temporaires

Les modèles livrés dans `frontend/public/models/placeholders/` sont **temporaires**. Ils ont été produits par le générateur procédural d'AQUA (`npm run gen:models`) : un nageur sculpté par champ de distance, 3 lunettes et 3 bonnets.
Ils sont de vrais fichiers GLB et sont chargés exactement comme le seront les modèles définitifs. Tant qu'ils sont en service, la cabine affiche la pastille « Modèles 3D temporaires ».

Le visage reste stylisé. Le rendu photoréaliste demandé (nageur de la page 4 du cahier des charges) exige un **buste scanné ou sculpté par un professionnel**. Ce buste n'est pas fourni.

## 1. Conventions obligatoires

| Élément | Règle |
|---|---|
| Format | glTF 2.0 binaire (`.glb`), un seul fichier, textures intégrées (KTX2/WebP acceptés) |
| Unités | **mètres** (une tête adulte mesure environ 0,23 m de haut) |
| Axes | **+Y vers le haut, +Z vers l'avant** (le nageur regarde vers +Z) |
| Origine | au **point d'ancrage** de l'équipement (voir ci-dessous) |
| Matériaux | un matériau par **slot**, nommé exactement : `frame`, `lens`, `strap`, `gasket`, `cap`, `logo`… |
| Sangle des lunettes | un nœud par variante de bonnet : `strap__cap-hydro`, `strap__cap-dome`, `strap__cap-lycra`, `strap__none` |
| Poids | lunettes ≤ 1,5 Mo, bonnet ≤ 1,5 Mo, nageur ≤ 5 Mo ; **total d'une scène ≤ 8 Mo** (cible du cahier des charges) |
| Triangles | nageur ≤ 200 k, équipement ≤ 40 k |
| Taille d'import | 15 Mo maximum (contrôlée par le navigateur puis par le serveur) |

Points d'ancrage, repère du nageur, origine au centre du crâne :

| Ancre | Position (m) | Usage |
|---|---|---|
| `eyes` | `[0, 0.012, 0.085]` | lunettes |
| `skull` | `[0, 0, 0]` | bonnets |
| `nose` | `[0, -0.033, 0.122]` | pince-nez |
| `ears` | `[0, -0.006, -0.008]` | bouchons d'oreilles |

## 2. Nageur de référence

1. Faire réaliser un buste masculin adulte qui respecte les conventions ci-dessus : crâne centré sur l'origine, yeux à l'ancre `eyes`, peau mouillée, tête et cou, sans cheveux qui dépassent d'un bonnet. Le contrat doit inclure **la licence d'usage commercial sur le web**.
2. Le déposer sous `frontend/public/models/swimmer.glb`, puis modifier `SWIMMER_URL` dans `frontend/src/three/runtime/gltfCache.ts`.
3. Si le crâne diffère du gabarit, **refaire les bonnets et la sangle** sur le nouveau buste. Les sangles temporaires ne sont valables que pour le crâne temporaire.
4. Lancer `npm test` (contrôle de sangle) et `npx playwright test` (scénarios R01 à R03).

## 3. Lunettes ou bonnet : passage par l'AQUA 3D Studio

1. Se connecter avec un compte administrateur et ouvrir **Administration → 3D Studio**.
2. Ouvrir le modèle concerné, ou bien « Nouveau modèle » (nom + slot).
3. **Importer un GLB**. La licence est obligatoire. Le serveur contrôle :
   - l'en-tête glTF 2.0 ;
   - la taille ;
   - le JSON ;
   - les buffers ;
   - les accesseurs ;
   - les URI externes (refusées) ;
   - les extensions non prises en charge.

   Le rapport d'import affiche les erreurs, les avertissements et les statistiques. Une version **brouillon** est alors créée.
4. Ajuster le modèle :
   - ancre, position (mm), rotation (°), échelle, au gizmo ou au clavier ;
   - matériaux par slot : couleur, rugosité, métal, opacité, reflets ;
   - slot teinté par la couleur de la variante.
5. Choisir un équipement partenaire, par exemple un bonnet pour des lunettes, puis lancer **« Analyser les pénétrations »**. Aucune pénétration ne doit dépasser 2 mm.
6. Vérifier les vues face, profil, dos et plongée, ainsi que l'aperçu téléphone.
7. **Enregistrer**, puis **Publier**. La cabine publique charge aussitôt la nouvelle version.
8. En cas de problème, sélectionner une version archivée puis **Restaurer** : la version revient avec ses réglages.

Les fichiers GLB importés sont stockés hors de la racine web (`AQUA_PRIVATE_MEDIA_ROOT`). Ils ne sont servis au public que s'ils sont publiés.

## 4. Régénérer les modèles temporaires

```bash
cd frontend
npm run gen:models    # environ 25 s ; échoue si une sangle traverse la tête, une oreille ou un bonnet
npm run gen:svg       # illustrations de démonstration des fiches produits
```

`manifest.json` contient, pour chaque fichier, la taille, l'empreinte SHA-256 et le résultat du contrôle de sangle.

## 5. Génération par IA (Meshy / Tripo)

Ce module reste **en simulation**. Aucune clé n'est configurée et `AQUA_AI_ALLOW_SPEND=false`. Une tâche simulée produit un modèle procédural marqué « simulé ». Elle ne vaut pas validation d'un vrai modèle.
Pour activer un prestataire, il faut :
- un contrat ;
- une clé saisie dans l'environnement serveur (jamais dans le dépôt) ;
- `AQUA_AI_ALLOW_SPEND=true` ;
- l'accord explicite du responsable.
