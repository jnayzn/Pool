import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { Icon } from "@/components/ui/Icon";
import { Toaster } from "@/components/ui/Toast";
import { cartCount, useCart } from "@/store/cart";
import { useAuth } from "@/store/auth";
import { Logo } from "./Logo";

const NAV = [
  { to: "/boutique", label: "Boutique", end: true },
  { to: "/boutique/maillots", label: "Natation" },
  { to: "/boutique/accessoires", label: "Accessoires" },
  { to: "/cabine", label: "Cabine 3D" },
];

const CATEGORIES = [
  ["lunettes", "Lunettes"],
  ["bonnets", "Bonnets"],
  ["maillots", "Maillots"],
  ["palmes", "Palmes"],
  ["planches", "Planches"],
  ["tubas", "Tubas"],
  ["sacs", "Sacs"],
  ["accessoires", "Accessoires"],
];

export function DemoBanner() {
  const config = useAuth((s) => s.config);
  if (!config?.demoMode) return null;
  return (
    <div className="bg-amber-300 px-4 py-1.5 text-center text-xs font-semibold text-navy" role="note" data-testid="demo-banner">
      Mode démonstration : catalogue, prix et tarifs fictifs — aucune commande n'est réellement expédiée ni encaissée.
    </div>
  );
}

export function Layout() {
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
      <a href="#contenu" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[70] focus:rounded focus:bg-white focus:p-2">
        Aller au contenu
      </a>
      <DemoBanner />
      <header className="sticky top-0 z-40 border-b border-navy/10 bg-white/95 backdrop-blur">
        <div className="container-aqua flex h-16 items-center gap-3">
          <button className="rounded-lg p-2 text-navy lg:hidden" aria-label="Ouvrir le menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
            <Icon name={menu ? "close" : "menu"} />
          </button>
          <Link to="/" className="mr-2 lg:mr-8" aria-label="AQUA — accueil">
            <Logo className="h-9" />
          </Link>
          <nav className="hidden flex-1 items-center gap-8 lg:flex" aria-label="Navigation principale">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                className={({ isActive }) =>
                  `border-b-[3px] py-5 text-[15px] font-bold transition ${isActive ? "border-turquoise text-navy" : "border-transparent text-navy/80 hover:text-navy"}`
                }
              >
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <button className="rounded-lg p-2 text-navy hover:bg-ice" aria-label="Rechercher" aria-expanded={search} onClick={() => setSearch((v) => !v)}>
              <Icon name="search" />
            </button>
            <Link to={me ? (me.role === "admin" ? "/admin" : "/compte") : "/connexion"} className="rounded-lg p-2 text-navy hover:bg-ice" aria-label={me ? "Mon espace" : "Se connecter"}>
              <Icon name="user" />
            </Link>
            <Link to="/panier" className="relative rounded-lg p-2 text-navy hover:bg-ice" aria-label={`Panier, ${count} article${count > 1 ? "s" : ""}`} data-testid="cart-link">
              <Icon name="cart" />
              {count > 0 && (
                <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-turquoise px-1 text-[11px] font-bold text-navy" data-testid="cart-count">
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
          <nav className="border-t border-navy/10 bg-white lg:hidden" aria-label="Menu mobile">
            <div className="container-aqua grid gap-1 py-3">
              {NAV.map((n) => (
                <Link key={n.to} to={n.to} className="rounded-lg px-3 py-2.5 font-bold text-navy hover:bg-ice">
                  {n.label}
                </Link>
              ))}
              <p className="mt-2 px-3 text-xs font-bold uppercase tracking-wider text-muted">Catégories</p>
              <div className="grid grid-cols-2 gap-1">
                {CATEGORIES.map(([slug, label]) => (
                  <Link key={slug} to={`/boutique/${slug}`} className="rounded-lg px-3 py-2 text-navy hover:bg-ice">
                    {label}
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
        <footer className="mt-16 bg-navy text-white/80">
          <div className="container-aqua grid gap-8 py-12 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <Logo light className="h-9" />
              <p className="mt-3 text-sm">L'équipement qui suit votre passion. Livraison partout en Tunisie, paiement à la livraison.</p>
            </div>
            <div>
              <p className="font-bold text-white">Boutique</p>
              <ul className="mt-3 space-y-1.5 text-sm">
                {CATEGORIES.slice(0, 5).map(([slug, label]) => (
                  <li key={slug}><Link to={`/boutique/${slug}`} className="hover:text-turquoise">{label}</Link></li>
                ))}
              </ul>
            </div>
            <div>
              <p className="font-bold text-white">Service client</p>
              <ul className="mt-3 space-y-1.5 text-sm">
                <li><Link to="/suivi" className="hover:text-turquoise">Suivre ma commande</Link></li>
                <li><Link to="/infos/livraison" className="hover:text-turquoise">Livraison et paiement</Link></li>
                <li><Link to="/infos/retours" className="hover:text-turquoise">Retours</Link></li>
              </ul>
            </div>
            <div>
              <p className="font-bold text-white">Informations</p>
              <ul className="mt-3 space-y-1.5 text-sm">
                <li><Link to="/infos/conditions" className="hover:text-turquoise">Conditions de vente</Link></li>
                <li><Link to="/infos/confidentialite" className="hover:text-turquoise">Confidentialité</Link></li>
                <li><Link to="/infos/modeles-3d" className="hover:text-turquoise">À propos de la cabine 3D</Link></li>
              </ul>
            </div>
          </div>
          <p className="border-t border-white/10 py-4 text-center text-xs">© {new Date().getFullYear()} AQUA (nom de travail) — prix en dinars tunisiens (DT), TVA incluse.</p>
        </footer>
      )}
      <Toaster />
    </div>
  );
}
