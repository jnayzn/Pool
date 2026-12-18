import { useMemo, useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router";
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

  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value === null || value === "") next.delete(key);
    else next.set(key, value);
    next.delete("page");
    setParams(next);
  };
  const toggleList = (key: string, value: string) => {
    const cur = (params.get(key) ?? "").split(",").filter(Boolean);
    const next = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value];
    set(key, next.join(","));
  };
  const activeCount = ["q", "brand", "color", "size", "minPrice", "maxPrice", "inStock", "tryon"].filter((k) => params.get(k)).length;
  const reset = () => setParams(new URLSearchParams());

  const priceInput = (key: "minPrice" | "maxPrice", label: string) => (
    <label className="flex-1">
      <span className="text-xs font-semibold text-muted">{label} (DT)</span>
      <input
        className="input !py-1.5"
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

  const filters = data && (
    <div className="space-y-5 text-sm">
      <div>
        <p className="font-bold text-navy">Catégories</p>
        <ul className="mt-2 space-y-1">
          <li>
            <Link to={{ pathname: "/boutique", search: params.toString() }} className={!category ? "font-bold text-turquoise-600" : "text-navy hover:underline"}>Tout</Link>
          </li>
          {categories?.map((c) => (
            <li key={c.slug}>
              <Link to={{ pathname: `/boutique/${c.slug}`, search: params.toString() }} className={c.slug === category ? "font-bold text-turquoise-600" : "text-navy hover:underline"}>
                {c.name}
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <fieldset>
        <legend className="font-bold text-navy">Marque</legend>
        {data.facets.brands.map((b) => (
          <label key={b.slug} className="mt-1.5 flex items-center gap-2">
            <input type="checkbox" checked={(params.get("brand") ?? "").split(",").includes(b.slug)} onChange={() => toggleList("brand", b.slug)} />
            {b.name} <span className="text-muted">({b.count})</span>
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend className="font-bold text-navy">Prix</legend>
        <div className="mt-1 flex gap-2">
          {priceInput("minPrice", "Min")}
          {priceInput("maxPrice", "Max")}
        </div>
        {data.facets.price.min !== null && data.facets.price.max !== null && (
          <p className="mt-1 text-xs text-muted">De {formatTnd(data.facets.price.min)} à {formatTnd(data.facets.price.max)}</p>
        )}
      </fieldset>
      {data.facets.sizes.length > 0 && (
        <fieldset>
          <legend className="font-bold text-navy">Taille</legend>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {data.facets.sizes.map((s) => (
              <button key={s} type="button" aria-pressed={params.get("size") === s} onClick={() => set("size", params.get("size") === s ? null : s)} className={`rounded-lg border px-2.5 py-1 ${params.get("size") === s ? "border-navy bg-navy text-white" : "border-navy/15"}`}>
                {s}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      <fieldset>
        <legend className="font-bold text-navy">Couleur</legend>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {data.facets.colors.map((c) => {
            const on = params.get("color") === c.name;
            return (
              <button key={c.name} type="button" aria-pressed={on} onClick={() => set("color", on ? null : c.name)} className={`flex items-center gap-1.5 rounded-full border px-2 py-1 ${on ? "border-navy bg-navy text-white" : "border-navy/15"}`}>
                <span className="h-3.5 w-3.5 rounded-full border border-black/10" style={{ background: c.hex }} />
                {c.name}
              </button>
            );
          })}
        </div>
      </fieldset>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={params.get("inStock") === "1"} onChange={(e) => set("inStock", e.target.checked ? "1" : null)} /> En stock uniquement
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={params.get("tryon") === "1"} onChange={(e) => set("tryon", e.target.checked ? "1" : null)} /> Disponible en 3D
      </label>
      {activeCount > 0 && (
        <button className="btn-ghost w-full" onClick={reset}>Réinitialiser les filtres</button>
      )}
    </div>
  );

  return (
    <div className="container-aqua py-6">
      <nav className="text-sm text-muted" aria-label="Fil d'Ariane">
        <Link to="/" className="hover:underline">Accueil</Link> / <Link to="/boutique" className="hover:underline">Boutique</Link>
        {current && <> / <span className="text-navy">{current.name}</span></>}
      </nav>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-extrabold text-navy">{current?.name ?? (params.get("q") ? `Résultats pour « ${params.get("q")} »` : "Boutique")}</h1>
        <div className="flex items-center gap-2">
          <button className="btn-ghost !py-2 text-sm lg:hidden" onClick={() => setFiltersOpen((v) => !v)} aria-expanded={filtersOpen}>
            <Icon name="filter" className="h-4 w-4" /> Filtres {activeCount > 0 && `(${activeCount})`}
          </button>
          <label className="sr-only" htmlFor="sort">Trier</label>
          <select id="sort" className="input !w-auto !py-2 text-sm" value={params.get("sort") ?? "pertinence"} onChange={(e) => set("sort", e.target.value === "pertinence" ? null : e.target.value)}>
            {SORTS.map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
        </div>
      </div>
      <form
        className="mt-4"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          set("q", new FormData(e.currentTarget).get("q")?.toString().trim() ?? null);
        }}
      >
        <label htmlFor="catalog-q" className="sr-only">Rechercher</label>
        <input id="catalog-q" name="q" className="input" placeholder="Rechercher dans la boutique…" defaultValue={params.get("q") ?? ""} key={params.get("q") ?? ""} />
      </form>

      <div className="mt-6 grid gap-6 lg:grid-cols-[240px_1fr]">
        <aside className={`${filtersOpen ? "block" : "hidden"} lg:block`} aria-label="Filtres">{filters}</aside>
        <section aria-live="polite" aria-busy={loading}>
          {error && <p className="rounded-xl bg-red-50 p-4 text-red-800">{error.message}</p>}
          {data && (
            <>
              <p className="mb-3 text-sm text-muted">{data.count} produit{data.count > 1 ? "s" : ""}</p>
              {data.results.length === 0 ? (
                <div className="rounded-2xl bg-ice p-8 text-center" data-testid="empty-results">
                  <p className="font-bold text-navy">Aucun produit ne correspond à votre recherche.</p>
                  <button className="btn-primary mt-4" onClick={reset}>Réinitialiser les filtres</button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
                  {data.results.map((p) => (
                    <ProductCard key={p.id} p={p} from={location.pathname + location.search} />
                  ))}
                </div>
              )}
            </>
          )}
          {!data && loading && (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="aspect-[3/4] animate-pulse rounded-2xl bg-ice" />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
