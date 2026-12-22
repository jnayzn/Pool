# AQUA — Contrat d'API (v1)

Base : `/api/`. JSON en camelCase. Montants **toujours en millimes entiers** (`…Millimes`), monnaie TND.
Authentification par **session Django** (cookie `sessionid`) + **CSRF** (`csrftoken` lu par le client et renvoyé
dans l'en-tête `X-CSRFToken` pour toute requête non-GET). Le frontend et l'API sont servis sous la même origine
(proxy Vite en développement, Nginx en conteneur).

Erreurs : `{"code": "SNAKE_CASE", "message": "Texte en français", "details": {...}}` avec un statut HTTP adapté.

## Public

| Méthode | Route | Description |
|---|---|---|
| GET | `/api/config` | `{demoMode, environment, aiSimulated, onlinePaymentSimulated, currency:"TND"}` |
| GET | `/api/auth/csrf` | Dépose le cookie `csrftoken` |
| GET | `/api/categories` | `[{id, slug, name, sort, productCount, image}]` (`image` : photo de l'article le plus récent) |
| GET | `/api/brands` | `[{id, slug, name}]` |
| GET | `/api/products` | Catalogue filtré (voir ci-dessous) |
| GET | `/api/products/{slug}` | Fiche produit (produits `active` uniquement ; un admin voit aussi les brouillons) |
| GET | `/api/tryon/catalog` | Équipements prêts pour la cabine (version 3D publiée) |
| POST | `/api/tryon/events` | `{sessionId, variantId, kind:"view"\|"select"}` → 204 (mesure d'essayage) |
| GET | `/api/models/versions/{id}/file` | Fichier GLB : publié = public ; brouillon = admin uniquement |
| GET | `/api/governorates` | `[{code, name, shippingFeeMillimes: int\|null, leadTimeDays}]` |
| POST | `/api/cart/quote` | Relecture serveur du panier |
| POST | `/api/orders` | Commande invité ou client, paiement à la livraison |
| GET | `/api/orders/track/{number}?token=…` | Suivi protégé par jeton imprévisible |

### `GET /api/products`
Paramètres : `q`, `category` (slug), `brand` (slug, multiple séparés par virgule), `minPrice`, `maxPrice`
(millimes), `size`, `color` (nom), `inStock=1`, `tryon=1`, `sort` (`pertinence|prix_asc|prix_desc|nouveautes`),
`page` (taille 24).

Réponse :
```json
{"count": 12, "page": 1, "pageSize": 24,
 "results": [{"id","slug","name","shortDescription","category":{"slug","name"},"brand":{"slug","name"},
   "priceFromMillimes":89000,"compareAtMillimes":null,"colors":[{"name","hex"}],"image":"/images/produits/x.webp","imageHover":"/images/produits/x-porte.webp",
   "tryOnReady":true,"tryOnSlot":"goggles","inStock":true}],
 "facets": {"brands":[{"slug","name","count"}],"colors":[{"name","hex","count"}],"sizes":["S","M"],
   "price":{"min":15000,"max":189000}}}
```

### `GET /api/products/{slug}`
```json
{"id","slug","name","shortDescription","description","material","dimensions","care","sizeGuide","status",
 "category":{...},"brand":{...},"tryOnSlot":"goggles"|"cap"|null,"tryOnReady":true,"tags":[],
 "variants":[{"id","sku","colorName","colorHex","size","priceMillimes","compareAtMillimes","available","modelId"}],
 "images":[{"id","url","alt","variantId","sort"}]}
```
`available` = stock physique − réservé (jamais négatif). Variantes archivées exclues.

### `GET /api/tryon/catalog`
```json
{"swimmerId":"nageur-reference",
 "goggles":[TryOnItem], "caps":[TryOnItem],
 "compatibility":[{"gogglesModelId","capModelId","status":"validated"|"disabled","note"}]}
```
`TryOnItem` :
```json
{"productId","productSlug","productName","slot":"goggles","modelId","modelName",
 "version":{"id","version":3,"kind":"procedural"|"glb","fileUrl":null|"/api/models/versions/ID/file","settings":FittingSettings},
 "proceduralKey":"goggles:aero"|null,"placeholder":true,
 "variants":[{"image","imageHover","id","sku","colorName","colorHex","priceMillimes","compareAtMillimes","available"}],
 "thumbnail":"/images/produits/….webp"}
```
`FittingSettings` (mètres, degrés) :
```json
{"swimmerId":"nageur-reference","anchor":"eyes"|"skull"|"nose"|"ears",
 "position":[0,0,0],"rotationDeg":[0,0,0],"scale":1,
 "materials":{"frame":{"color":"#00B8C4","roughness":0.35,"metalness":0,"opacity":1,"envMapIntensity":1}},
 "tintSlot":"frame"|null}
```

### `POST /api/cart/quote`
Entrée : `{"items":[{"variantId","quantity","expectedUnitPriceMillimes"}],"governorateCode":"TUN"|null,"promoCode":null}`
Sortie :
```json
{"lines":[{"variantId","sku","productName","variantLabel","unitPriceMillimes","quantity","lineTotalMillimes",
   "available","priceChanged":false,"previousUnitPriceMillimes":null,"problem":null|"STOCK_INSUFFICIENT"|"UNAVAILABLE"}],
 "subtotalMillimes":124000,"discountMillimes":0,"shippingMillimes":8000|null,"totalMillimes":132000|null,
 "shippingAvailable":true,"promo":null|{"code","label"},
 "errors":[{"code":"SHIPPING_UNAVAILABLE","message":"Aucun tarif de livraison n'est configuré pour …"}]}
```
Les quantités identiques d'une même variante sont fusionnées. Quantité 1–10 par ligne.

### `POST /api/orders`
Entrée :
```json
{"idempotencyKey":"uuid-v4 généré par le client à l'ouverture du formulaire",
 "items":[{"variantId","quantity","expectedUnitPriceMillimes"}],
 "customer":{"fullName","phone":"+216 XX XXX XXX ou 8 chiffres","email":null,"governorateCode","city","postalCode":"4 chiffres","address"},
 "promoCode":null,"paymentMethod":"cod","expectedTotalMillimes":132000}
```
- 201 `{"order": OrderPublic}` ; même `idempotencyKey` (et même contenu) → **200 avec la même commande** ;
  même clé, contenu différent → 409 `IDEMPOTENCY_CONFLICT`.
- 409 `PRICE_CHANGED` / `STOCK_INSUFFICIENT` / `TOTAL_CHANGED` avec `details.quote` (réponse de quote) : le client
  explique la différence et redemande validation.
- 422 `SHIPPING_UNAVAILABLE` si le gouvernorat n'a pas de tarif.
- Enregistrement commande + lignes + prix figés + réservation de stock dans **une transaction**
  (`SELECT … FOR UPDATE` sur les variantes, triées par id). Si l'utilisateur est connecté, `userId` est renseigné.

`OrderPublic` :
```json
{"number":"AQ-2026-000001","trackingToken":"…","status":"recue","statusLabel":"Reçue","paymentMethod":"cod",
 "paymentStatus":"en_attente","customer":{...},"governorateName":"Tunis",
 "items":[{"sku","productName","variantLabel","unitPriceMillimes","quantity","lineTotalMillimes"}],
 "subtotalMillimes","discountMillimes","shippingMillimes","totalMillimes",
 "history":[{"from","to","at","reason"}],"createdAt"}
```
Statuts : `recue → confirmee → en_preparation → expediee → livree` ; `annulee` (avant expédition, libère la
réservation **une seule fois**) ; `retournee` (après livraison ; remise en stock seulement après contrôle).
Livraison (statut) et encaissement (`paymentStatus`) sont distincts.

## Compte client (session)

| Méthode | Route |
|---|---|
| POST | `/api/auth/register` `{email,password,fullName,phone}` |
| POST | `/api/auth/login` `{email,password}` (limité : 5 échecs / 15 min / IP+email) |
| POST | `/api/auth/logout` |
| GET | `/api/auth/me` → `{id,email,fullName,phone,role}` ou 401 |
| GET/POST | `/api/account/addresses` ; PATCH/DELETE `/api/account/addresses/{id}` |
| GET/POST | `/api/account/favorites` `{productId}` ; DELETE `/api/account/favorites/{productId}` |
| GET | `/api/account/orders` ; GET `/api/account/orders/{number}` (uniquement les siennes) |
| GET/POST | `/api/account/configurations` `{name,gogglesVariantId,capVariantId}` ; DELETE `/{id}` — GET renvoie la disponibilité actuelle de chaque variante |

## Administration (`role = admin`, vérifié côté serveur)

| Méthode | Route |
|---|---|
| GET | `/api/admin/stats?from=YYYY-MM-DD&to=YYYY-MM-DD` → commandes en attente, ventes encaissées, alertes stock, références essayées, sessions avec essayage / suivies d'une commande (tests internes exclus) |
| CRUD | `/api/admin/categories`, `/api/admin/brands`, `/api/admin/promotions` |
| CRUD | `/api/admin/products` (+ `status` draft/active/archived, `tryOnReady`) |
| CRUD | `/api/admin/products/{id}/variants` ; POST `/api/admin/variants/{id}/archive` |
| POST | `/api/admin/variants/{id}/stock` `{delta, reason}` (mouvement `adjust`) |
| POST | `/api/admin/products/{id}/images` (multipart, PNG/JPEG/WebP ≤ 15 Mo, signature vérifiée ; redressée, réduite à 1600 px, convertie en WebP sans métadonnées, ajoutée en dernier) |
| PATCH/DELETE | `/api/admin/products/{id}/images/{imageId}` (PATCH : `alt`, `variantId`, `position` ; 0 = photo principale ; renvoie la liste ordonnée) |
| GET | `/api/admin/orders?status=&q=` ; GET `/api/admin/orders/{id}` |
| POST | `/api/admin/orders/{id}/status` `{to, reason}` ; `/api/admin/orders/{id}/payment` `{status}` ; `/api/admin/orders/{id}/return-inspection` `{restock, reason}` |
| GET | `/api/admin/customers` |
| GET/PATCH | `/api/admin/governorates/{code}` `{shippingFeeMillimes, leadTimeDays}` |
| GET/POST | `/api/admin/models` `{name, slot}` |
| GET | `/api/admin/models/{id}` (avec versions) |
| POST | `/api/admin/models/{id}/versions` multipart `file` (GLB) + `license` + `notes` → rapport de contrôle ou 400 |
| POST | `/api/admin/models/{id}/versions/duplicate` `{fromVersionId}` → nouveau brouillon avec les mêmes réglages |
| PATCH | `/api/admin/model-versions/{id}` `{settings, notes}` (brouillon uniquement) |
| POST | `/api/admin/model-versions/{id}/publish` ; `/api/admin/model-versions/{id}/restore` (republie une ancienne version **avec ses réglages**) |
| GET/PUT | `/api/admin/compatibility` |
| GET/POST | `/api/admin/ai/jobs` ; POST `/api/admin/ai/jobs/{id}/start` ; GET `/api/admin/ai/jobs/{id}` ; POST `/{id}/validate` |
| GET | `/api/admin/audit` |

## Écarts backend

Précisions et ajouts apportés par l'implémentation Django (`backend/`). Rien de ce qui précède n'est retiré.

**Général**
- CSRF exigé pour **toute** requête non-GET, y compris anonyme (connexion, inscription, devis, commande, événements
  d'essayage) : appeler `GET /api/auth/csrf` avant le premier POST. Échec → 403 `CSRF_FAILED`.
- Codes d'erreur génériques : 400 `VALIDATION_ERROR` (`details.fields` = erreurs par champ), 401 `NOT_AUTHENTICATED`,
  403 `FORBIDDEN`, 404 `NOT_FOUND`, 409 `INVALID_TRANSITION`, 429 `LOGIN_RATE_LIMITED`.
- Ajouté : `GET /api/health` → `{"status":"ok"}` (sonde conteneur).
- Listes paginées d'administration (`/api/admin/orders`, `/api/admin/customers`, `/api/admin/audit`) :
  `{count, page, pageSize:50, pageCount, results}`. `GET /api/products` renvoie aussi `pageCount`.

**Catalogue**
- `GET /api/products` : facettes calculées après les filtres `q` et `category` mais **avant** marque / couleur / taille /
  prix / stock / essayage (les options restent visibles quand on en coche une). `tryOnReady` vaut vrai seulement si
  le produit est marqué prêt, a un emplacement et au moins une variante active liée à un modèle 3D publié.
- Fiche produit : `category`/`brand` contiennent aussi `id` ; `variants[].size` vaut `null` sans taille.
- `POST /api/tryon/events` : `sessionId` = `[A-Za-z0-9_-]{8,64}` ; variante inconnue/archivée → 400.
- `GET /api/models/versions/{id}/file` : toute version non publiée (brouillon **ou archivée**) répond **404** (et non 403)
  aux non-administrateurs, pour ne pas révéler son existence. `Content-Type: model/gltf-binary`.

**Panier / commande**
- Devis : sans `governorateCode`, `shippingMillimes` et `totalMillimes` valent `null` et `shippingAvailable` reste `true`.
  `errors[].code` possibles : `SHIPPING_UNAVAILABLE`, `GOVERNORATE_UNKNOWN`, `PROMO_INVALID`, `PROMO_MIN_SUBTOTAL`.
  Une ligne `UNAVAILABLE` (variante inconnue, archivée ou produit non publié) compte 0 dans le sous-total.
  Quantité fusionnée > 10 → 400.
- `POST /api/orders` :
  - **ajout** `tryonSessionId` (optionnel, même format que `sessionId`) : relie la commande à une session d'essayage
    pour l'indicateur « sessions avec essayage suivies d'une commande » ;
  - `idempotencyKey` : `[A-Za-z0-9-]{16,64}` ; `expectedTotalMillimes` et `items[].expectedUnitPriceMillimes` obligatoires ;
  - `paymentMethod` : `cod` ; `online_simulated` accepté **uniquement en mode démo** (aucun débit, `paymentStatus`
    passe à `encaisse` avec une référence `SIMULATION-…`), sinon 422 `PAYMENT_METHOD_UNAVAILABLE` ;
  - ordre des contrôles : format (400) → clé d'idempotence déjà vue (200 / 409 `IDEMPOTENCY_CONFLICT`) → gouvernorat
    inconnu (400) / sans tarif (422) → sous verrou : `STOCK_INSUFFICIENT`, `PRICE_CHANGED`, code promo invalide
    (422 `PROMO_INVALID` / `PROMO_MIN_SUBTOTAL`, avec `details.quote`), `TOTAL_CHANGED` ;
  - le téléphone est normalisé en `+216 XX XXX XXX` ; `OrderPublic` contient aussi `promoCode`.
- En mode démo les commandes sont marquées `is_test` (champ `isTest` côté admin).

**Compte**
- `POST /api/auth/register` connecte immédiatement et renvoie l'utilisateur (201). Le rôle est toujours `customer`.
  E-mail déjà pris → 409 `EMAIL_TAKEN` ; mot de passe trop faible → 400.
- `POST /api/auth/login` : identifiants faux → 400 `INVALID_CREDENTIALS` ; `POST /api/auth/logout` → 204.
- `GET /api/account/favorites` → `[{productId, slug, name, available, priceFromMillimes, image, addedAt}]`.
- `GET /api/account/configurations` → `[{id, name, goggles, cap, createdAt}]` où `goggles`/`cap` =
  `{variantId, sku, productName, productSlug, colorName, colorHex, priceMillimes, available, active}` ou `null`.

**Administration**
- Routes ajoutées : `GET/PATCH/DELETE /api/admin/products/{id}/variants/{variantId}` (le stock ne se modifie que par
  `/stock` ; `initialStock` accepté à la création ; suppression refusée (409) si la variante a des commandes/mouvements),
  `DELETE /api/admin/products/{id}/images/{imageId}`, `GET/PATCH/DELETE /api/admin/{categories|brands|promotions}/{id}`,
  `GET /api/admin/governorates`, `GET /api/admin/model-versions/{id}`, `GET/PATCH /api/admin/customers/{id}`
  `{role, isActive}` (journalisé ; un admin ne peut pas se rétrograder lui-même → 409).
- `POST /api/admin/variants/{id}/archive` accepte `{"restore": true}` pour désarchiver.
- `DELETE /api/admin/products/{id}` refusé (409 `PRODUCT_HAS_ORDERS`) si le produit a été commandé : l'archiver.
- Statut de commande : `annulee` et `retournee` exigent `reason` (400 `REASON_REQUIRED`). Paiement : `en_attente →
  encaisse|echec`, `echec → en_attente|encaisse`, `encaisse → rembourse`. Les réponses renvoient le détail admin
  (`allowedTransitions`, `allowedPaymentTransitions`, historique avec `actor`, `stockReleasedAt`, `shippedAt`, …).
- `GET /api/admin/stats` → `{from, to, testOrdersExcluded, pendingOrders, ordersInPeriod, ordersByStatus,
  collectedSalesMillimes, collectedOrders, stockAlertThreshold, stockAlerts[{variantId,sku,productName,label,available,
  onHand,reserved}], topTriedVariants[{variantId,sku,productName,sessions,events}], tryOnSessions,
  tryOnSessionsWithOrder, tryOnConversionRate}`. Période par défaut : 30 derniers jours. **Les commandes `is_test`
  (mode démo) sont exclues** ; `includeTests=1` les inclut (démonstration).
- `POST /api/admin/models/{id}/versions` : `license` obligatoire (400 `LICENSE_REQUIRED`) ; succès 201
  `{version, report}` ; refus 400 `GLB_INVALID` avec `details = {ok, errors[], warnings[], stats}`.
- `POST /api/admin/model-versions/{id}/publish` : brouillon uniquement (sinon 409 `NOT_A_DRAFT`) ;
  `/restore` : version archivée uniquement (409 `NOT_RESTORABLE`). PATCH sur une version non brouillon → 409.
- `PUT /api/admin/compatibility` : corps = liste `[{gogglesModelId, capModelId, status, note}]` (upsert) ;
  `GET` renvoie la matrice complète (paire absente = `validated`).
- IA : `POST /api/admin/ai/jobs` en multipart `modelId`, `images` (4 à 8 fichiers), `views` (une valeur par image, même
  ordre, parmi `face|dos|gauche|droite|dessus|dessous|45`, vue `face` obligatoire), `proceduralKey` optionnel.
  Contrôle KO → 400 `AI_IMAGES_INVALID` avec `details.checks` et **rien n'est enregistré** (le statut `uploaded` est
  transitoire). Chaque `GET /api/admin/ai/jobs/{id}` fait avancer la simulation. `validate` exige `succeeded` ; publier
  ensuite la version produite via `/api/admin/model-versions/{id}/publish` fait passer la tâche à `published`.
