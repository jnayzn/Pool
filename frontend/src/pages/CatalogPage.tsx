import { useMemo, useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router";
import { usePageTitle } from "@/hooks/usePageTitle";
import { Pagination } from "@/components/Pagination";
import { ProductCard } from "@/components/ProductCard";
import { Icon } from "@/components/ui/Icon";
import { useApi } from "@/hooks/useApi";
import type { CategoryDto, ProductList } from "@/lib/apiTypes";
import { formatTnd, parseTnd } from "@/lib/money";

const SORTS = [
  ["pertinence", "Pertinence"],
  ["prix_asc", "Prix croissant"],
  ["prix_desc", "Prix décroissant"],
  ["nouveautes", "Nouveautés"],
] as const;

const INTROS: Record<string, string> = {
  lunettes: "À essayer à 360° avant de choisir.",
  bonnets: "Pour l'entraînement, le confort ou la compétition.",
  maillots: "Des coupes qui tiennent à l'entraînement.",
  palmes: "Pour travailler les jambes et la position.",
};

/** Les filtres vivent dans l'URL : ils sont conservés au retour depuis une fiche produit. */
export default function CatalogPage() {
  const { category } = useParams();
  const [params, setParams] = useSearchParams();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const location = useLocation();
  const query = useMemo(() => {
    const q = new URLSearchParams(params);
    if (category) q.set("category", category);
    return q.toString();
  }, [params, category]);
  const { data, loading, error } = useApi<ProductList>(`/api/products?${query}`);
  const { data: categories } = useApi<CategoryDto[]>("/api/categories");
  const current = categories?.find((c) => c.slug === category);
  usePageTitle(category ? current?.name : "Boutique");

  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value === null || value === "") next.delete(key);
    else next.set(key, value);
    next.delete("page");
    setParams(next, { preventScrollReset: true });
  };
  const toggleList = (key: string, value: string) => {
    const cur = (params.get(key) ?? "").split(",").filter(Boolean);
    const next = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value];
    set(key, next.join(","));
  };
  const withoutPage = (() => {
    const next = new URLSearchParams(params);
    next.delete("page");
    return next.toString();
  })();
  const activeCount = ["q", "brand", "color", "size", "minPrice", "maxPrice", "inStock", "tryon"].filter((k) => params.get(k)).length;
  const reset = () => setParams(new URLSearchParams(), { preventScrollReset: true });

  const priceInput = (key: "minPrice" | "maxPrice", label: string) => (
    <label className="flex-1">
      <span className="text-sm text-muted">{label} (DT)</span>
      <input
        className="input !py-2"
        inputMode="decimal"
        defaultValue={params.get(key) ? String(Number(params.get(key)) / 1000) : ""}
        onBlur={(e) => {
          const v = e.target.value.trim();
          try {
            set(key, v ? String(parseTnd(v)) : null);
          } catch {
            e.target.value = "";
          }
        }}
      />
    </label>
  );

  const section = "border-t border-line pt-5";
  const filters = data && (data.count > 0 || activeCount > 0) && (
    <div className="space-y-5 text-[15px]">
      <fieldset>
        <legend className="mb-2.5 font-bold text-navy">Marque</legend>
        {data.facets.brands.map((b) => (
          <label key={b.slug} className="flex min-h-9 cursor-pointer items-center gap-2.5">
            <input type="checkbox" checked={(params.get("brand") ?? "").split(",").includes(b.slug)} onChange={() => toggleList("brand", b.slug)} />
            <span className="flex-1">{b.name}</span> <span className="text-sm text-muted">{b.count}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className={section}>
        <legend className="float-left mb-2.5 w-full font-bold text-navy">Couleur</legend>
        <div className="clear-both flex flex-wrap gap-2.5">
          {data.facets.colors.map((c) => {
            const on = params.get("color") === c.name;
            return (
              <button key={c.name} type="button" aria-pressed={on} aria-label={c.name} title={c.name} onClick={() => set("color", on ? null : c.name)} className={`h-9 w-9 rounded-full border-2 border-white outline-2 ${on ? "outline-navy" : "outline-line hover:outline-navy/50"}`} style={{ background: c.hex }} />
            );
          })}
        </div>
      </fieldset>
      {data.facets.sizes.length > 0 && (
        <fieldset className={section}>
          <legend className="float-left mb-2.5 w-full font-bold text-navy">Taille</legend>
          <div className="clear-both flex flex-wrap gap-2">
            {data.facets.sizes.map((s) => (
              <button key={s} type="button" aria-pressed={params.get("size") === s} onClick={() => set("size", params.get("size") === s ? null : s)} className={`min-h-9 rounded-[8px] border px-3 text-sm font-semibold ${params.get("size") === s ? "border-navy bg-navy text-white" : "border-line text-navy hover:border-navy/50"}`}>
                {s}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      <fieldset className={section}>
        <legend className="float-left mb-1 w-full font-bold text-navy">Prix</legend>
        <div className="clear-both flex gap-3">
          {priceInput("minPrice", "De")}
          {priceInput("maxPrice", "À")}
        </div>
        {data.facets.price.min !== null && data.facets.price.max !== null && (
          <p className="mt-2 text-sm text-muted">Articles de {formatTnd(data.facets.price.min)} à {formatTnd(data.facets.price.max)}</p>
        )}
      </fieldset>
      <div className={section}>
        <label className="flex min-h-9 cursor-pointer items-center gap-2.5">
          <input type="checkbox" checked={params.get("inStock") === "1"} onChange={(e) => set("inStock", e.target.checked ? "1" : null)} /> En stock uniquement
        </label>
        <label className="flex min-h-9 cursor-pointer items-center gap-2.5">
          <input type="checkbox" checked={params.get("tryon") === "1"} onChange={(e) => set("tryon", e.target.checked ? "1" : null)} /> Essayable en 3D
        </label>
      </div>
      {activeCount > 0 && (
        <button className="btn-ghost w-full" onClick={reset}>Réinitialiser les filtres</button>
      )}
    </div>
  );

  const tab = (active: boolean) =>
    `whitespace-nowrap rounded-full px-4 py-2 text-[15px] font-bold ${active ? "bg-navy text-white" : "text-navy hover:bg-ice"}`;
  const intro = params.get("q") ? null : (category && INTROS[category]) || (!category ? "Du premier entraînement à la compétition, tout pour le bassin." : null);

  return (
    <div className="container-aqua pb-6 pt-8 lg:pt-12">
      <nav className="sr-only" aria-label="Fil d'Ariane">
        <Link to="/">Accueil</Link> <Link to="/boutique">Boutique</Link> {current?.name}
      </nav>
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
        <div>
          <h1 className="title-1">{current?.name ?? (params.get("q") ? `Résultats pour « ${params.get("q")} »` : "Boutique")}</h1>
          {intro && <p className="mt-2 text-lg text-muted">{intro}</p>}
        </div>
        <form
          className="relative w-full sm:w-80"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            set("q", new FormData(e.currentTarget).get("q")?.toString().trim() ?? null);
          }}
        >
          <label htmlFor="catalog-q" className="sr-only">Rechercher</label>
          <Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" />
          <input id="catalog-q" name="q" className="input !pl-11" placeholder="Rechercher un article" defaultValue={params.get("q") ?? ""} key={params.get("q") ?? ""} />
        </form>
      </div>

      <div className="-mx-4 mt-6 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
        <ul className="flex gap-1" aria-label="Catégories">
          <li><Link to={{ pathname: "/boutique", search: withoutPage }} className={`block ${tab(!category)}`}>Tout</Link></li>
          {categories?.filter((c) => c.productCount || c.slug === category).map((c) => (
            <li key={c.slug}>
              <Link to={{ pathname: `/boutique/${c.slug}`, search: withoutPage }} aria-current={c.slug === category ? "page" : undefined} className={`block ${tab(c.slug === category)}`}>{c.name}</Link>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="text-[15px] text-muted" aria-live="polite">{data ? `${data.count} article${data.count > 1 ? "s" : ""}` : "Chargement…"}</p>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <button className="btn-ghost flex-1 whitespace-nowrap !px-4 sm:flex-none lg:hidden" onClick={() => setFiltersOpen((v) => !v)} aria-expanded={filtersOpen}>
            <Icon name="filter" className="h-4 w-4" /> Filtres {activeCount > 0 && `(${activeCount})`}
          </button>
          <label className="sr-only" htmlFor="sort">Trier</label>
          <select id="sort" className="input min-w-0 flex-1 sm:!w-auto sm:flex-none" value={params.get("sort") ?? "pertinence"} onChange={(e) => set("sort", e.target.value === "pertinence" ? null : e.target.value)}>
            {SORTS.map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[220px_1fr] lg:gap-12">
        <aside className={`${filtersOpen ? "block" : "hidden"} lg:block`} aria-label="Filtres">{filters}</aside>
        <section aria-busy={loading} aria-label="Articles">
          {error && <p role="alert" className="rounded-[10px] bg-[#fdecec] p-4 text-[#8d1f1f]">{error.message}</p>}
          {data &&
            (data.results.length === 0 ? (
              <div className="py-16 text-center" data-testid="empty-results">
                {activeCount > 0 ? (
                  <>
                    <p className="title-2">Aucun article ne correspond</p>
                    <p className="mt-2 text-muted">Élargissez votre recherche ou retirez les filtres.</p>
                    <button className="btn-primary mt-6" onClick={reset}>Réinitialiser les filtres</button>
                  </>
                ) : (
                  <>
                    <p className="title-2">Aucun article en vente pour le moment</p>
                    <p className="mt-2 text-muted">{category ? "Ce rayon se remplit bientôt. D'autres articles vous attendent dans la boutique." : "Les premiers articles arrivent bientôt."}</p>
                    {category && <Link to="/boutique" className="btn-primary mt-6">Voir toute la boutique</Link>}
                  </>
                )}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-x-3 gap-y-9 sm:gap-x-5 md:grid-cols-3">
                  {data.results.map((p) => (
                    <ProductCard key={p.id} p={p} from={location.pathname + location.search} />
                  ))}
                </div>
                <Pagination page={data.page} pageCount={data.pageCount} search={params} />
              </>
            ))}
          {!data && loading && (
            <div className="grid grid-cols-2 gap-x-3 gap-y-9 sm:gap-x-5 md:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="aspect-square animate-pulse rounded-[14px] bg-photo" />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
