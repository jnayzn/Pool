# Modèles 3D et photos : remplacer ou refaire

Le site est livré avec un nageur réaliste (scan 3D sous licence CC BY 3.0, voir `LICENCES.md`), 3 lunettes et 3 bonnets modelés pour AQUA.
Les fichiers utilisés par le site sont dans `frontend/public/models/aqua/`. Leurs sources sont dans l'atelier `assets3d/`.

Les lunettes et bonnets illustrent des **produits fictifs**. Pour vendre de vrais articles, remplacez-les par les modèles et les photos de ces articles.

## 1. Conventions obligatoires

| Élément | Règle |
|---|---|
| Format | glTF 2.0 binaire (`.glb`), un seul fichier, textures intégrées (JPEG, PNG, WebP), compression meshopt acceptée. Draco et KTX2 sont refusés à l'import |
| Unités | **mètres** (une tête adulte mesure environ 0,23 m de haut) |
| Axes | **+Y vers le haut, +Z vers l'avant** (le nageur regarde vers +Z) |
| Origine | au **point d'ancrage** de l'équipement (voir ci-dessous) |
| Matériaux | un matériau par **slot**, nommé exactement. Lunettes : `frame`, `lens`, `gasket`, `strap`, `clip`, `logo`. Bonnets : `shell`, `inner`, `logo` |
| Sangle des lunettes | un nœud par variante de bonnet : `strap__cap-hydro`, `strap__cap-dome`, `strap__cap-lycra`, `strap__none` |
| Poids | lunettes ≤ 1,5 Mo, bonnet ≤ 1,5 Mo, nageur ≤ 5 Mo ; **total d'une scène ≤ 8 Mo** (cible du cahier des charges) |
| Triangles | nageur ≤ 200 k, équipement ≤ 40 k |
| Taille d'import | 15 Mo maximum (contrôlée par le navigateur puis par le serveur) |

Points d'ancrage, repère du nageur, origine au centre du crâne :

| Ancre | Position (m) | Usage |
|---|---|---|
| `eyes` | `[0, 0.012, 0.097]` | lunettes |
| `skull` | `[0, 0, 0]` | bonnets |
| `nose` | `[0, -0.031, 0.128]` | pince-nez |
| `ears` | `[0, -0.012, -0.008]` | bouchons d'oreilles |

## 2. Nageur de référence

Pour changer de nageur :
1. Obtenir un buste adulte qui respecte les conventions ci-dessus (crâne centré sur l'origine, yeux à l'ancre `eyes`, sans cheveux), avec **une licence d'usage commercial sur le web** et l'accord de la personne scannée.
2. Prévoir un morph target nommé `sous-bonnet` qui rabat les oreilles : la cabine l'active dès qu'un bonnet est porté.
3. Déposer le fichier dans `frontend/public/models/aqua/swimmer.glb` et reporter les ancres mesurées dans `frontend/src/three/anchors.ts` et `assets3d/lib/common.py`.
4. **Refaire les bonnets et les sangles** sur le nouveau crâne (section 4) : ils sont ajustés au dixième de millimètre sur le nageur actuel.
5. Lancer `npm test` (sangles, bonnets, lunettes) puis `npx playwright test` (scénarios R01 à R03).

Le nageur est immergé jusqu'aux épaules (`WATER_LEVEL`) : l'eau masque la coupe du buste.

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

## 4. Atelier Blender (`assets3d/`)

Utile seulement pour refaire les modèles ou les photos. Le site n'en a pas besoin pour fonctionner.

```bash
python3.13 -m venv ~/blender-env && ~/blender-env/bin/pip install bpy==5.3.1 pillow scipy trimesh scikit-image
export PY=~/blender-env/bin/python
cd assets3d
$PY build_swimmer.py       # nageur à partir du scan
$PY build_equipment.py     # 3 bonnets, 3 lunettes et leurs 4 sangles
$PY bake_web.py            # textures et GLB bruts
$PY render_env.py && $PY make_textures.py   # décor du bassin, vagues, caustiques
cd ../frontend && npm run models            # compression, écrit public/models/aqua et manifest.json
npm test                                    # échoue si une sangle, un bonnet ou une monture traverse la tête
```

Photos du catalogue et de l'accueil :

```bash
cd assets3d
sh catalogue.sh            # tout ; ou : pack | worn | articles | accueil
$PY render_products.py pack:goggles:aero:#00B8C4:aq-gog-aero-tur     # une seule photo
```

Comptez environ une minute par photo sur 4 cœurs, sans carte graphique. Les fichiers intermédiaires vont dans `assets3d/.cache/` (non versionné).

| Photo | Nom attendu dans `frontend/public/images/produits/` |
|---|---|
| Article seul, par variante | `<sku en minuscules>.webp` |
| Article porté | `<sku en minuscules>-porte.webp` |
| Article sans variante photographiée | `<slug du produit>.webp` |

## 5. Génération par IA (Meshy / Tripo)

Ce module reste **en simulation**. Aucune clé n'est configurée et `AQUA_AI_ALLOW_SPEND=false`. Une tâche simulée réutilise un modèle déjà livré avec le site, marqué « simulé ». Elle ne vaut pas validation d'un vrai modèle.
Pour activer un prestataire, il faut :
- un contrat ;
- une clé saisie dans l'environnement serveur (jamais dans le dépôt) ;
- `AQUA_AI_ALLOW_SPEND=true` ;
- l'accord explicite du responsable.
