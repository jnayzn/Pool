import { useEffect, useState } from "react";
import { Link } from "react-router";
import { LivingWater } from "@/components/LivingWater";
import { ProductCard } from "@/components/ProductCard";
import { detectWebGL, isLowPowerDevice } from "@/components/tryon/TryOnViewer";
import { Icon } from "@/components/ui/Icon";
import { useApi } from "@/hooks/useApi";
import type { ProductList } from "@/lib/apiTypes";
import { formatTnd } from "@/lib/money";
import type { TryOnCatalog } from "@/lib/types";
import { usePageTitle } from "@/hooks/usePageTitle";

const ESSENTIALS = [
  { slug: "lunettes", label: "Lunettes", img: "/images/produits/aq-gog-aero-tur.webp" },
  { slug: "bonnets", label: "Bonnets", img: "/images/produits/aq-cap-hydr-noi.webp" },
  { slug: "palmes", label: "Palmes", img: "/images/produits/palmes-courtes-training.webp" },
  { slug: "maillots", label: "Maillots", img: "/images/produits/maillot-femme-une-piece.webp" },
];

/** Duos photographiés : les prix et la disponibilité viennent du catalogue. */
const DUOS = [
  { goggles: "AQ-GOG-AERO-TUR", cap: "AQ-CAP-HYDR-MAR" },
  { goggles: "AQ-GOG-RACE-ORA", cap: "AQ-CAP-DOME-NOI" },
  { goggles: "LG-GOG-VISI-NOI", cap: "CR-CAP-LYCR-MAR" },
];

const SERVICES = [
  { icon: "truck", title: "Livraison à domicile en Tunisie", text: "Les frais de votre gouvernorat s'affichent avant de confirmer." },
  { icon: "cash", title: "Paiement à la livraison", text: "Vous réglez en espèces quand le colis arrive." },
  { icon: "rotate", title: "Essayage à 360°", text: "Lunettes et bonnet se voient ensemble, sous tous les angles." },
];

/** Vrai quand l'appareil peut animer l'eau : la photo s'affiche d'abord, le mouvement vient ensuite. */
function useWaterMotion() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || isLowPowerDevice() || !detectWebGL()) return;
    const id = window.setTimeout(() => setOn(true), 500);
    return () => window.clearTimeout(id);
  }, []);
  return on;
}

