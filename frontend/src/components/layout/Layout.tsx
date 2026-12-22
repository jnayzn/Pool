import { useCallback, useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate, ScrollRestoration } from "react-router";
import { Icon } from "@/components/ui/Icon";
import { Toaster } from "@/components/ui/Toast";
import { cartCount, useCart } from "@/store/cart";
import { useApi } from "@/hooks/useApi";
import type { CategoryDto } from "@/lib/apiTypes";
import { useAuth } from "@/store/auth";
import { Logo } from "./Logo";

/** `category` : l'entrée disparaît du menu quand cette catégorie n'a plus d'article en vente. */
const NAV: { to: string; label: string; end?: boolean; category?: string }[] = [
  { to: "/boutique", label: "Boutique", end: true },
  { to: "/boutique/maillots", label: "Natation", category: "maillots" },
  { to: "/boutique/accessoires", label: "Accessoires", category: "accessoires" },
  { to: "/cabine", label: "Cabine 3D" },
];

export function DemoBanner() {
  const demo = useAuth((s) => s.config?.demoMode);
  // La cabine occupe tout l'écran sous l'en-tête : elle a besoin de la hauteur du bandeau.
  const measure = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const root = document.documentElement;
    const ro = new ResizeObserver(() => root.style.setProperty("--bandeau", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty("--bandeau");
    };
  }, []);
  if (!demo) return null;
  return (
    <div ref={measure} className="bg-navy px-4 py-2 text-center text-[13px] leading-snug text-white" role="note" data-testid="demo-banner">
      <strong className="font-bold">Mode démonstration.</strong> Les produits et les prix peuvent être fictifs, aucune commande n'est expédiée ni encaissée.
    </div>
  );
}

