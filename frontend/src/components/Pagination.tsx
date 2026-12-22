import { Link } from "react-router";
import { Icon } from "@/components/ui/Icon";

/** Pages d'une liste : ce sont de vrais liens, les filtres de l'adresse sont conservés. */
export function Pagination({ page, pageCount, search }: { page: number; pageCount: number; search: URLSearchParams }) {
  if (pageCount <= 1) return null;
  const to = (n: number) => {
    const next = new URLSearchParams(search);
    if (n === 1) next.delete("page");
    else next.set("page", String(n));
    return { search: next.toString() };
  };
  // Première, dernière et voisines ; les trous sont marqués par des points de suspension
  const shown = Array.from({ length: pageCount }, (_, i) => i + 1).filter((n) => n === 1 || n === pageCount || Math.abs(n - page) <= 1);
  const cell = "grid h-11 min-w-11 place-items-center rounded-full px-3 font-bold";
  const arrow = (n: number, label: string, flip: boolean) =>
    n >= 1 && n <= pageCount ? (
      <Link to={to(n)} aria-label={label} className={`${cell} text-navy hover:bg-ice`}>
        <Icon name="chevron" className={`h-5 w-5 ${flip ? "rotate-180" : ""}`} />
      </Link>
    ) : (
      <span className={`${cell} text-line`} aria-hidden>
        <Icon name="chevron" className={`h-5 w-5 ${flip ? "rotate-180" : ""}`} />
      </span>
    );
  return (
    <nav aria-label="Pages" className="mt-12 flex items-center justify-center gap-1">
      {arrow(page - 1, "Page précédente", true)}
      {shown.map((n, i) => (
        <span key={n} className="contents">
          {i > 0 && n - shown[i - 1] > 1 && <span className="px-1 text-muted" aria-hidden>…</span>}
          <Link to={to(n)} aria-label={`Page ${n}`} aria-current={n === page ? "page" : undefined} className={`${cell} ${n === page ? "bg-navy text-white" : "text-navy hover:bg-ice"}`}>
            {n}
          </Link>
        </span>
      ))}
      {arrow(page + 1, "Page suivante", false)}
    </nav>
  );
}
