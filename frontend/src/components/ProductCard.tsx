import { Link } from "react-router";
import type { ProductCard as Card } from "@/lib/apiTypes";
import { formatTnd } from "@/lib/money";
import { Icon } from "@/components/ui/Icon";

export function ProductCard({ p, from }: { p: Card; from?: string }) {
  return (
    <Link to={`/produit/${p.slug}`} state={from ? { from } : undefined} className="group card flex flex-col overflow-hidden transition hover:-translate-y-0.5" data-testid={`card-${p.slug}`}>
      <div className="relative aspect-[4/3] bg-ice">
        {p.image ? <img src={p.image} alt={p.name} loading="lazy" className="h-full w-full object-contain p-3 transition group-hover:scale-105" /> : null}
        {p.tryOnReady && (
          <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-navy px-2 py-1 text-[11px] font-bold text-white">
            <Icon name="cube" className="h-3.5 w-3.5" /> Essayer en 3D
          </span>
        )}
        {!p.inStock && <span className="absolute right-2 top-2 rounded-full bg-white px-2 py-1 text-[11px] font-bold text-red-700">Rupture</span>}
      </div>
      <div className="flex flex-1 flex-col p-3">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted">{p.brand.name}</span>
        <span className="font-bold text-navy">{p.name}</span>
        <div className="mt-1 flex gap-1" aria-label={`Couleurs : ${p.colors.map((c) => c.name).join(", ")}`}>
          {p.colors.slice(0, 5).map((c) => (
            <span key={c.name} title={c.name} className="h-3.5 w-3.5 rounded-full border border-black/10" style={{ background: c.hex }} />
          ))}
        </div>
        <span className="mt-auto pt-2 font-extrabold text-navy">
          {p.colors.length > 1 || false ? "" : ""}
          {formatTnd(p.priceFromMillimes)}
          {p.compareAtMillimes && <s className="ml-2 text-sm font-normal text-muted">{formatTnd(p.compareAtMillimes)}</s>}
        </span>
      </div>
    </Link>
  );
}