function FooterList({ title, links }: { title: string; links: string[][] }) {
  return (
    <div>
      <p className="font-bold text-white">{title}</p>
      <ul className="mt-4 space-y-3 text-[15px]">
        {links.map(([to, label]) => (
          <li key={to}>
            <Link to={to} className="underline-offset-4 hover:text-white hover:underline">{label}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Layout() {
  const { data: categories } = useApi<CategoryDto[]>("/api/categories");
  const filled = categories?.filter((c) => c.productCount) ?? [];
  const nav = NAV.filter((n) => !n.category || !categories || filled.some((c) => c.slug === n.category));
  const lines = useCart((s) => s.lines);
  const count = cartCount(lines);
  const { me, refresh, loadConfig } = useAuth();
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const [q, setQ] = useState("");
  const navigate = useNavigate();
  const location = useLocation();
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void refresh();
    void loadConfig();
  }, [refresh, loadConfig]);
  useEffect(() => {
    setMenu(false);
    setSearch(false);
  }, [location.pathname]);
  useEffect(() => {
    if (search) searchRef.current?.focus();
  }, [search]);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(`/boutique?q=${encodeURIComponent(q.trim())}`);
  };

  const isCabin = location.pathname.startsWith("/cabine");

  return (
    <div className="flex min-h-dvh flex-col">
      {/* Un chargement direct porte toujours la clé « default » : on mémorise alors par adresse */}
      <ScrollRestoration getKey={(l) => (l.key === "default" ? l.pathname : l.key)} />
      <a href="#contenu" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[70] focus:rounded focus:bg-white focus:p-2">
        Aller au contenu
      </a>
      <DemoBanner />
      {/* 99,5 % et non 100 % : sous un bandeau opaque, Chromium sans carte graphique coupe le bas des vues 3D */}
      <header className="sticky top-0 z-40 border-b border-line bg-white/[.995]">
        <div className="container-aqua relative flex h-16 items-center gap-3 lg:h-[72px]">
          <button className="-ml-2 grid h-11 w-11 place-items-center rounded-[10px] text-navy lg:hidden" aria-label="Ouvrir le menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
            <Icon name={menu ? "close" : "menu"} />
          </button>
          <Link to="/" className="absolute left-1/2 -translate-x-1/2 lg:static lg:mr-10 lg:translate-x-0" aria-label="AQUA, accueil">
            <Logo className="h-9 lg:h-10" />
          </Link>
          <nav className="hidden flex-1 items-center gap-8 lg:flex" aria-label="Navigation principale">
            {nav.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                className={({ isActive }) =>
                  `relative py-6 text-[15px] font-bold text-navy after:absolute after:inset-x-0 after:-bottom-px after:h-[3px] after:rounded-full after:bg-turquoise after:transition-opacity ${isActive ? "after:opacity-100" : "after:opacity-0 hover:after:opacity-40"}`
                }
              >
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <button className="grid h-11 w-11 place-items-center rounded-[10px] text-navy hover:bg-ice" aria-label="Rechercher" aria-expanded={search} onClick={() => setSearch((v) => !v)}>
              <Icon name="search" />
            </button>
            <Link to={me ? (me.role === "admin" ? "/admin" : "/compte") : "/connexion"} className="hidden h-11 w-11 place-items-center rounded-[10px] text-navy hover:bg-ice sm:grid" aria-label={me ? "Mon espace" : "Se connecter"}>
              <Icon name="user" />
            </Link>
            <Link to="/panier" className="relative -mr-2 grid h-11 w-11 place-items-center rounded-[10px] text-navy hover:bg-ice" aria-label={`Panier, ${count} article${count > 1 ? "s" : ""}`} data-testid="cart-link">
              <Icon name="cart" />
              {count > 0 && (
                <span className="absolute right-0 top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-turquoise px-1 text-[11px] font-bold text-navy" data-testid="cart-count">
                  {count}
                </span>
              )}
            </Link>
          </div>
        </div>
        {search && (
          <form onSubmit={submitSearch} className="container-aqua pb-3" role="search">
            <label htmlFor="q" className="sr-only">Rechercher un produit</label>
            <input id="q" ref={searchRef} className="input" placeholder="Lunettes, bonnet, palmes…" value={q} onChange={(e) => setQ(e.target.value)} />
          </form>
        )}
        {menu && (
          <nav className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-line bg-white lg:hidden" aria-label="Menu mobile">
            <div className="container-aqua grid gap-1 py-3">
              {nav.map((n) => (
                <Link key={n.to} to={n.to} className="-mx-1 rounded-[10px] px-1 py-2.5 text-xl font-bold tracking-tight text-navy">
                  {n.label}
                </Link>
              ))}
              <Link to={me ? "/compte" : "/connexion"} className="-mx-1 rounded-[10px] px-1 py-2.5 text-xl font-bold tracking-tight text-navy sm:hidden">
                {me ? "Mon espace" : "Se connecter"}
              </Link>
              <p className="mt-3 border-t border-line pt-4 text-sm text-muted">Toutes les catégories</p>
              <div className="grid grid-cols-2 gap-x-4">
                {filled.map((c) => (
                  <Link key={c.slug} to={`/boutique/${c.slug}`} className="py-2.5 font-semibold text-navy">
                    {c.name}
                  </Link>
                ))}
              </div>
            </div>
          </nav>
        )}
      </header>

      <main id="contenu" className="flex-1">
        <Outlet />
      </main>

      {!isCabin && (
        <footer className="mt-20 bg-navy text-white/80 lg:mt-28">
          <div className="lane -translate-y-1/2" aria-hidden />
          <div className="container-aqua grid grid-cols-2 gap-x-6 gap-y-10 pb-12 pt-10 lg:grid-cols-[1.6fr_1fr_1fr_1fr] lg:pt-14">
            <div className="col-span-2 max-w-sm lg:col-span-1">
              <Logo light className="h-11" />
              <p className="mt-5 text-[15px] leading-relaxed">
                Équipement de natation livré à domicile en Tunisie. Vous réglez à la réception du colis.
              </p>
            </div>
            <FooterList title="Boutique" links={[...filled.slice(0, 5).map((c) => [`/boutique/${c.slug}`, c.name]), ["/boutique", "Tous les articles"]]} />
            <FooterList title="Service client" links={[["/suivi", "Suivre ma commande"], ["/infos/livraison", "Livraison et paiement"], ["/infos/retours", "Retours"]]} />
            <FooterList title="Informations" links={[["/infos/conditions", "Conditions de vente"], ["/infos/confidentialite", "Confidentialité"], ["/infos/modeles-3d", "Cabine 3D et crédits"]]} />
          </div>
          <div className="container-aqua">
            <p className="border-t border-white/15 py-5 text-[13px]">© {new Date().getFullYear()} AQUA (nom de travail). Prix en dinars tunisiens, TVA incluse.</p>
          </div>
        </footer>
      )}
      <Toaster />
    </div>
  );
}
