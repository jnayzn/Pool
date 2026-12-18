import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { TryOnViewer } from "@/components/tryon/TryOnViewer";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import type { ProductDetail } from "@/lib/apiTypes";
import { formatTnd } from "@/lib/money";
import type { TryOnCatalog } from "@/lib/types";
import { useAuth } from "@/store/auth";
import { useCart } from "@/store/cart";
import type { EquipSpec } from "@/three/runtime/Equipment";
import { itemUrl } from "./CabinPage";

const TABS = [
  ["description", "Description"],
  ["matiere", "Matière et dimensions"],
  ["tailles", "Guide des tailles"],
  ["entretien", "Entretien"],
] as const;

export default function ProductPage() {
  const { slug } = useParams();
  const { data: p, error } = useApi<ProductDetail>(`/api/products/${slug}`);
  const { data: tryon } = useApi<TryOnCatalog>(p?.tryOnReady ? "/api/tryon/catalog" : null);
  const [color, setColor] = useState<string | null>(null);
  const [size, setSize] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [imageIdx, setImageIdx] = useState(0);
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("description");
  const [show3d, setShow3d] = useState(false);
  const add = useCart((s) => s.add);
  const toast = useToast();
  const me = useAuth((s) => s.me);
  const navigate = useNavigate();
  const location = useLocation();

  const colors = useMemo(() => {
    const seen = new Map<string, string>();
    p?.variants.forEach((v) => seen.set(v.colorName, v.colorHex));
    return [...seen.entries()];
  }, [p]);
  useEffect(() => {
    if (p && !color) setColor(p.variants.find((v) => v.available > 0)?.colorName ?? p.variants[0]?.colorName ?? null);
  }, [p, color]);
  const sizes = p?.variants.filter((v) => v.colorName === color && v.size).map((v) => v.size!) ?? [];
  useEffect(() => {
    if (sizes.length && (!size || !sizes.includes(size))) setSize(sizes[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [color, sizes.join()]);
  const variant = p?.variants.find((v) => v.colorName === color && (sizes.length ? v.size === size : true)) ?? null;

  const images = useMemo(() => {
    if (!p) return [];
    const forVariant = p.images.filter((i) => i.variantId === variant?.id);
    const generic = p.images.filter((i) => !i.variantId);
    const list = [...forVariant, ...generic];
    return list.length ? list : [{ id: "x", url: variant ? `/demo/${variant.sku.toLowerCase()}.svg` : "", alt: p.name, variantId: null, sort: 0 }];
  }, [p, variant]);
  useEffect(() => setImageIdx(0), [variant?.id]);

  const tryItem = tryon && p ? [...tryon.goggles, ...tryon.caps].find((i) => i.productId === p.id) : null;
  const spec: EquipSpec | null =
    tryItem && variant
      ? { slot: tryItem.slot, id: variant.id, url: itemUrl(tryItem), settings: tryItem.version.settings, tintHex: variant.colorHex, capKey: null }
      : null;

  if (error) {
    return (
      <div className="container-aqua py-16 text-center">
        <p className="text-xl font-bold text-navy">{error.status === 404 ? "Ce produit n'existe pas ou n'est plus disponible." : error.message}</p>
        <Link to="/boutique" className="btn-primary mt-4">Retour à la boutique</Link>
      </div>
    );
  }
  if (!p) return <div className="container-aqua py-16"><div className="h-96 animate-pulse rounded-3xl bg-ice" /></div>;

  const from = (location.state as { from?: string } | null)?.from;
  const addToCart = () => {
    if (!variant) return;
    add(
      {
        variantId: variant.id,
        sku: variant.sku,
        productSlug: p.slug,
        productName: p.name,
        variantLabel: [variant.colorName, variant.size].filter(Boolean).join(" · "),
        image: images[0]?.url ?? null,
        unitPriceMillimes: variant.priceMillimes,
      },
      qty,
    );
    toast.show(`${p.name} ajouté au panier.`, { href: "/panier", action: "Voir le panier" });
  };
  const favorite = async () => {
    if (!me) return navigate(`/connexion?suite=/produit/${p.slug}`);
    try {
      await api("/api/account/favorites", { method: "POST", json: { productId: p.id } });
      toast.show("Ajouté à vos favoris.", { href: "/compte/favoris", action: "Voir" });
    } catch (e) {
      toast.show((e as Error).message, { tone: "error" });
    }
  };
  const cabinParam = p.tryOnSlot === "goggles" ? "lunettes" : "bonnet";

  return (
    <div className="container-aqua py-6">
      <nav className="text-sm text-muted" aria-label="Fil d'Ariane">
        <Link to={from ?? "/boutique"} className="hover:underline">← {from ? "Retour aux résultats" : "Boutique"}</Link> /{" "}
        <Link to={`/boutique/${p.category.slug}`} className="hover:underline">{p.category.name}</Link>
      </nav>
      <div className="mt-4 grid gap-8 lg:grid-cols-2">
        <div>
          <div className="relative aspect-square overflow-hidden rounded-3xl bg-ice">
            {show3d && spec ? (
              <TryOnViewer
                className="h-full w-full"
                compact
                goggles={spec.slot === "goggles" ? spec : null}
                cap={spec.slot === "cap" ? spec : null}
                placeholder={Boolean(tryItem?.placeholder)}
                fallback={<img src={images[0]?.url} alt={images[0]?.alt} className="h-full w-full object-contain" />}
              />
            ) : (
              <img src={images[imageIdx]?.url} alt={images[imageIdx]?.alt || p.name} className="h-full w-full object-contain p-6" />
            )}
          </div>
          <div className="mt-3 flex gap-2 overflow-x-auto">
            {images.map((im, i) => (
              <button key={im.id + i} onClick={() => { setShow3d(false); setImageIdx(i); }} aria-label={`Photo ${i + 1}`} className={`h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 bg-ice ${!show3d && i === imageIdx ? "border-turquoise" : "border-transparent"}`}>
                <img src={im.url} alt="" className="h-full w-full object-contain" />
              </button>
            ))}
            {spec && (
              <button onClick={() => setShow3d(true)} className={`grid h-16 w-16 shrink-0 place-items-center rounded-xl border-2 bg-navy text-xs font-bold text-white ${show3d ? "border-turquoise" : "border-transparent"}`} data-testid="show-3d">
                <Icon name="cube" />3D
              </button>
            )}
          </div>
        </div>

        <div>
          <p className="text-sm font-bold uppercase tracking-wider text-muted">{p.brand.name}</p>
          <h1 className="text-3xl font-extrabold text-navy">{p.name}</h1>
          <p className="mt-2 text-muted">{p.shortDescription}</p>
          <p className="mt-4 text-3xl font-extrabold text-navy" data-testid="product-price">
            {variant ? formatTnd(variant.priceMillimes) : "—"}
            {variant?.compareAtMillimes && <s className="ml-2 text-lg font-normal text-muted">{formatTnd(variant.compareAtMillimes)}</s>}
          </p>

          <fieldset className="mt-5">
            <legend className="text-sm font-bold text-navy">Couleur : <span className="font-semibold">{color}</span></legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {colors.map(([name, hex]) => (
                <button key={name} type="button" aria-pressed={name === color} onClick={() => setColor(name)} className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold ${name === color ? "border-navy bg-navy text-white" : "border-navy/15 text-navy"}`}>
                  <span className="h-4 w-4 rounded-full border border-black/10" style={{ background: hex }} />
                  {name}
                </button>
              ))}
            </div>
          </fieldset>
          {sizes.length > 0 && (
            <fieldset className="mt-4">
              <legend className="text-sm font-bold text-navy">Taille</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {sizes.map((s) => (
                  <button key={s} type="button" aria-pressed={s === size} onClick={() => setSize(s)} className={`rounded-xl border px-3 py-1.5 text-sm font-semibold ${s === size ? "border-navy bg-navy text-white" : "border-navy/15 text-navy"}`}>
                    {s}
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          <p className={`mt-4 text-sm font-semibold ${variant && variant.available > 0 ? "text-emerald-700" : "text-red-700"}`} data-testid="availability">
            {variant ? (variant.available > 0 ? (variant.available <= 3 ? `Plus que ${variant.available} en stock` : "En stock") : "Rupture de stock") : "Choisissez une variante"}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <label className="sr-only" htmlFor="qty">Quantité</label>
            <select id="qty" className="input !w-20" value={qty} onChange={(e) => setQty(Number(e.target.value))}>
              {Array.from({ length: Math.max(1, Math.min(10, variant?.available ?? 1)) }, (_, i) => i + 1).map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
            <button className="btn-primary flex-1 !py-3" onClick={addToCart} disabled={!variant || variant.available <= 0} data-testid="add-to-cart">
              <Icon name="cart" /> Ajouter au panier
            </button>
            <button className="btn-ghost !p-3" onClick={favorite} aria-label="Ajouter aux favoris" title="Ajouter aux favoris">
              <Icon name="heart" />
            </button>
          </div>
          {p.tryOnReady && variant && (
            <Link to={`/cabine?${cabinParam}=${variant.id}`} className="btn-accent mt-3 w-full !py-3" data-testid="open-cabin">
              <Icon name="cube" /> Essayer en cabine 3D
            </Link>
          )}

          <div className="mt-8">
            <div role="tablist" className="flex flex-wrap gap-1 border-b border-navy/10">
              {TABS.map(([k, l]) => (
                <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`-mb-px border-b-2 px-3 py-2 text-sm font-bold ${tab === k ? "border-turquoise text-navy" : "border-transparent text-muted"}`}>
                  {l}
                </button>
              ))}
            </div>
            <div role="tabpanel" className="whitespace-pre-line py-4 text-ink/90">
              {tab === "description" && p.description}
              {tab === "matiere" && (
                <dl className="grid grid-cols-[120px_1fr] gap-y-2">
                  <dt className="font-semibold text-navy">Matière</dt><dd>{p.material}</dd>
                  <dt className="font-semibold text-navy">Dimensions</dt><dd>{p.dimensions}</dd>
                  <dt className="font-semibold text-navy">Référence</dt><dd>{variant?.sku}</dd>
                </dl>
              )}
              {tab === "tailles" && p.sizeGuide}
              {tab === "entretien" && p.care}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
