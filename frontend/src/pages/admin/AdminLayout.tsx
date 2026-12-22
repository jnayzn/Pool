import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { Logo } from "@/components/layout/Logo";
import { Icon } from "@/components/ui/Icon";
import { Toaster } from "@/components/ui/Toast";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useAuth } from "@/store/auth";
import { Skeleton } from "@/components/admin/ui";

const NAV: { to: string; label: string; icon: string; end?: boolean }[] = [
  { to: "/admin", label: "Tableau de bord", icon: "chart", end: true },
  { to: "/admin/produits", label: "Produits", icon: "box" },
  { to: "/admin/commandes", label: "Commandes", icon: "cart" },
  { to: "/admin/categories", label: "Catégories", icon: "filter" },
  { to: "/admin/marques", label: "Marques", icon: "tag" },
  { to: "/admin/promotions", label: "Promotions", icon: "sparkles" },
  { to: "/admin/clients", label: "Clients", icon: "users" },
  { to: "/admin/livraison", label: "Livraison", icon: "truck" },
  { to: "/admin/studio", label: "AQUA 3D Studio", icon: "cube" },
  { to: "/admin/ia", label: "IA 3D (simulation)", icon: "sparkles" },
  { to: "/admin/journal", label: "Journal", icon: "shield" },
];

export default function AdminLayout() {
  const { me, checked, refresh, loadConfig, logout } = useAuth();
  const [navOpen, setNavOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    void refresh();
    void loadConfig();
  }, [refresh, loadConfig]);

  useEffect(() => {
    setNavOpen(false);
  }, [location.pathname]);

  usePageTitle("Administration");

  if (!checked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f5fafc]" role="status">
        <div className="w-64 space-y-3">
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-4" />
          <Skeleton className="h-4 w-3/4" />
          <span className="sr-only">Vérification de votre session…</span>
        </div>
      </div>
    );
  }

  if (!me || me.role !== "admin") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f5fafc] px-4">
        <div className="card max-w-md p-8 text-center">
          <Logo className="mx-auto h-10" />
          <h1 className="mt-6 text-xl font-extrabold text-navy">Accès réservé aux administrateurs</h1>
          <p className="mt-2 text-sm text-muted">
            {me ? "Votre compte n'a pas les droits d'administration." : "Connectez-vous avec un compte administrateur pour continuer."}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Link to="/connexion?suite=/admin" className="btn-primary">
              Se connecter
            </Link>
            <Link to="/" className="btn-ghost">
              Retour à la boutique
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const nav = (
    <nav aria-label="Administration" className="flex flex-col gap-1 p-3">
      {NAV.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-[15px] font-bold transition-colors ${
              isActive ? "bg-turquoise text-navy" : "text-white/80 hover:bg-white/10 hover:text-white"
            }`
          }
        >
          <Icon name={item.icon} className="h-4 w-4 shrink-0" />
          {item.label}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#f5fafc] lg:flex">
      <a href="#admin-main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[70] focus:rounded-lg focus:bg-white focus:px-3 focus:py-2">
        Aller au contenu
      </a>

      {/* Barre latérale (bureau) */}
      <aside className="hidden w-64 shrink-0 flex-col bg-navy lg:sticky lg:top-0 lg:flex lg:h-screen lg:overflow-y-auto">
        <div className="flex items-center gap-2 px-5 py-5">
          <Logo light className="h-8" />
          <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs font-bold text-white">Admin</span>
        </div>
        {nav}
      </aside>

      {/* Navigation mobile */}
      {navOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button type="button" aria-label="Fermer le menu" className="absolute inset-0 bg-navy/50" onClick={() => setNavOpen(false)} />
          <aside id="admin-mobile-nav" className="absolute inset-y-0 left-0 w-72 overflow-y-auto bg-navy">
            <div className="flex items-center justify-between px-5 py-5">
              <Logo light className="h-8" />
              <button type="button" aria-label="Fermer le menu" className="rounded-full p-1 text-white hover:bg-white/10" onClick={() => setNavOpen(false)}>
                <Icon name="close" />
              </button>
            </div>
            {nav}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex items-center gap-3 border-b border-navy/10 bg-white px-4 py-3 sm:px-6">
          <button
            type="button"
            className="rounded-lg p-2 text-navy hover:bg-ice lg:hidden"
            aria-label="Ouvrir le menu d'administration"
            aria-expanded={navOpen}
            aria-controls="admin-mobile-nav"
            onClick={() => setNavOpen(true)}
          >
            <Icon name="menu" />
          </button>
          <span className="truncate text-sm text-muted">
            Connecté : <strong className="text-navy">{me.fullName || me.email}</strong>
          </span>
          <div className="ml-auto flex items-center gap-2">
            <Link to="/" className="btn-ghost px-3 py-1.5 text-sm">
              <Icon name="eye" className="h-4 w-4" />
              <span className="hidden sm:inline">Voir la boutique</span>
            </Link>
            <button
              type="button"
              className="btn-ghost px-3 py-1.5 text-sm"
              onClick={async () => {
                await logout();
                navigate("/");
              }}
            >
              <Icon name="logout" className="h-4 w-4" />
              <span className="hidden sm:inline">Déconnexion</span>
            </button>
          </div>
        </header>
        <main id="admin-main" className="w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
      <Toaster />
    </div>
  );
}
