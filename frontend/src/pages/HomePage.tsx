import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import gsap from "gsap";
import { Icon } from "@/components/ui/Icon";
import { ProductCard } from "@/components/ProductCard";
import { detectWebGL, isLowPowerDevice } from "@/components/tryon/TryOnViewer";
import { useApi } from "@/hooks/useApi";
import type { ProductList } from "@/lib/apiTypes";

const FloatingProduct = lazy(() => import("@/three/runtime/FloatingProduct"));

const ESSENTIALS = [
  { slug: "lunettes", label: "Lunettes", img: "/demo/lunettes-aero-pro.svg" },
  { slug: "bonnets", label: "Bonnets", img: "/demo/aq-cap-hydr-noi.svg" },
  { slug: "palmes", label: "Palmes", img: "/demo/palmes.svg" },
  { slug: "maillots", label: "Maillots", img: "/demo/maillot-une-piece.svg" },
];

export default function HomePage() {
  const hero = useRef<HTMLDivElement>(null);
  const [show3d, setShow3d] = useState(false);
  const { data } = useApi<ProductList>("/api/products?tryon=1");

  // Image légère d'abord ; le produit 3D animé ensuite, si l'appareil le permet.
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || !detectWebGL() || isLowPowerDevice()) return;
    const id = window.setTimeout(() => setShow3d(true), 600);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    if (!hero.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = gsap.context(() => {
      gsap.from("[data-hero-in]", { y: 24, opacity: 0, duration: 0.8, stagger: 0.12, ease: "power3.out" });
    }, hero);
    return () => ctx.revert();
  }, []);

  return (
    <>
      <section ref={hero} className="water-surface relative overflow-hidden text-white">
        <div className="water-caustics pointer-events-none absolute inset-0" aria-hidden />
        <div className="container-aqua relative grid min-h-[440px] items-center gap-6 py-10 md:grid-cols-2 md:py-16">
          <div className="relative z-10">
            <h1 data-hero-in className="text-4xl font-extrabold leading-[1.05] tracking-tight drop-shadow sm:text-5xl lg:text-6xl">
              Plongez dans
              <br />
              votre élément.
            </h1>
            <p data-hero-in className="mt-3 text-lg font-medium text-white/95 drop-shadow">L'équipement qui suit votre passion.</p>
            <div data-hero-in className="mt-6 flex flex-wrap gap-3">
              <Link to="/boutique" className="btn-primary !px-6 !py-3">Découvrir la collection</Link>
              <Link to="/cabine" className="btn bg-white !px-6 !py-3 text-navy hover:bg-ice" data-testid="hero-cabin">
                <Icon name="cube" /> Essayer en cabine 3D
              </Link>
            </div>
          </div>
          <div className="relative h-56 sm:h-72 md:h-[360px]">
            {!show3d && <img src="/demo/lunettes-aero-pro.svg" alt="" className="h-full w-full rounded-3xl object-contain opacity-90" aria-hidden />}
            {show3d && (
              <Suspense fallback={null}>
                <FloatingProduct />
              </Suspense>
            )}
          </div>
        </div>
      </section>

      <section className="container-aqua py-10">
        <h2 className="text-2xl font-extrabold text-navy">Les essentiels du bassin</h2>
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          {ESSENTIALS.map((e) => (
            <Link key={e.slug} to={`/boutique/${e.slug}`} className="card group overflow-hidden">
              <div className="aspect-[4/3] bg-ice">
                <img src={e.img} alt="" className="h-full w-full object-contain p-3 transition group-hover:scale-105" />
              </div>
              <div className="flex items-center justify-between px-3 py-2.5 font-bold text-navy">
                {e.label}
                <Icon name="chevron" className="h-4 w-4" />
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="container-aqua">
        <div className="grid items-center gap-6 overflow-hidden rounded-3xl bg-navy p-6 text-white md:grid-cols-2 md:p-10">
          <div>
            <p className="text-sm font-bold uppercase tracking-widest text-turquoise">Cabine d'essayage 3D</p>
            <h2 className="mt-2 text-3xl font-extrabold">Composez votre duo lunettes + bonnet</h2>
            <p className="mt-3 text-white/80">
              Trois modèles de lunettes, trois bonnets, toutes les couleurs : examinez l'ensemble à 360° sur un nageur, de face, de profil
              et de dos, puis ajoutez les deux articles au panier en un geste.
            </p>
            <Link to="/cabine" className="btn-accent mt-5">Ouvrir la cabine</Link>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {["aq-gog-aero-tur", "lg-gog-visi-noi", "aq-gog-race-ora", "aq-cap-hydr-mar", "aq-cap-dome-bla", "cr-cap-lycr-tur"].map((s) => (
              <img key={s} src={`/demo/${s}.svg`} alt="" className="rounded-xl bg-white/95 p-1" />
            ))}
          </div>
        </div>
      </section>

      {data && data.results.length > 0 && (
        <section className="container-aqua py-10">
          <div className="flex items-end justify-between">
            <h2 className="text-2xl font-extrabold text-navy">À essayer en 3D</h2>
            <Link to="/boutique?tryon=1" className="font-semibold text-turquoise-600 hover:underline">Tout voir</Link>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            {data.results.slice(0, 6).map((p) => (
              <ProductCard key={p.id} p={p} />
            ))}
          </div>
        </section>
      )}

      <section className="container-aqua grid gap-3 py-6 sm:grid-cols-3">
        {[
          ["truck", "Livraison dans les 24 gouvernorats", "Frais affichés avant confirmation."],
          ["shield", "Paiement à la livraison", "Vous réglez à la réception du colis."],
          ["cube", "Essayage virtuel", "Visualisez avant d'acheter."],
        ].map(([icon, t, d]) => (
          <div key={t} className="flex items-start gap-3 rounded-2xl bg-ice p-4">
            <Icon name={icon} className="h-6 w-6 shrink-0 text-turquoise-600" />
            <div>
              <p className="font-bold text-navy">{t}</p>
              <p className="text-sm text-muted">{d}</p>
            </div>
          </div>
        ))}
      </section>
    </>
  );
}