export default function HomePage() {
  usePageTitle("");
  const { data } = useApi<ProductList>("/api/products");
  const motion = useWaterMotion();

  return (
    <>
      <section className="relative isolate overflow-hidden bg-[#0b93a5]">
        <picture>
          <source media="(min-width: 768px)" srcSet="/images/accueil/accueil.webp" />
          <img src="/images/accueil/accueil-mobile.webp" alt="Lunettes AQUA turquoise flottant à la surface d'une piscine" fetchPriority="high" className="absolute inset-0 h-full w-full object-cover object-[50%_60%]" />
        </picture>
        {motion && window.innerWidth >= 768 && <LivingWater src="/images/accueil/accueil.webp" focus={[0.5, 0.6]} still={[0.735, 0.62, 0.27, 0.27]} />}
        <div className="absolute inset-0 bg-gradient-to-b from-[#034a5f]/75 via-transparent to-[#034a5f]/35 md:bg-gradient-to-r md:from-[#034a5f]/75 md:from-10% md:via-[#034a5f]/50 md:via-45% md:to-transparent md:to-70%" aria-hidden />
        <div className="container-aqua relative flex min-h-[690px] flex-col items-center justify-between py-10 text-center text-white md:min-h-[min(74vh,720px)] md:items-start md:justify-center md:gap-8 md:text-left">
          <div>
            <h1 className="text-[clamp(2.6rem,1.6rem+4.4vw,5.25rem)] font-extrabold leading-[0.98] tracking-[-0.035em]">
              Plongez dans
              <br />
              votre élément.
            </h1>
            <p className="mt-4 text-lg font-semibold md:mt-6 md:text-xl">L'équipement qui suit votre passion.</p>
          </div>
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <Link to="/boutique" className="btn-water bg-navy text-white hover:bg-navy-700">Découvrir la collection</Link>
            <Link to="/cabine" className="btn-water bg-white text-navy hover:bg-ice" data-testid="hero-cabin">
              <Icon name="cube" /> Essayer en 3D
            </Link>
          </div>
        </div>
      </section>

      <section className="container-aqua pt-14 lg:pt-20">
        <h2 className="title-2">Les essentiels du bassin</h2>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
          {ESSENTIALS.map((e) => (
            <Link key={e.slug} to={`/boutique/${e.slug}`} className="group relative block overflow-hidden rounded-[18px] bg-photo">
              <img src={e.img} alt="" loading="lazy" className="aspect-[4/5] h-full w-full object-cover object-[50%_30%] transition-transform duration-500 group-hover:scale-[1.04]" />
              <span className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-photo via-photo/70 to-transparent p-3.5 pt-10 text-base font-bold text-navy sm:p-5 sm:text-xl">
                {e.label}
                <span className="grid h-9 w-9 place-items-center rounded-full bg-white transition-colors group-hover:bg-navy group-hover:text-white sm:h-10 sm:w-10">
                  <Icon name="chevron" className="h-4 w-4" />
                </span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <Duos />

      {data && data.results.length > 0 && (
        <section className="container-aqua pt-16 lg:pt-24">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="title-2">Dans la boutique</h2>
            <Link to="/boutique" className="link shrink-0">Tout voir</Link>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 md:grid-cols-3 lg:grid-cols-4">
            {data.results.slice(0, 8).map((p) => (
              <ProductCard key={p.id} p={p} />
            ))}
          </div>
        </section>
      )}

      <section className="container-aqua pt-16 lg:pt-24" aria-label="Services">
        <div className="grid gap-8 border-t border-line pt-10 md:grid-cols-3">
          {SERVICES.map((s) => (
            <div key={s.title} className="flex gap-4">
              <Icon name={s.icon} className="h-7 w-7 shrink-0 text-turquoise-600" />
              <div>
                <h3 className="title-3">{s.title}</h3>
                <p className="mt-1 max-w-[34ch] text-muted">{s.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

/** Trois ensembles portés : on choisit, la photo change, et la cabine s'ouvre sur le même ensemble. */
function Duos() {
  const { data } = useApi<TryOnCatalog>("/api/tryon/catalog");
  const [index, setIndex] = useState(0);
  if (!data) return null;
  const find = (items: TryOnCatalog["goggles"], sku: string) => {
    for (const item of items) {
      const variant = item.variants.find((v) => v.sku === sku);
      if (variant) return { item, variant };
    }
    return null;
  };
  const duos = DUOS.flatMap((d) => {
    const g = find(data.goggles, d.goggles);
    const c = find(data.caps, d.cap);
    return g && c ? [{ g, c, photo: `/images/produits/${d.goggles.toLowerCase()}-porte.webp`, total: g.variant.priceMillimes + c.variant.priceMillimes }] : [];
  });
  if (duos.length === 0) return null;
  const current = duos[Math.min(index, duos.length - 1)];

  return (
    <section className="container-aqua pt-16 lg:pt-24" aria-labelledby="duos">
      <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-[1.15fr_1fr] lg:gap-16">
        <div className="relative aspect-square overflow-hidden rounded-[18px] bg-photo">
          {duos.map((d) => (
            <img
              key={d.photo}
              src={d.photo}
              alt={d === current ? `Nageur portant les lunettes ${d.g.item.productName} et le bonnet ${d.c.item.productName}` : ""}
              loading="lazy"
              className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${d === current ? "opacity-100" : "opacity-0"}`}
            />
          ))}
        </div>
        <div>
          <h2 id="duos" className="title-1">Voyez l'ensemble porté avant de commander</h2>
          <p className="mt-4 max-w-[52ch] text-lg leading-relaxed text-muted">
            Choisissez des lunettes et un bonnet, tournez autour du nageur, changez les couleurs. Votre sélection part au panier en une fois.
          </p>
          <div className="mt-7 divide-y divide-line border-y border-line" role="radiogroup" aria-label="Ensembles photographiés">
            {duos.map((d, i) => {
              const on = d === current;
              return (
                <button key={d.photo} type="button" role="radio" aria-checked={on} onClick={() => setIndex(i)} className="flex w-full items-center gap-4 py-3.5 text-left">
                  <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 ${on ? "border-navy bg-navy text-white" : "border-[#b9cad6]"}`}>
                    {on && <Icon name="check" className="h-3.5 w-3.5" />}
                  </span>
                  <span className="flex shrink-0 gap-1.5">
                    {[d.g, d.c].map((x) => (
                      <img key={x.variant.sku} src={x.variant.image ?? ""} alt="" loading="lazy" className="h-14 w-14 rounded-[10px] object-cover" />
                    ))}
                  </span>
                  <span className="min-w-0 flex-1 font-bold leading-snug text-navy">
                    {d.g.item.productName}
                    <span className="block font-normal text-muted">avec bonnet {d.c.item.productName}</span>
                  </span>
                  <span className="font-bold text-navy">{formatTnd(d.total)}</span>
                </button>
              );
            })}
          </div>
          <Link to={`/cabine?lunettes=${current.g.variant.id}&bonnet=${current.c.variant.id}`} className="btn-primary mt-7 w-full sm:w-auto">
            <Icon name="cube" /> Essayer cet ensemble en 3D
          </Link>
        </div>
      </div>
    </section>
  );
}
