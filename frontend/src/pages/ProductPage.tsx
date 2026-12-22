import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { TryOnViewer } from "@/components/tryon/TryOnViewer";
import { usePageTitle } from "@/hooks/usePageTitle";
import { ProductCard } from "@/components/ProductCard";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import type { ProductDetail, ProductList } from "@/lib/apiTypes";
import { formatTnd } from "@/lib/money";
import { NO_PHOTO } from "@/lib/tryon";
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
  usePageTitle(p?.name);
  const { data: tryon } = useApi<TryOnCatalog>(p?.tryOnReady ? "/api/tryon/catalog" : null);
  const { data: related } = useApi<ProductList>(p ? (p.tryOnReady ? "/api/products?tryon=1" : "/api/products") : null);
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
  // Changement de produit (articles proposés en bas de page) : on repart de zéro
  useEffect(() => {
    setColor(null);
    setSize(null);
    setQty(1);
    setTab("description");
    setShow3d(false);
  }, [slug]);
  useEffect(() => {
    if (p && color && !p.variants.some((v) => v.colorName === color)) setColor(null);
    else if (p && !color) setColor(p.variants.find((v) => v.available > 0)?.colorName ?? p.variants[0]?.colorName ?? null);
  }, [p, color]);
  const sizes = p?.variants.filter((v) => v.colorName === color && v.size).map((v) => v.size!) ?? [];
  useEffect(() => {
    if (sizes.length && (!size || !sizes.includes(size))) setSize(sizes[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [color, sizes.join()]);
  const variant = p?.variants.find((v) => v.colorName === color && (sizes.length ? v.size === size : true)) ?? null;

  const images = useMemo(() => {
    if (!p) return [];
    // Une photo liée à une couleur vaut pour toutes ses tailles
    const sameColor = p.variants.filter((v) => v.colorName === variant?.colorName).map((v) => v.id);
    const forVariant = p.images.filter((i) => i.variantId && sameColor.includes(i.variantId));
    const generic = p.images.filter((i) => !i.variantId);
    const list = [...forVariant, ...generic];
    return list.length ? list : p.images;
  }, [p, variant]);
  useEffect(() => setImageIdx(0), [variant?.colorName]);

  const tryItem = tryon && p ? [...tryon.goggles, ...tryon.caps].find((i) => i.productId === p.id) : null;
  const spec: EquipSpec | null =
    tryItem && variant
      ? { slot: tryItem.slot, id: variant.id, url: itemUrl(tryItem), settings: tryItem.version.settings, tintHex: variant.colorHex, capKey: null }
      : null;

  if (error) {
    return (
      <div className="container-aqua py-16 text-center">
        <p className="title-2">{error.status === 404 ? "Ce produit n'existe pas ou n'est plus disponible." : error.message}</p>
        <Link to="/boutique" className="btn-primary mt-6">Retour à la boutique</Link>
      </div>
    );
  }
  if (!p) return <div className="container-aqua grid gap-14 py-16 lg:grid-cols-[1.25fr_1fr]"><div className="aspect-square animate-pulse rounded-[18px] bg-photo" /></div>;

  const from = (location.state as { from?: string } | null)?.from;
  const addToCart = () => {
    if (!variant) return;
    add(
      {
        variantId: variant.id,
        sku: variant.sku,
        productSlug: p.slug,
        productName: p.name,
        variantLabel: [variant.colorName, variant.size && `taille ${variant.size}`].filter(Boolean).join(", "),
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

  const photoOf = (name: string) => {
    const ids = p.variants.filter((v) => v.colorName === name).map((v) => v.id);
    return p.images.find((i) => i.variantId && ids.includes(i.variantId))?.url ?? null;
  };
  // Sur une fiche essayable : d'abord l'autre moitié de l'ensemble (un bonnet pour des lunettes, et inversement)
  const others = (related?.results ?? []).filter((r) => r.slug !== p.slug).sort((x, y) => Number(x.tryOnSlot === p.tryOnSlot) - Number(y.tryOnSlot === p.tryOnSlot)).slice(0, 4);
  const inStock = Boolean(variant && variant.available > 0);

  return (
    <div className="container-aqua pb-6 pt-5 lg:pt-8">
      <nav className="flex flex-wrap items-center gap-2 text-[15px] text-muted" aria-label="Fil d'Ariane">
        <Link to={from ?? "/boutique"} className="inline-flex items-center gap-1.5 font-bold text-navy hover:underline">
          <Icon name="chevron" className="h-4 w-4 rotate-180" /> {from ? "Retour aux résultats" : "Boutique"}
        </Link>
        <span aria-hidden>/</span>
        <Link to={`/boutique/${p.category.slug}`} className="hover:underline">{p.category.name}</Link>
      </nav>

      <div className="mt-5 grid grid-cols-1 gap-8 lg:grid-cols-[1.25fr_1fr] lg:gap-14">
        <div className="min-w-0 lg:sticky lg:top-24 lg:self-start">
          <div className="relative aspect-square overflow-hidden rounded-[18px] bg-photo">
            {show3d && spec ? (
              <TryOnViewer
                className="h-full w-full"
                compact
                goggles={spec.slot === "goggles" ? spec : null}
                cap={spec.slot === "cap" ? spec : null}
                fallback={<img src={images[0]?.url ?? NO_PHOTO} alt={images[0]?.alt ?? ""} className="h-full w-full object-cover" />}
              />
            ) : (
              <img src={images[imageIdx]?.url ?? NO_PHOTO} alt={images[imageIdx]?.alt || p.name} className="h-full w-full object-cover" />
            )}
          </div>
          {(images.length > 1 || spec) && (
            <div className="mt-3 flex gap-2.5 overflow-x-auto p-1">
              {images.map((im, i) => (
                <button key={im.id} onClick={() => { setShow3d(false); setImageIdx(i); }} aria-label={`Photo ${i + 1}`} aria-pressed={!show3d && i === imageIdx} className={`h-20 w-20 shrink-0 overflow-hidden rounded-[10px] outline-2 ${!show3d && i === imageIdx ? "outline-navy" : "outline-transparent"}`}>
                  <img src={im.url} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
              {spec && (
                <button onClick={() => setShow3d(true)} aria-pressed={show3d} className={`grid h-20 w-20 shrink-0 place-items-center content-center gap-1 rounded-[10px] bg-navy text-sm font-bold text-white outline-2 outline-offset-2 ${show3d ? "outline-navy" : "outline-transparent"}`} data-testid="show-3d">
                  <Icon name="rotate" className="h-6 w-6" /> 360°
                </button>
              )}
            </div>
          )}
        </div>

        <div className="min-w-0">
          <p className="font-bold text-muted">{p.brand.name}</p>
          <h1 className="title-1 mt-1">{p.name}</h1>
          <p className="mt-3 text-lg leading-relaxed text-muted">{p.shortDescription}</p>
          <p className="mt-5 text-3xl font-extrabold tracking-tight text-navy" data-testid="product-price">
            {variant ? formatTnd(variant.priceMillimes) : "Prix indisponible"}
            {variant?.compareAtMillimes && <s className="ml-3 text-lg font-normal tracking-normal text-muted">{formatTnd(variant.compareAtMillimes)}</s>}
          </p>

          <fieldset className="mt-7">
            <legend className="text-[15px] text-muted">Couleur : <span className="font-bold text-navy">{color}</span></legend>
            <div className="mt-3 flex flex-wrap gap-3">
              {colors.map(([name, hex]) => {
                const on = name === color;
                const photo = photoOf(name);
                return (
                  <button key={name} type="button" aria-pressed={on} aria-label={name} title={name} onClick={() => setColor(name)} className={`h-[72px] w-[72px] overflow-hidden rounded-[10px] outline-2 outline-offset-2 ${on ? "outline-navy" : "outline-transparent hover:outline-line"}`} style={photo ? undefined : { background: hex }}>
                    {photo && <img src={photo} alt="" className="h-full w-full object-cover" />}
                  </button>
                );
              })}
            </div>
          </fieldset>
          {sizes.length > 0 && (
            <fieldset className="mt-6">
              <legend className="text-[15px] text-muted">Taille : <span className="font-bold text-navy">{size}</span></legend>
              <div className="mt-3 flex flex-wrap gap-2">
                {sizes.map((s) => (
                  <button key={s} type="button" aria-pressed={s === size} onClick={() => setSize(s)} className={`min-h-11 min-w-14 rounded-[10px] border px-4 font-bold ${s === size ? "border-navy bg-navy text-white" : "border-[#b9cad6] text-navy hover:border-navy"}`}>
                    {s}
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          <p className={`mt-6 flex items-center gap-2 text-[15px] font-bold ${inStock ? "text-[#0f6b46]" : "text-[#a32222]"}`} data-testid="availability">
            <span className="h-2.5 w-2.5 rounded-full bg-current" aria-hidden />
            {variant ? (inStock ? (variant.available <= 3 ? `Plus que ${variant.available} en stock` : "En stock") : "Rupture de stock") : "Choisissez une variante"}
          </p>

          <div className="mt-4 flex items-stretch gap-3">
            <label className="sr-only" htmlFor="qty">Quantité</label>
            <select id="qty" className="input !w-20" value={qty} onChange={(e) => setQty(Number(e.target.value))}>
              {Array.from({ length: Math.max(1, Math.min(10, variant?.available ?? 1)) }, (_, i) => i + 1).map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
            <button className="btn-primary min-h-[52px] flex-1 !text-base" onClick={addToCart} disabled={!inStock} data-testid="add-to-cart">
              <Icon name="cart" /> Ajouter au panier
            </button>
            <button className="btn-ghost !px-3.5" onClick={favorite} aria-label="Ajouter aux favoris" title="Ajouter aux favoris">
              <Icon name="heart" />
            </button>
          </div>
          {p.tryOnReady && variant && (
            <Link to={`/cabine?${cabinParam}=${variant.id}`} className="btn-accent mt-3 min-h-[52px] w-full !text-base" data-testid="open-cabin">
              <Icon name="cube" /> Essayer en cabine 3D
            </Link>
          )}
          <ul className="mt-6 space-y-2.5 border-t border-line pt-6 text-[15px]">
            <li className="flex items-center gap-3"><Icon name="truck" className="h-5 w-5 text-turquoise-600" /> Livraison à domicile en Tunisie</li>
            <li className="flex items-center gap-3"><Icon name="cash" className="h-5 w-5 text-turquoise-600" /> Paiement à la livraison</li>
          </ul>

          <div className="mt-8">
            <div role="tablist" className="flex gap-6 overflow-x-auto border-b border-line [scrollbar-width:none]">
              {TABS.map(([k, l]) => (
                <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`-mb-px whitespace-nowrap border-b-[3px] py-3 text-[15px] font-bold ${tab === k ? "border-turquoise text-navy" : "border-transparent text-muted hover:text-navy"}`}>
                  {l}
                </button>
              ))}
            </div>
            <div role="tabpanel" className="max-w-[65ch] whitespace-pre-line py-5 leading-relaxed">
              {tab === "description" && p.description}
              {tab === "matiere" && (
                <dl className="grid grid-cols-[110px_1fr] gap-y-3">
                  <dt className="text-muted">Matière</dt><dd>{p.material}</dd>
                  <dt className="text-muted">Dimensions</dt><dd>{p.dimensions}</dd>
                  <dt className="text-muted">Référence</dt><dd>{variant?.sku}</dd>
                </dl>
              )}
              {tab === "tailles" && p.sizeGuide}
              {tab === "entretien" && p.care}
            </div>
          </div>
        </div>
      </div>

      {others.length > 0 && (
        <section className="pt-14 lg:pt-20">
          <h2 className="title-2">{p.tryOnReady ? "Composez l'ensemble" : "À emporter aussi"}</h2>
          <div className="mt-6 grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 lg:grid-cols-4">
            {others.map((r) => (
              <ProductCard key={r.id} p={r} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
